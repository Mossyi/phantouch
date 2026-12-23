// Wave 65 (Split 20.2a): World/Inventory/Map/Wardrobe/StatusEffects modals extracted from TavernWorkshopModals.tsx
import React, { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { isNonComposingEnter } from '../../utils/ime';
import { BarChart3, Check, Clock, Copy, Plus, RotateCcw, Sparkles, Trash2, X } from 'lucide-react';
import { addWorldClockScheduledEvent, advanceWorldClock, computeWorldClockSnapshot, jumpWorldClockToNextMorning, type TavernWorldClockState, type WorldClockCalendarMode } from '../../core/tavern/tavernWorldClock';
import { adjustInventoryCurrency, applyInventoryStarterKit, INVENTORY_CATEGORY_LABELS, INVENTORY_STARTER_KITS, toggleInventoryEquipped, upsertInventoryItem, type InventoryCategory, type TavernInventoryState } from '../../core/tavern/tavernInventory';
import { addMapLocationNode, applyLocationMapPreset, BUILT_IN_LOCATION_MAPS, travelToLocationById, type TavernLocationMapState } from '../../core/tavern/tavernLocationMap';
import { seedWardrobeStarters, upsertOutfitPreset, WARDROBE_CONDITION_CHIPS, type TavernWardrobeState } from '../../core/tavern/tavernWardrobe';
import { addStatusEffectItem, BUILT_IN_STATUS_EFFECT_CHIPS, type StatusEffectCategory, type TavernStatusEffectsState } from '../../core/tavern/tavernStatusEffects';


// ============================================================
// 34. ST World Clock & Narrative Calendar Modal (Wave 21)
// ============================================================

export interface TavernWorldClockModalProps {
  open: boolean;
  charName: string;
  state: TavernWorldClockState;
  onChange: (next: TavernWorldClockState) => void;
  onClose: () => void;
}

export const TavernWorldClockModal: React.FC<TavernWorldClockModalProps> = ({
  open,
  charName,
  state,
  onChange,
  onClose,
}) => {
  const [newEventTitle, setNewEventTitle] = useState('');
  const [newEventHours, setNewEventHours] = useState('2');
  const [newEventNote, setNewEventNote] = useState('');

  if (!open) return null;
  const snap = computeWorldClockSnapshot(state);

  const handleAddEvent = () => {
    const title = newEventTitle.trim();
    const hrs = Number(newEventHours);
    if (!title || !Number.isFinite(hrs) || hrs <= 0) return;
    onChange(addWorldClockScheduledEvent({ ...state, enabled: true }, title, Math.round(hrs * 60), newEventNote));
    setNewEventTitle('');
    setNewEventNote('');
  };

  const content = (
    <div
      className="fixed inset-0 z-[101] flex items-center justify-center bg-slate-900/55 p-3 pb-[max(0.75rem,env(safe-area-inset-bottom,0px))] backdrop-blur-xs"
      onClick={onClose}
    >
      <div
        className="flex max-h-[88vh] supports-[height:100dvh]:max-h-[88dvh] w-full max-w-lg flex-col overflow-hidden rounded-3xl border border-sky-200/90 bg-white shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-sky-100 bg-gradient-to-r from-sky-50 to-indigo-50 px-4 py-3">
          <div className="min-w-0">
            <h3 className="flex items-center gap-1.5 text-xs font-black text-slate-800">
              <Clock className="h-4 w-4 text-sky-600" />
              <span>⏳ 世界时钟与日程倒计时 · {charName}</span>
            </h3>
            <p className="mt-0.5 text-[9.5px] text-slate-500">自动推导时段与到期事件，按 @D{state.injectDepth} 稳定注入时间轴</p>
          </div>
          <div className="flex items-center gap-2">
            <label className="flex cursor-pointer items-center gap-1 rounded-full border border-sky-200 bg-white px-2.5 py-1 text-[9.5px] font-black text-sky-800">
              <input
                type="checkbox"
                checked={state.enabled}
                onChange={(e) => onChange({ ...state, enabled: e.target.checked })}
                className="h-3.5 w-3.5 accent-sky-600"
              />
              启用注入
            </label>
            <button type="button" onClick={onClose} aria-label="关闭世界时钟" className="rounded-xl p-1.5 text-slate-400 hover:bg-white hover:text-slate-700">
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto p-4 space-y-3" data-allow-scroll="true">
          <div className="rounded-2xl border border-sky-200 bg-gradient-to-br from-sky-50/90 to-indigo-50/60 p-3.5 text-center space-y-1.5">
            <div className="text-[10px] font-bold text-sky-700">{snap.dateLabel} · 第 {snap.dayNumber} 天</div>
            <div className="text-2xl font-black tracking-wider text-slate-900">
              {snap.timeLabel} <span className="ml-1 rounded-full bg-sky-600 px-2.5 py-0.5 align-middle text-[11px] font-black text-white">{snap.periodLabel}</span>
            </div>
            <div className="flex flex-wrap justify-center gap-1.5 pt-1">
              {[
                { label: '+15分', mins: 15 },
                { label: '+1小时', mins: 60 },
                { label: '+3小时', mins: 180 },
                { label: '-1小时', mins: -60 },
              ].map((btn) => (
                <button
                  key={btn.label}
                  type="button"
                  onClick={() => onChange(advanceWorldClock({ ...state, enabled: true }, btn.mins))}
                  className="rounded-xl border border-sky-200 bg-white px-2.5 py-1 text-[10px] font-black text-sky-800 hover:bg-sky-100"
                >
                  {btn.label}
                </button>
              ))}
              <button
                type="button"
                onClick={() => onChange(jumpWorldClockToNextMorning({ ...state, enabled: true }, 7))}
                className="rounded-xl bg-sky-600 px-2.5 py-1 text-[10px] font-black text-white hover:bg-sky-700"
              >
                🌅 次日清晨
              </button>
            </div>
          </div>

          <div className="grid grid-cols-3 gap-1.5">
            {([
              { key: 'gregorian', label: '📅 现代公历' },
              { key: 'fantasy', label: '✨ 奇幻纪元' },
              { key: 'day_counter', label: '🔢 天数计数' },
            ] as Array<{ key: WorldClockCalendarMode; label: string }>).map((m) => (
              <button
                key={m.key}
                type="button"
                onClick={() => onChange({ ...state, calendarMode: m.key })}
                className={`rounded-xl border px-2 py-1.5 text-[10px] font-black transition ${
                  state.calendarMode === m.key
                    ? 'border-sky-400 bg-sky-600 text-white'
                    : 'border-slate-200 bg-white text-slate-600 hover:bg-sky-50'
                }`}
              >
                {m.label}
              </button>
            ))}
          </div>

          {state.calendarMode !== 'day_counter' && (
            <div className="grid grid-cols-4 gap-1.5 text-[10px]">
              {state.calendarMode === 'fantasy' && (
                <label className="space-y-0.5">
                  <span className="font-bold text-slate-500">纪元名</span>
                  <input
                    type="text"
                    value={state.eraName}
                    onChange={(e) => onChange({ ...state, eraName: e.target.value.slice(0, 16) })}
                    className="w-full rounded-xl border border-slate-200 px-2 py-1 font-bold text-slate-800 outline-none focus:border-sky-400"
                  />
                </label>
              )}
              <label className="space-y-0.5">
                <span className="font-bold text-slate-500">基准年</span>
                <input
                  type="number"
                  value={state.baseYear}
                  onChange={(e) => onChange({ ...state, baseYear: Number(e.target.value) || 2026 })}
                  className="w-full rounded-xl border border-slate-200 px-2 py-1 font-bold text-slate-800 outline-none focus:border-sky-400"
                />
              </label>
              <label className="space-y-0.5">
                <span className="font-bold text-slate-500">基准月</span>
                <input
                  type="number"
                  min={1}
                  max={12}
                  value={state.baseMonth}
                  onChange={(e) => onChange({ ...state, baseMonth: Math.max(1, Math.min(12, Number(e.target.value) || 1)) })}
                  className="w-full rounded-xl border border-slate-200 px-2 py-1 font-bold text-slate-800 outline-none focus:border-sky-400"
                />
              </label>
              <label className="space-y-0.5">
                <span className="font-bold text-slate-500">基准日</span>
                <input
                  type="number"
                  min={1}
                  max={31}
                  value={state.baseDay}
                  onChange={(e) => onChange({ ...state, baseDay: Math.max(1, Math.min(31, Number(e.target.value) || 1)) })}
                  className="w-full rounded-xl border border-slate-200 px-2 py-1 font-bold text-slate-800 outline-none focus:border-sky-400"
                />
              </label>
            </div>
          )}

          <div className="grid grid-cols-3 gap-2 text-[10px]">
            <label className="space-y-0.5">
              <span className="font-bold text-slate-500">天气氛围</span>
              <input
                type="text"
                value={state.weather}
                onChange={(e) => onChange({ ...state, weather: e.target.value.slice(0, 24) })}
                placeholder="如：细雨微凉"
                className="w-full rounded-xl border border-slate-200 px-2 py-1 text-slate-800 outline-none focus:border-sky-400"
              />
            </label>
            <label className="space-y-0.5">
              <span className="font-bold text-slate-500">季节</span>
              <input
                type="text"
                value={state.season}
                onChange={(e) => onChange({ ...state, season: e.target.value.slice(0, 12) })}
                placeholder="春/夏/秋/冬"
                className="w-full rounded-xl border border-slate-200 px-2 py-1 text-slate-800 outline-none focus:border-sky-400"
              />
            </label>
            <label className="space-y-0.5">
              <span className="font-bold text-slate-500">每轮自动+分</span>
              <input
                type="number"
                min={0}
                max={240}
                value={state.autoTickMinutes}
                onChange={(e) => onChange({ ...state, autoTickMinutes: Math.max(0, Math.min(240, Number(e.target.value) || 0)) })}
                className="w-full rounded-xl border border-slate-200 px-2 py-1 font-bold text-slate-800 outline-none focus:border-sky-400"
              />
            </label>
          </div>

          <div className="rounded-2xl border border-slate-200/90 bg-slate-50/70 p-3 space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-[10.5px] font-black text-slate-800">⏰ 定时事件 / 剧情倒计时</span>
              <span className="text-[9px] font-bold text-slate-400">
                到期 {snap.dueEvents.length} · 待触发 {snap.upcomingEvents.length}
              </span>
            </div>
            <div className="flex flex-wrap gap-1.5">
              <input
                type="text"
                value={newEventTitle}
                onChange={(e) => setNewEventTitle(e.target.value.slice(0, 40))}
                placeholder="事件名（如：午夜舞会开始）"
                className="min-w-[140px] flex-1 rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-[10px] outline-none focus:border-sky-400"
              />
              <input
                type="number"
                min={0.5}
                step={0.5}
                value={newEventHours}
                onChange={(e) => setNewEventHours(e.target.value)}
                className="w-16 rounded-xl border border-slate-200 bg-white px-2 py-1.5 text-[10px] font-bold outline-none focus:border-sky-400"
                title="多少小时后触发"
              />
              <span className="self-center text-[9.5px] font-bold text-slate-500">小时后</span>
              <button
                type="button"
                onClick={handleAddEvent}
                className="rounded-xl bg-sky-600 px-3 py-1.5 text-[10px] font-black text-white hover:bg-sky-700"
              >
                + 添加
              </button>
            </div>
            <input
              type="text"
              value={newEventNote}
              onChange={(e) => setNewEventNote(e.target.value.slice(0, 80))}
              placeholder="可选触发后果备注（如：宾客齐聚大厅，神秘信使现身）"
              className="w-full rounded-xl border border-slate-200 bg-white px-2.5 py-1 text-[9.5px] outline-none focus:border-sky-400"
            />

            {[...snap.dueEvents, ...snap.upcomingEvents].length === 0 ? (
              <p className="py-1 text-center text-[9.5px] text-slate-400">暂无倒计时事件，可添加重要约定或截止期限</p>
            ) : (
              <div className="space-y-1.5">
                {[...snap.dueEvents, ...snap.upcomingEvents].map((ev) => {
                  const isDue = ev.deltaMinutes <= 0;
                  return (
                    <div
                      key={ev.id}
                      className={`flex items-center justify-between gap-2 rounded-xl border px-2.5 py-1.5 text-[10px] ${
                        isDue ? 'border-rose-300 bg-rose-50 text-rose-900' : 'border-sky-100 bg-white text-slate-700'
                      }`}
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1.5">
                          <span className="font-black truncate">{ev.title}</span>
                          <span className={`shrink-0 rounded-full px-1.5 py-0.5 text-[8.5px] font-black ${isDue ? 'bg-rose-600 text-white' : 'bg-sky-100 text-sky-700'}`}>
                            {ev.statusLabel}
                          </span>
                        </div>
                        {ev.note && <p className="truncate text-[9px] opacity-80">{ev.note}</p>}
                      </div>
                      <button
                        type="button"
                        onClick={() => onChange({ ...state, events: state.events.filter((x) => x.id !== ev.id) })}
                        className="rounded-lg px-1.5 py-0.5 text-[9px] font-bold text-slate-400 hover:bg-rose-100 hover:text-rose-600"
                        title="完成并移除该事件"
                      >
                        ✓ 完成
                      </button>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
  return typeof document !== 'undefined' ? createPortal(content, document.body) : content;
};

// ============================================================
// 37. ST RP Writing Analytics & Session Wrapped Modal (Wave 21)
// ============================================================

// ============================================================
// 38. ST Structured Inventory & Currency Backpack Modal (Wave 22)
// ============================================================

export interface TavernInventoryModalProps {
  open: boolean;
  charName: string;
  state: TavernInventoryState;
  onChange: (next: TavernInventoryState) => void;
  onClose: () => void;
}

export const TavernInventoryModal: React.FC<TavernInventoryModalProps> = ({
  open,
  charName,
  state,
  onChange,
  onClose,
}) => {
  const [name, setName] = useState('');
  const [qty, setQty] = useState('1');
  const [category, setCategory] = useState<InventoryCategory>('equipment');
  const [desc, setDesc] = useState('');

  if (!open) return null;

  const handleAdd = () => {
    if (!name.trim()) return;
    onChange(upsertInventoryItem(state, name, Math.max(1, Number(qty) || 1), category, desc, category === 'key_item' ? 'key' : 'common'));
    setName('');
    setQty('1');
    setDesc('');
  };

  const content = (
    <div className="fixed inset-0 z-[105] flex items-center justify-center bg-slate-900/55 p-3 pb-[max(0.75rem,env(safe-area-inset-bottom,0px))] backdrop-blur-xs" onClick={onClose}>
      <div className="flex max-h-[88vh] supports-[height:100dvh]:max-h-[88dvh] w-full max-w-lg flex-col overflow-hidden rounded-3xl border border-amber-200/90 bg-white shadow-2xl" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between border-b border-amber-100 bg-gradient-to-r from-amber-50 to-orange-50 px-4 py-3">
          <div>
            <h3 className="text-xs font-black text-slate-800">🎒 随身行囊与装备管理 · {charName}</h3>
            <p className="mt-0.5 text-[9.5px] text-slate-500">按 @D{state.injectDepth} 注入当前装备/关键道具/货币，防止 AI 遗忘或凭空变物</p>
          </div>
          <div className="flex items-center gap-2">
            <label className="flex cursor-pointer items-center gap-1 rounded-full border border-amber-200 bg-white px-2.5 py-1 text-[9.5px] font-black text-amber-800">
              <input type="checkbox" checked={state.enabled} onChange={(e) => onChange({ ...state, enabled: e.target.checked })} className="h-3.5 w-3.5 accent-amber-600" />
              启用注入
            </label>
            <button type="button" onClick={onClose} aria-label="关闭行囊" className="rounded-xl p-1.5 text-slate-400 hover:bg-white hover:text-slate-700"><X className="h-4 w-4" /></button>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto p-4 space-y-3" data-allow-scroll="true">
          <div className="rounded-2xl border border-amber-200 bg-amber-50/70 p-3 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5">
                <span className="text-sm">💰</span>
                <input
                  type="text"
                  value={state.currencyName}
                  onChange={(e) => onChange({ ...state, currencyName: e.target.value.slice(0, 12) })}
                  className="w-16 rounded-lg border border-amber-200 bg-white px-2 py-0.5 text-[10px] font-black text-amber-900 outline-none"
                />
                <span className="text-base font-black text-amber-900">{state.currencyAmount.toLocaleString()}</span>
              </div>
              <div className="flex items-center gap-1">
                {[-100, -10, +10, +100].map((d) => (
                  <button
                    key={d}
                    type="button"
                    onClick={() => onChange(adjustInventoryCurrency(state, d))}
                    className={`rounded-lg px-2 py-0.5 text-[9.5px] font-black ${d > 0 ? 'bg-amber-600 text-white hover:bg-amber-700' : 'border border-amber-300 bg-white text-amber-800 hover:bg-amber-100'}`}
                  >
                    {d > 0 ? `+${d}` : d}
                  </button>
                ))}
              </div>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {INVENTORY_STARTER_KITS.map((kit) => (
                <button
                  key={kit.id}
                  type="button"
                  onClick={() => onChange(applyInventoryStarterKit(state, kit.id))}
                  className="rounded-full border border-amber-200 bg-white px-2.5 py-0.5 text-[9px] font-bold text-amber-900 hover:bg-amber-100"
                >
                  套用 {kit.label}
                </button>
              ))}
            </div>
          </div>

          <div className="rounded-2xl border border-slate-200 bg-slate-50/70 p-3 space-y-1.5">
            <div className="flex flex-wrap gap-1.5">
              <input
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value.slice(0, 40))}
                onKeyDown={(e) => { if (isNonComposingEnter(e)) handleAdd(); }}
                placeholder="新增物品名（如：银质怀表 / 急救包）"
                className="min-w-[130px] flex-1 rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-[10px] outline-none focus:border-amber-400"
              />
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value as InventoryCategory)}
                className="rounded-xl border border-slate-200 bg-white px-2 py-1.5 text-[10px] font-bold text-slate-700"
              >
                {(Object.keys(INVENTORY_CATEGORY_LABELS) as InventoryCategory[]).map((cat) => (
                  <option key={cat} value={cat}>{INVENTORY_CATEGORY_LABELS[cat]}</option>
                ))}
              </select>
              <input
                type="number"
                min={1}
                max={999}
                value={qty}
                onChange={(e) => setQty(e.target.value)}
                className="w-14 rounded-xl border border-slate-200 bg-white px-2 py-1.5 text-[10px] font-bold outline-none"
              />
              <button type="button" onClick={handleAdd} className="rounded-xl bg-amber-600 px-3 py-1.5 text-[10px] font-black text-white hover:bg-amber-700">+ 收入</button>
            </div>
            <input
              type="text"
              value={desc}
              onChange={(e) => setDesc(e.target.value.slice(0, 80))}
              placeholder="可选效果/外观说明（如：仅剩 3 发子弹 / 刻有家族徽章）"
              className="w-full rounded-xl border border-slate-200 bg-white px-2.5 py-1 text-[9.5px] outline-none focus:border-amber-400"
            />
          </div>

          <div className="space-y-1.5">
            {state.items.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-amber-200 bg-amber-50/30 p-5 text-center text-[10px] text-slate-500">
                行囊空空如也，可点击上方快捷套装或手动收入物品
              </div>
            ) : (
              state.items.map((item) => (
                <div key={item.id} className="flex items-center justify-between gap-2 rounded-2xl border border-slate-200 bg-white px-3 py-2 text-[10px]">
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5">
                      <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[8.5px] font-bold text-slate-600">{INVENTORY_CATEGORY_LABELS[item.category]}</span>
                      <span className="font-black text-slate-800 truncate">{item.name}</span>
                      <span className="font-black text-amber-700">×{item.quantity}</span>
                      {item.equipped && <span className="rounded-full bg-emerald-100 px-1.5 py-0.5 text-[8px] font-black text-emerald-700">已装备</span>}
                    </div>
                    {item.description && <p className="mt-0.5 truncate text-[9px] text-slate-500">{item.description}</p>}
                  </div>
                  <div className="flex shrink-0 items-center gap-1">
                    <button
                      type="button"
                      onClick={() => onChange(toggleInventoryEquipped(state, item.id))}
                      className={`rounded-lg border px-1.5 py-0.5 text-[9px] font-bold ${item.equipped ? 'border-emerald-300 bg-emerald-50 text-emerald-700' : 'border-slate-200 text-slate-500 hover:bg-slate-50'}`}
                    >
                      {item.equipped ? '卸下' : '装备'}
                    </button>
                    <button type="button" onClick={() => onChange(upsertInventoryItem(state, item.name, -1))} className="rounded-lg border border-slate-200 px-1.5 py-0.5 font-black text-slate-600 hover:bg-rose-50 hover:text-rose-600">−</button>
                    <button type="button" onClick={() => onChange(upsertInventoryItem(state, item.name, 1))} className="rounded-lg border border-slate-200 px-1.5 py-0.5 font-black text-slate-600 hover:bg-emerald-50 hover:text-emerald-700">＋</button>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      </div>
    </div>
  );
  return typeof document !== 'undefined' ? createPortal(content, document.body) : content;
};

// ============================================================
// 43. ST World Map & Spatial Location Graph Modal (Wave 23)
// ============================================================

export interface TavernLocationMapModalProps {
  open: boolean;
  charName: string;
  state: TavernLocationMapState;
  onChange: (next: TavernLocationMapState) => void;
  onClose: () => void;
}

export const TavernLocationMapModal: React.FC<TavernLocationMapModalProps> = ({
  open,
  charName,
  state,
  onChange,
  onClose,
}) => {
  const [locName, setLocName] = useState('');
  const [locRegion, setLocRegion] = useState('');
  const [locAtmos, setLocAtmos] = useState('');

  if (!open) return null;

  const cur = state.locations.find((l) => l.id === state.currentLocationId) || state.locations[0] || null;
  const adjacentIds = new Set(cur?.connectedIds || []);

  const handleAdd = () => {
    if (!locName.trim()) return;
    onChange(addMapLocationNode(state, locName, locRegion, locAtmos, true));
    setLocName('');
    setLocRegion('');
    setLocAtmos('');
  };

  const content = (
    <div className="fixed inset-0 z-[110] flex items-center justify-center bg-slate-900/55 p-3 pb-[max(0.75rem,env(safe-area-inset-bottom,0px))] backdrop-blur-xs" onClick={onClose}>
      <div className="flex max-h-[88vh] supports-[height:100dvh]:max-h-[88dvh] w-full max-w-lg flex-col overflow-hidden rounded-3xl border border-cyan-200/90 bg-white shadow-2xl" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between border-b border-cyan-100 bg-gradient-to-r from-cyan-50 to-sky-50 px-4 py-3">
          <div>
            <h3 className="text-xs font-black text-slate-800">🗺️ 空间地图与快速移动 · {charName}</h3>
            <p className="mt-0.5 text-[9.5px] text-slate-500">维护当前场景、相邻出口与在场人物，按 @D{state.injectDepth} 注入防空间瞬移</p>
          </div>
          <div className="flex items-center gap-2">
            <label className="flex cursor-pointer items-center gap-1 rounded-full border border-cyan-200 bg-white px-2.5 py-1 text-[9.5px] font-black text-cyan-800">
              <input type="checkbox" checked={state.enabled} onChange={(e) => onChange({ ...state, enabled: e.target.checked })} className="h-3.5 w-3.5 accent-cyan-600" />
              启用地图
            </label>
            <button type="button" onClick={onClose} aria-label="关闭空间地图" className="rounded-xl p-1.5 text-slate-400 hover:bg-white hover:text-slate-700"><X className="h-4 w-4" /></button>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto p-4 space-y-3" data-allow-scroll="true">
          <div className="flex flex-wrap gap-1.5">
            {BUILT_IN_LOCATION_MAPS.map((preset) => (
              <button
                key={preset.id}
                type="button"
                onClick={() => onChange(applyLocationMapPreset(state, preset.id))}
                className="rounded-full border border-cyan-200 bg-cyan-50/70 px-2.5 py-1 text-[9.5px] font-black text-cyan-900 hover:bg-cyan-100"
              >
                载入 {preset.label}
              </button>
            ))}
          </div>

          {cur && (
            <div className="rounded-2xl border border-cyan-300 bg-gradient-to-br from-cyan-50 to-sky-50/70 p-3 space-y-1.5">
              <div className="flex items-center justify-between">
                <span className="text-xs font-black text-cyan-950">📍 当前位置：{cur.name}{cur.region ? ` · ${cur.region}` : ''}</span>
                <span className="rounded-full bg-cyan-600 px-2 py-0.5 text-[8.5px] font-black text-white">到访 {cur.visitedCount} 次</span>
              </div>
              {cur.atmosphere && <p className="text-[9.5px] text-slate-700">{cur.atmosphere}</p>}
              {state.locations.some((l) => adjacentIds.has(l.id)) && (
                <div className="flex flex-wrap items-center gap-1.5 pt-1">
                  <span className="text-[9px] font-black text-cyan-800">直达出口：</span>
                  {state.locations.filter((l) => adjacentIds.has(l.id)).map((adj) => (
                    <button
                      key={adj.id}
                      type="button"
                      onClick={() => onChange(travelToLocationById(state, adj.id).next)}
                      className="rounded-full bg-cyan-600 px-2.5 py-0.5 text-[9px] font-black text-white hover:bg-cyan-700"
                    >
                      🚶 前往 {adj.name}
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}

          <div className="space-y-1.5">
            {state.locations.map((loc) => {
              const isHere = loc.id === cur?.id;
              return (
                <div key={loc.id} className={`flex items-center justify-between gap-2 rounded-2xl border px-3 py-2 text-[10px] ${isHere ? 'border-cyan-400 bg-cyan-50/60' : 'border-slate-200 bg-white'}`}>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5">
                      <span className="font-black text-slate-800">{loc.name}</span>
                      {loc.region && <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[8.5px] text-slate-500">{loc.region}</span>}
                      {adjacentIds.has(loc.id) && <span className="rounded-full bg-cyan-100 px-1.5 py-0.5 text-[8px] font-bold text-cyan-800">相邻</span>}
                    </div>
                    {loc.atmosphere && <p className="truncate text-[9px] text-slate-500">{loc.atmosphere}</p>}
                  </div>
                  <div className="flex shrink-0 items-center gap-1">
                    {!isHere && (
                      <button type="button" onClick={() => onChange(travelToLocationById(state, loc.id).next)} className="rounded-lg bg-cyan-600 px-2 py-0.5 text-[9px] font-black text-white hover:bg-cyan-700">
                        前往
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        const nextLocs = state.locations.filter((x) => x.id !== loc.id).map((x) => ({ ...x, connectedIds: x.connectedIds.filter((cid) => cid !== loc.id) }));
                        onChange({ ...state, locations: nextLocs, currentLocationId: state.currentLocationId === loc.id ? (nextLocs[0]?.id || '') : state.currentLocationId });
                      }}
                      className="rounded-lg p-1 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>

          <div className="rounded-2xl border border-slate-200 bg-slate-50/70 p-3 space-y-1.5">
            <div className="flex gap-1.5">
              <input type="text" value={locName} onChange={(e) => setLocName(e.target.value.slice(0, 32))} placeholder="新增地点名（如：钟楼顶层）" className="min-w-0 flex-1 rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-[10px] outline-none focus:border-cyan-400" />
              <input type="text" value={locRegion} onChange={(e) => setLocRegion(e.target.value.slice(0, 24))} placeholder="所属区域" className="w-24 rounded-xl border border-slate-200 bg-white px-2 py-1.5 text-[10px] outline-none focus:border-cyan-400" />
              <button type="button" onClick={handleAdd} className="shrink-0 rounded-xl bg-cyan-600 px-3 py-1.5 text-[10px] font-black text-white hover:bg-cyan-700">+ 连通新增</button>
            </div>
            <input type="text" value={locAtmos} onChange={(e) => setLocAtmos(e.target.value.slice(0, 120))} onKeyDown={(e) => { if (isNonComposingEnter(e)) handleAdd(); }} placeholder="环境氛围描述（自动与当前位置建立双向通道）" className="w-full rounded-xl border border-slate-200 bg-white px-2.5 py-1 text-[9.5px] outline-none focus:border-cyan-400" />
          </div>
        </div>
      </div>
    </div>
  );
  return typeof document !== 'undefined' ? createPortal(content, document.body) : content;
};

// ============================================================
// 44. ST Character Wardrobe & Outfit Switcher Modal (Wave 23)
// ============================================================

export interface TavernWardrobeModalProps {
  open: boolean;
  charName: string;
  state: TavernWardrobeState;
  onChange: (next: TavernWardrobeState) => void;
  onClose: () => void;
}

export const TavernWardrobeModal: React.FC<TavernWardrobeModalProps> = ({
  open,
  charName,
  state,
  onChange,
  onClose,
}) => {
  const [name, setName] = useState('');
  const [top, setTop] = useState('');
  const [bottom, setBottom] = useState('');
  const [outerwear, setOuterwear] = useState('');
  const [accessories, setAccessories] = useState('');

  if (!open) return null;

  const handleSave = () => {
    if (!name.trim()) return;
    onChange(upsertOutfitPreset(state, { name, top, bottom, outerwear, accessories }));
    setName('');
    setTop('');
    setBottom('');
    setOuterwear('');
    setAccessories('');
  };

  const content = (
    <div className="fixed inset-0 z-[111] flex items-center justify-center bg-slate-900/55 p-3 pb-[max(0.75rem,env(safe-area-inset-bottom,0px))] backdrop-blur-xs" onClick={onClose}>
      <div className="flex max-h-[88vh] supports-[height:100dvh]:max-h-[88dvh] w-full max-w-lg flex-col overflow-hidden rounded-3xl border border-pink-200/90 bg-white shadow-2xl" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between border-b border-pink-100 bg-gradient-to-r from-pink-50 to-rose-50 px-4 py-3">
          <div>
            <h3 className="text-xs font-black text-slate-800">👗 结构化穿搭衣橱与状态 · {charName}</h3>
            <p className="mt-0.5 text-[9.5px] text-slate-500">按 @D{state.injectDepth} 注入当前穿搭细节与实时状态，长对话不穿帮</p>
          </div>
          <div className="flex items-center gap-2">
            <label className="flex cursor-pointer items-center gap-1 rounded-full border border-pink-200 bg-white px-2.5 py-1 text-[9.5px] font-black text-pink-800">
              <input type="checkbox" checked={state.enabled} onChange={(e) => onChange({ ...state, enabled: e.target.checked })} className="h-3.5 w-3.5 accent-pink-600" />
              启用衣橱
            </label>
            <button type="button" onClick={onClose} aria-label="关闭衣橱" className="rounded-xl p-1.5 text-slate-400 hover:bg-white hover:text-slate-700"><X className="h-4 w-4" /></button>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto p-4 space-y-3" data-allow-scroll="true">
          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-[10px] font-black text-slate-700">
              <span>✨ 实时衣着状态</span>
              {state.outfits.length === 0 && (
                <button type="button" onClick={() => onChange(seedWardrobeStarters(state))} className="rounded-full bg-pink-600 px-2.5 py-0.5 text-[9px] font-black text-white hover:bg-pink-700">
                  一键载入 4 套预设穿搭
                </button>
              )}
            </div>
            <div className="flex flex-wrap gap-1">
              {WARDROBE_CONDITION_CHIPS.map((chip) => (
                <button
                  key={chip}
                  type="button"
                  onClick={() => onChange({ ...state, enabled: true, condition: chip })}
                  className={`rounded-full border px-2 py-0.5 text-[9px] font-bold transition ${state.condition === chip ? 'border-pink-500 bg-pink-600 text-white' : 'border-pink-200 bg-white text-pink-900 hover:bg-pink-50'}`}
                >
                  {chip}
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-1.5">
            {state.outfits.map((o) => {
              const active = o.id === state.activeOutfitId;
              return (
                <div
                  key={o.id}
                  onClick={() => onChange({ ...state, enabled: true, activeOutfitId: o.id })}
                  className={`cursor-pointer rounded-2xl border p-2.5 transition ${active ? 'border-pink-400 bg-pink-50/80 shadow-xs' : 'border-slate-200 bg-white hover:bg-slate-50'}`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5 text-[10.5px] font-black text-slate-800">
                      <span>{o.name}</span>
                      {active && <span className="rounded-full bg-pink-600 px-1.5 py-0.5 text-[8px] text-white">穿着中</span>}
                    </div>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        const next = state.outfits.filter((x) => x.id !== o.id);
                        onChange({ ...state, outfits: next, activeOutfitId: state.activeOutfitId === o.id ? (next[0]?.id || '') : state.activeOutfitId });
                      }}
                      className="rounded-lg p-1 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                  <p className="mt-1 text-[9.5px] text-slate-600">
                    {[o.top, o.bottom, o.outerwear, o.footwear, o.accessories, o.hairAndMakeup].filter(Boolean).join(' · ')}
                  </p>
                </div>
              );
            })}
          </div>

          <div className="rounded-2xl border border-slate-200 bg-slate-50/70 p-3 space-y-1.5">
            <div className="text-[10px] font-black text-slate-700">+ 新增自定义套装</div>
            <div className="grid grid-cols-2 gap-1.5 text-[10px]">
              <input type="text" value={name} onChange={(e) => setName(e.target.value.slice(0, 28))} placeholder="套装名（如：学院制服）" className="rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 outline-none focus:border-pink-400" />
              <input type="text" value={top} onChange={(e) => setTop(e.target.value.slice(0, 60))} placeholder="上装（如：白衬衫与领结）" className="rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 outline-none focus:border-pink-400" />
              <input type="text" value={bottom} onChange={(e) => setBottom(e.target.value.slice(0, 60))} placeholder="下装（如：格纹百褶裙）" className="rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 outline-none focus:border-pink-400" />
              <input type="text" value={outerwear} onChange={(e) => setOuterwear(e.target.value.slice(0, 60))} placeholder="外套（可选）" className="rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 outline-none focus:border-pink-400" />
            </div>
            <div className="flex gap-1.5">
              <input type="text" value={accessories} onChange={(e) => setAccessories(e.target.value.slice(0, 60))} placeholder="配饰/发型妆容（可选）" className="min-w-0 flex-1 rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-[10px] outline-none focus:border-pink-400" />
              <button type="button" onClick={handleSave} className="shrink-0 rounded-xl bg-pink-600 px-3 py-1.5 text-[10px] font-black text-white hover:bg-pink-700">保存并换上</button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
  return typeof document !== 'undefined' ? createPortal(content, document.body) : content;
};

// ============================================================
// 47. ST Timed Status Effects / Buffs & Conditions Modal (Wave 23)
// ============================================================

export interface TavernStatusEffectsModalProps {
  open: boolean;
  charName: string;
  state: TavernStatusEffectsState;
  onChange: (next: TavernStatusEffectsState) => void;
  onClose: () => void;
}

export const TavernStatusEffectsModal: React.FC<TavernStatusEffectsModalProps> = ({
  open,
  charName,
  state,
  onChange,
  onClose,
}) => {
  const [name, setName] = useState('');
  const [note, setNote] = useState('');
  const [turns, setTurns] = useState('4');
  const [target, setTarget] = useState<'char' | 'user' | 'both'>('char');
  const [category, setCategory] = useState<StatusEffectCategory>('physical');

  if (!open) return null;

  const handleAdd = () => {
    if (!name.trim()) return;
    const tNum = turns.trim() === '' ? null : Math.max(1, Number(turns) || 4);
    onChange(addStatusEffectItem(state, { name, target, category, effectNote: note, remainingTurns: tNum }));
    setName('');
    setNote('');
  };

  const content = (
    <div className="fixed inset-0 z-[114] flex items-center justify-center bg-slate-900/55 p-3 pb-[max(0.75rem,env(safe-area-inset-bottom,0px))] backdrop-blur-xs" onClick={onClose}>
      <div className="flex max-h-[88vh] supports-[height:100dvh]:max-h-[88dvh] w-full max-w-lg flex-col overflow-hidden rounded-3xl border border-fuchsia-200/90 bg-white shadow-2xl" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between border-b border-fuchsia-100 bg-gradient-to-r from-fuchsia-50 to-pink-50 px-4 py-3">
          <div>
            <h3 className="text-xs font-black text-slate-800">⚡ 限时状态 Buff / Debuff 与回合倒计时 · {charName}</h3>
            <p className="mt-0.5 text-[9.5px] text-slate-500">每次发送消息自动扣减 1 回合直至自然消退，按 @D{state.injectDepth} 注入</p>
          </div>
          <div className="flex items-center gap-2">
            <label className="flex cursor-pointer items-center gap-1 rounded-full border border-fuchsia-200 bg-white px-2.5 py-1 text-[9.5px] font-black text-fuchsia-800">
              <input type="checkbox" checked={state.enabled} onChange={(e) => onChange({ ...state, enabled: e.target.checked })} className="h-3.5 w-3.5 accent-fuchsia-600" />
              启用状态
            </label>
            <button type="button" onClick={onClose} aria-label="关闭状态栏" className="rounded-xl p-1.5 text-slate-400 hover:bg-white hover:text-slate-700"><X className="h-4 w-4" /></button>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto p-4 space-y-3" data-allow-scroll="true">
          <div className="space-y-1.5">
            <div className="text-[10px] font-black text-slate-700">✨ 一键施加高频 RP 状态芯片</div>
            <div className="flex flex-wrap gap-1">
              {BUILT_IN_STATUS_EFFECT_CHIPS.map((chip) => (
                <button
                  key={chip.name}
                  type="button"
                  onClick={() => onChange(addStatusEffectItem(state, chip))}
                  className="rounded-full border border-fuchsia-200 bg-fuchsia-50/70 px-2.5 py-0.5 text-[9px] font-bold text-fuchsia-900 hover:bg-fuchsia-100"
                >
                  {chip.name}
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-1.5">
            <div className="text-[10px] font-black text-slate-700">🔥 当前生效中状态（{state.effects.length}）</div>
            {state.effects.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-fuchsia-200 bg-fuchsia-50/20 p-4 text-center text-[10px] text-slate-500">
                当前无生效临时状态，点击上方芯片或自定义添加
              </div>
            ) : (
              state.effects.map((eff) => (
                <div key={eff.id} className="flex items-center justify-between gap-2 rounded-2xl border border-fuchsia-200/80 bg-white px-3 py-2 text-[10px]">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="font-black text-slate-800">{eff.name}</span>
                      <span className="rounded-full bg-slate-100 px-1.5 py-0.5 text-[8.5px] font-bold text-slate-600">
                        {eff.target === 'char' ? charName : eff.target === 'user' ? '玩家' : '双方'}
                      </span>
                      <span className="rounded-full bg-fuchsia-100 px-1.5 py-0.5 text-[8.5px] font-black text-fuchsia-800">
                        {eff.remainingTurns === null ? '持续' : `剩 ${eff.remainingTurns} 轮`}
                      </span>
                    </div>
                    {eff.effectNote && <p className="mt-0.5 truncate text-[9px] text-slate-500">{eff.effectNote}</p>}
                  </div>
                  <button type="button" onClick={() => onChange({ ...state, effects: state.effects.filter((x) => x.id !== eff.id) })} className="rounded-lg p-1 text-slate-400 hover:bg-rose-50 hover:text-rose-600">
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              ))
            )}
          </div>

          <div className="rounded-2xl border border-slate-200 bg-slate-50/70 p-3 space-y-1.5">
            <div className="flex flex-wrap gap-1.5 text-[10px]">
              <input type="text" value={name} onChange={(e) => setName(e.target.value.slice(0, 28))} placeholder="自定义状态名（如：冻僵）" className="min-w-[120px] flex-1 rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 outline-none focus:border-fuchsia-400" />
              <select value={target} onChange={(e) => setTarget(e.target.value as 'char' | 'user' | 'both')} className="rounded-xl border border-slate-200 bg-white px-2 py-1.5 font-bold">
                <option value="char">角色</option>
                <option value="user">玩家</option>
                <option value="both">双方</option>
              </select>
              <select value={category} onChange={(e) => setCategory(e.target.value as StatusEffectCategory)} className="rounded-xl border border-slate-200 bg-white px-2 py-1.5 font-bold">
                <option value="physical">生理</option>
                <option value="mental">心理</option>
                <option value="special">特殊</option>
              </select>
              <input type="number" min={1} max={99} value={turns} onChange={(e) => setTurns(e.target.value)} placeholder="留空常驻" className="w-16 rounded-xl border border-slate-200 bg-white px-2 py-1.5 font-bold outline-none" title="持续回合数（留空=常驻）" />
            </div>
            <div className="flex gap-1.5">
              <input type="text" value={note} onChange={(e) => setNote(e.target.value.slice(0, 100))} onKeyDown={(e) => { if (isNonComposingEnter(e)) handleAdd(); }} placeholder="状态表现与剧情影响说明" className="min-w-0 flex-1 rounded-xl border border-slate-200 bg-white px-2.5 py-1 text-[9.5px] outline-none focus:border-fuchsia-400" />
              <button type="button" onClick={handleAdd} className="shrink-0 rounded-xl bg-fuchsia-600 px-3 py-1 text-[10px] font-black text-white hover:bg-fuchsia-700">+ 施加</button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
  return typeof document !== 'undefined' ? createPortal(content, document.body) : content;
};
