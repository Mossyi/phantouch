import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Activity, Braces, Plus, RotateCcw, Save, Target, Trash2, X } from 'lucide-react';
import type { TavernVariableMap } from '../../core/tavern/tavernVariables';
import type { TavernObjectiveItem } from '../../core/tavern/tavernObjectives';

export interface TavernVariablesModalProps {
  open: boolean;
  variables: TavernVariableMap;
  hasInitVar?: boolean;
  emotionLabel?: string;
  activeObjectives?: TavernObjectiveItem[];
  onResetInitVars?: () => void;
  onUpdate: (patch: Record<string, unknown>, replace?: boolean) => void;
  onClose: () => void;
}

const STAT_KEY_RE = /好感|亲密|信任|爱意|体力|精力|理智|san|生命|hp|mp|魔力|能量|情绪|心情|压力|紧张|进度|警惕|羞耻|顺从|兴奋|饥饿|疲劳|金钱|金币|信用|积分|等级|经验|score|level|affection|trust|mood|energy|health|stress/i;
const SCENE_META_RE = /时间|日期|时刻|天气|地点|位置|场景|着装|服装|衣着|状态|装备|道具|物品|背包|关系|身份|location|place|time|weather|outfit|status|inventory/i;

export const parseNumericStatValue = (raw: string): { value: number; max: number } | null => {
  const s = String(raw || '').trim();
  const ratio = s.match(/^(-?\d+(?:\.\d+)?)\s*\/\s*(\d+(?:\.\d+)?)$/);
  if (ratio) {
    const value = Number(ratio[1]);
    const max = Math.max(1, Number(ratio[2]));
    return Number.isFinite(value) && Number.isFinite(max) ? { value, max } : null;
  }
  const pct = s.match(/^(-?\d+(?:\.\d+)?)%$/);
  if (pct) {
    const value = Number(pct[1]);
    return Number.isFinite(value) ? { value, max: 100 } : null;
  }
  if (/^-?\d+(?:\.\d+)?$/.test(s)) {
    const value = Number(s);
    if (!Number.isFinite(value)) return null;
    const max = value > 100 ? Math.pow(10, Math.ceil(Math.log10(value + 1))) : 100;
    return { value, max };
  }
  return null;
};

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
  emotionLabel,
  activeObjectives = [],
  onResetInitVars,
  onUpdate,
  onClose,
}) => {
  const [viewMode, setViewMode] = useState<'dashboard' | 'raw'>('dashboard');
  const [newKey, setNewKey] = useState('');
  const [newValue, setNewValue] = useState('');
  const [editingKey, setEditingKey] = useState<string | null>(null);
  const [editingVal, setEditingVal] = useState('');
  const prevNumericRef = useRef<Record<string, number>>({});
  const [deltas, setDeltas] = useState<Record<string, number>>({});

  useEffect(() => {
    const nextNums: Record<string, number> = {};
    const nextDeltas: Record<string, number> = {};
    for (const [k, v] of Object.entries(variables)) {
      const parsed = parseNumericStatValue(v);
      if (parsed) {
        nextNums[k] = parsed.value;
        const prev = prevNumericRef.current[k];
        if (prev !== undefined && prev !== parsed.value) {
          nextDeltas[k] = Math.round((parsed.value - prev) * 100) / 100;
        }
      }
    }
    if (Object.keys(nextDeltas).length > 0) setDeltas((old) => ({ ...old, ...nextDeltas }));
    prevNumericRef.current = nextNums;
  }, [variables]);

  const dashboardGroups = useMemo(() => {
    const stats: Array<{ key: string; raw: string; value: number; max: number; delta?: number }> = [];
    const sceneCards: Array<{ key: string; raw: string }> = [];
    const others: Array<{ key: string; raw: string }> = [];
    for (const [key, raw] of Object.entries(variables)) {
      const num = parseNumericStatValue(raw);
      if (num && (STAT_KEY_RE.test(key) || (num.value >= 0 && num.value <= 100))) {
        stats.push({ key, raw, value: num.value, max: num.max, delta: deltas[key] });
      } else if (SCENE_META_RE.test(key)) {
        sceneCards.push({ key, raw });
      } else {
        others.push({ key, raw });
      }
    }
    return { stats, sceneCards, others };
  }, [variables, deltas]);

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
    <div className="fixed inset-0 z-[125] flex items-center justify-center bg-black/65 p-3 backdrop-blur-sm" onClick={onClose}>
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
              <Activity className="h-4 w-4 text-violet-600" />
              场景状态面板 · ScenePulse ({entries.length})
            </h3>
            <div className="mt-1.5 flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => setViewMode('dashboard')}
                className={`rounded-full px-2.5 py-0.5 text-[9.5px] font-bold transition ${
                  viewMode === 'dashboard' ? 'bg-violet-600 text-white' : 'bg-white border border-violet-200 text-slate-600'
                }`}
              >
                仪表盘视图
              </button>
              <button
                type="button"
                onClick={() => setViewMode('raw')}
                className={`rounded-full px-2.5 py-0.5 text-[9.5px] font-bold transition ${
                  viewMode === 'raw' ? 'bg-violet-600 text-white' : 'bg-white border border-violet-200 text-slate-600'
                }`}
              >
                <Braces className="inline h-3 w-3 mr-0.5" />原始变量表
              </button>
              {emotionLabel && (
                <span className="ml-auto rounded-full bg-pink-50 border border-pink-200 px-2 py-0.5 text-[9.5px] font-bold text-pink-700">
                  当前情绪: {emotionLabel}
                </span>
              )}
            </div>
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
              onKeyDown={(e) => { if (!e.nativeEvent.isComposing && e.keyCode !== 229 && e.key === 'Enter') handleAdd(); }}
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

        <div className="min-h-0 flex-1 space-y-2.5 overflow-y-auto p-3.5" data-allow-scroll="true">
          {viewMode === 'dashboard' && (entries.length > 0 || activeObjectives.length > 0) ? (
            <div className="space-y-3">
              {dashboardGroups.stats.length > 0 && (
                <div className="space-y-2 rounded-2xl border border-violet-100 bg-violet-50/40 p-3">
                  <div className="text-[10px] font-black text-violet-800">核心数值指标</div>
                  {dashboardGroups.stats.map((st) => {
                    const pct = Math.max(0, Math.min(100, Math.round((st.value / Math.max(1, st.max)) * 100)));
                    return (
                      <div key={st.key} className="space-y-1">
                        <div className="flex items-center justify-between text-[10.5px]">
                          <span className="font-bold text-slate-700">{st.key}</span>
                          <div className="flex items-center gap-1.5 font-mono">
                            {st.delta !== undefined && st.delta !== 0 && (
                              <span className={`rounded-full px-1.5 py-0.5 text-[9px] font-black ${
                                st.delta > 0 ? 'bg-emerald-100 text-emerald-700' : 'bg-rose-100 text-rose-700'
                              }`}>
                                {st.delta > 0 ? `+${st.delta}` : st.delta}
                              </span>
                            )}
                            <span className="font-black text-violet-700">{st.raw}</span>
                          </div>
                        </div>
                        <div className="h-2 w-full overflow-hidden rounded-full bg-white border border-violet-100">
                          <div
                            className="h-full rounded-full bg-gradient-to-r from-pink-500 via-violet-500 to-indigo-500 transition-all duration-500"
                            style={{ width: `${pct}%` }}
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}

              {dashboardGroups.sceneCards.length > 0 && (
                <div className="grid grid-cols-2 gap-2">
                  {dashboardGroups.sceneCards.map((card) => (
                    <div key={card.key} className="rounded-2xl border border-sky-100 bg-sky-50/50 p-2.5">
                      <div className="text-[9.5px] font-bold text-sky-700">{card.key}</div>
                      <div className="mt-0.5 text-[11px] font-black text-slate-800 break-words">{card.raw}</div>
                    </div>
                  ))}
                </div>
              )}

              {activeObjectives.length > 0 && (
                <div className="space-y-1.5 rounded-2xl border border-emerald-100 bg-emerald-50/45 p-3">
                  <div className="flex items-center gap-1 text-[10px] font-black text-emerald-800">
                    <Target className="h-3.5 w-3.5 text-emerald-600" />
                    进行中的剧情目标 ({activeObjectives.length})
                  </div>
                  {activeObjectives.map((obj) => (
                    <div key={obj.id} className="rounded-xl bg-white/85 px-2.5 py-1.5 text-[10.5px] font-bold text-slate-700">
                      • {obj.title}
                    </div>
                  ))}
                </div>
              )}

              {dashboardGroups.others.length > 0 && (
                <div className="space-y-1.5 rounded-2xl border border-slate-200 bg-slate-50/60 p-2.5">
                  <div className="text-[9.5px] font-bold text-slate-500">其他扩展变量 ({dashboardGroups.others.length})</div>
                  <div className="flex flex-wrap gap-1.5">
                    {dashboardGroups.others.map((o) => (
                      <span key={o.key} className="rounded-xl border border-slate-200 bg-white px-2 py-1 text-[10px] text-slate-700">
                        <strong className="font-mono text-violet-700">{o.key}:</strong> {o.raw.slice(0, 48)}
                      </span>
                    ))}
                  </div>
                </div>
              )}
            </div>
          ) : entries.length === 0 ? (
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
                    <p data-allow-scroll="true" className="mt-1.5 max-h-48 overflow-y-auto whitespace-pre-wrap break-words font-mono text-[11px] leading-relaxed text-slate-700">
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
