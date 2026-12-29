// Wave 74: GroupStrategy, DataMaid, GuidedRegen, Injections & CreatorNotes modals (discovery/transfer modals split into ./TavernChatDiscoveryModals)
import React, { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { useOverlayBack } from './useOverlayBack';
import { DelimitedListInput } from './DelimitedListInput';
import {
  Check,
  Copy,
  HardDrive,
  Plus,
  Sparkles,
  StickyNote,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import type { TavernCharacterCard } from '../../core/tavern/tavernTypes';
import type { TavernPromptInjection } from '../../core/tavern/tavernSlashCommands';
import {
  getEffectiveTalkativeness,
  type TavernGroupActivationStrategy,
  type TavernGroupChatSettings,
} from '../../core/tavern/tavernGroupChat';
import {
  cleanTavernStorageItemsAsync,
  formatBytesReadable,
  scanTavernStorageDataMaid,
  scanTavernStorageDataMaidAsync,
  type TavernDataMaidReport,
} from '../../core/tavern/tavernDataMaid';
import { sanitizeCreatorNotesText } from '../../core/tavern/tavernTextSanitizer';
import { TavernMessageContent } from './TavernMessageContent';

export interface TavernGroupStrategyModalProps {
  open: boolean;
  onClose: () => void;
  participants: TavernCharacterCard[];
  settings: TavernGroupChatSettings;
  onChange: (next: TavernGroupChatSettings) => void;
  onReorderParticipant?: (cardId: string, direction: 'up' | 'down') => void;
}

const STRATEGY_OPTIONS: Array<{ id: TavernGroupActivationStrategy; label: string; desc: string }> = [
  { id: 'natural', label: '自然点名 + 健谈度', desc: '优先响应被提及的角色，未点名时按健谈度掷骰' },
  { id: 'list', label: '顺序轮流 (List)', desc: '严格按在场成员列表依次轮流发言' },
  { id: 'pooled', label: '公平池 (Pooled)', desc: '本轮未发言的成员优先，全员说满一轮后重置' },
  { id: 'manual', label: '手动点名 (Manual)', desc: '仅触发明确点名或指定发言的角色' },
];

export const TavernGroupStrategyModal: React.FC<TavernGroupStrategyModalProps> = ({
  open,
  onClose,
  participants,
  settings,
  onChange,
  onReorderParticipant,
}) => {
  if (!open) return null;
  const content = (
    <div
      className="fixed inset-0 z-[95] flex items-center justify-center bg-black/55 p-3 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        className="flex max-h-[85vh] w-full max-w-md flex-col overflow-hidden rounded-3xl border border-pink-100 bg-white shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-pink-100 bg-pink-50/50 px-4 py-3">
          <div className="flex items-center gap-2">
            <Users className="h-4 w-4 text-pink-500" />
            <span className="text-xs font-black text-slate-800">ST 1.19 群聊编排与健谈度设置</span>
          </div>
          <button type="button" onClick={onClose} aria-label="关闭" className="rounded-xl p-1.5 text-slate-400 hover:bg-white hover:text-slate-700">
            <X className="h-4 w-4" />
          </button>
        </div>
        <div className="overflow-y-auto p-4 space-y-4">
          <div className="space-y-1.5">
            <div className="text-[10.5px] font-black text-slate-700">发言触发策略（Activation Strategy）</div>
            <div className="grid grid-cols-1 gap-1.5">
              {STRATEGY_OPTIONS.map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => onChange({ ...settings, activationStrategy: opt.id })}
                  className={`rounded-xl border px-3 py-2 text-left transition ${
                    settings.activationStrategy === opt.id
                      ? 'border-pink-400 bg-pink-50 text-pink-900'
                      : 'border-slate-200 bg-white text-slate-700 hover:border-pink-200'
                  }`}
                >
                  <div className="text-[11px] font-black">{opt.label}</div>
                  <div className="text-[9.5px] text-slate-500">{opt.desc}</div>
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-1.5">
            <div className="text-[10.5px] font-black text-slate-700">群聊设定注入模式（Generation Mode）</div>
            <div className="grid grid-cols-3 gap-1.5">
              <button
                type="button"
                onClick={() => onChange({ ...settings, generationMode: 'append' })}
                className={`rounded-xl border px-2.5 py-2 text-left text-[9.5px] transition ${
                  settings.generationMode === 'append' ? 'border-pink-400 bg-pink-50 font-black text-pink-800' : 'border-slate-200 text-slate-600'
                }`}
              >
                <div>拼合在场</div>
                <div className="mt-0.5 text-[8.5px] font-normal text-slate-500">了解未禁言同伴</div>
              </button>
              <button
                type="button"
                onClick={() => onChange({ ...settings, generationMode: 'append_disabled' })}
                className={`rounded-xl border px-2.5 py-2 text-left text-[9.5px] transition ${
                  settings.generationMode === 'append_disabled' ? 'border-pink-400 bg-pink-50 font-black text-pink-800' : 'border-slate-200 text-slate-600'
                }`}
              >
                <div>含禁言在场</div>
                <div className="mt-0.5 text-[8.5px] font-normal text-slate-500">禁言者仍在视野内</div>
              </button>
              <button
                type="button"
                onClick={() => onChange({ ...settings, generationMode: 'swap' })}
                className={`rounded-xl border px-2.5 py-2 text-left text-[9.5px] transition ${
                  settings.generationMode === 'swap' ? 'border-pink-400 bg-pink-50 font-black text-pink-800' : 'border-slate-200 text-slate-600'
                }`}
              >
                <div>仅发言人</div>
                <div className="mt-0.5 text-[8.5px] font-normal text-slate-500">Swap 省 Token</div>
              </button>
            </div>
            {settings.generationMode !== 'swap' && (
              <div className="grid grid-cols-2 gap-2 pt-1">
                <input
                  type="text"
                  value={settings.joinPrefix || ''}
                  onChange={(e) => onChange({ ...settings, joinPrefix: e.target.value || undefined })}
                  placeholder="同伴前缀（可选，支持 {{char}}）"
                  className="rounded-lg border border-slate-200 px-2 py-1 text-[9.5px] text-slate-700 outline-none focus:border-pink-400"
                />
                <input
                  type="text"
                  value={settings.joinSuffix || ''}
                  onChange={(e) => onChange({ ...settings, joinSuffix: e.target.value || undefined })}
                  placeholder="同伴后缀（可选）"
                  className="rounded-lg border border-slate-200 px-2 py-1 text-[9.5px] text-slate-700 outline-none focus:border-pink-400"
                />
              </div>
            )}
          </div>

          <div className="space-y-1">
            <div className="flex items-center justify-between gap-2">
              <div className="text-[10.5px] font-black text-slate-700">群聊公共场景与背景（Group Scenario）</div>
              <label className="flex items-center gap-1 text-[9.5px] font-bold text-pink-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={settings.scenarioOverride === true}
                  onChange={(e) => onChange({ ...settings, scenarioOverride: e.target.checked || undefined })}
                  className="h-3 w-3 rounded accent-pink-500"
                />
                覆写单卡场景
              </label>
            </div>
            <textarea
              rows={2}
              value={settings.groupScenario || ''}
              onChange={(e) => onChange({ ...settings, groupScenario: e.target.value || undefined })}
              placeholder="可选：描述所有角色共处的舞台、时间与共同事件（全员共享可见）"
              className="w-full rounded-xl border border-slate-200 px-2.5 py-1.5 text-[10px] text-slate-700 outline-none focus:border-pink-400"
            />
          </div>

          <label className="flex items-center gap-2 text-[10.5px] font-bold text-slate-700 cursor-pointer">
            <input
              type="checkbox"
              checked={settings.allowSelfResponses}
              onChange={(e) => onChange({ ...settings, allowSelfResponses: e.target.checked })}
              className="h-3.5 w-3.5 rounded accent-pink-500"
            />
            允许同一角色连续发言（allow_self_responses）
          </label>

          <label className="flex items-center gap-2 text-[10.5px] font-bold text-slate-700 cursor-pointer">
            <input
              type="checkbox"
              checked={settings.favOnly === true}
              onChange={(e) => onChange({ ...settings, favOnly: e.target.checked || undefined })}
              className="h-3.5 w-3.5 rounded accent-pink-500"
            />
            仅置顶/星标角色参与自动发言（ST fav_only）
          </label>

          <label className="flex items-center gap-2 text-[10.5px] font-bold text-slate-700 cursor-pointer">
            <input
              type="checkbox"
              checked={settings.hideMutedSprites === true}
              onChange={(e) => onChange({ ...settings, hideMutedSprites: e.target.checked })}
              className="h-3.5 w-3.5 rounded accent-pink-500"
            />
            静音成员自动隐藏 VN 舞台立绘（hideMutedSprites）
          </label>

          <div className="space-y-1 border-t border-pink-100 pt-3">
            <div className="flex items-center justify-between text-[10.5px] font-black text-slate-700">
              <span>连续自动演戏间隔（ST Auto-Mode Delay）</span>
              <span className="font-mono text-pink-600">{settings.autoModeDelaySec ?? 6} 秒</span>
            </div>
            <input
              type="range"
              min={3}
              max={60}
              step={1}
              value={settings.autoModeDelaySec ?? 6}
              onChange={(e) => onChange({ ...settings, autoModeDelaySec: Number(e.target.value) })}
              className="w-full accent-pink-500"
            />
            <div className="text-[9px] text-slate-400">在群聊快捷栏点击「自动演戏」后，角色将按此节奏持续接龙，随时可暂停。</div>
          </div>

          <div className="space-y-2 border-t border-pink-100 pt-3">
            <div className="text-[10.5px] font-black text-slate-700">角色健谈度与轮流顺序（Talkativeness & Order）</div>
            {participants.map((card, idx) => {
              const val = getEffectiveTalkativeness(card, settings);
              return (
                <div key={card.id} className="space-y-1">
                  <div className="flex items-center justify-between text-[10px] font-bold text-slate-700">
                    <span className="flex items-center gap-1.5">
                      <span>{idx + 1}. {card.nickname || card.name}</span>
                      {onReorderParticipant && participants.length > 1 && (
                        <span className="inline-flex items-center gap-0.5">
                          <button
                            type="button"
                            disabled={idx === 0}
                            onClick={() => onReorderParticipant(card.id, 'up')}
                            title="上移发言顺序"
                            className="rounded border border-slate-200 px-1 text-[9px] text-slate-500 hover:border-pink-300 hover:text-pink-600 disabled:opacity-30"
                          >
                            ↑
                          </button>
                          <button
                            type="button"
                            disabled={idx === participants.length - 1}
                            onClick={() => onReorderParticipant(card.id, 'down')}
                            title="下移发言顺序"
                            className="rounded border border-slate-200 px-1 text-[9px] text-slate-500 hover:border-pink-300 hover:text-pink-600 disabled:opacity-30"
                          >
                            ↓
                          </button>
                        </span>
                      )}
                    </span>
                    <span className="font-mono text-pink-600">{Math.round(val * 100)}%</span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={100}
                    step={5}
                    value={Math.round(val * 100)}
                    onChange={(e) => onChange({
                      ...settings,
                      talkativenessByCard: {
                        ...settings.talkativenessByCard,
                        [card.id]: Number(e.target.value) / 100,
                      },
                    })}
                    className="w-full accent-pink-500"
                  />
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
  return typeof document !== 'undefined' ? createPortal(content, document.body) : content;
};


// ============================================================
// 5. ST 1.19 Data Maid 存储空间体检与安全清理管家
// ============================================================

export interface TavernDataMaidModalProps {
  open: boolean;
  validCardIds: string[] | null;
  getValidCardIds: () => string[] | null;
  onClose: () => void;
  onCleaned?: (removedCount: number, freedBytes: number) => void;
}

export const TavernDataMaidModal: React.FC<TavernDataMaidModalProps> = ({
  open,
  validCardIds,
  getValidCardIds,
  onClose,
  onCleaned,
}) => {
  const [refreshTick, setRefreshTick] = useState(0);
  const syncReport = useMemo(() => (open ? scanTavernStorageDataMaid(validCardIds) : null), [open, validCardIds, refreshTick]);
  const [asyncReport, setAsyncReport] = useState<TavernDataMaidReport | null>(null);
  const report = asyncReport ?? syncReport;
  const [selectedKeys, setSelectedKeys] = useState<Set<string>>(() => new Set());
  const [resultNotice, setResultNotice] = useState('');
  const [cleaning, setCleaning] = useState(false);

  useEffect(() => {
    if (!open) {
      setAsyncReport(null);
      return;
    }
    let cancelled = false;
    void scanTavernStorageDataMaidAsync(validCardIds).then((next) => {
      if (!cancelled) setAsyncReport(next);
    }).catch(() => {});
    return () => { cancelled = true; };
  }, [open, validCardIds, refreshTick]);

  useEffect(() => {
    if (open) {
      setSelectedKeys(new Set());
      setResultNotice('');
    }
  }, [open]);

  if (!open || !report) return null;

  const toggleKey = (key: string) => {
    setSelectedKeys((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  };

  const selectAllSafe = () => {
    setSelectedKeys(new Set(report.items.filter((i) => i.safeToDelete).map((i) => i.storageKey)));
  };

  const handleClean = async () => {
    const keys = [...selectedKeys];
    if (keys.length === 0 || cleaning) return;
    const selectedItems = report.items.filter((item) => selectedKeys.has(item.storageKey));
    const totalBytes = selectedItems.reduce((sum, item) => sum + item.bytes, 0);
    const riskyItems = selectedItems.filter((item) => !item.safeToDelete);
    const confirmMsg = riskyItems.length > 0
      ? `⚠️ 已选 ${keys.length} 项（共 ${formatBytesReadable(totalBytes)}），其中包含 ${riskyItems.length} 项【活跃会话/重要数据】（如「${riskyItems[0].label}」），删除后不可恢复！确定继续清理吗？`
      : `确定清理已选的 ${keys.length} 项缓存/孤立数据（共 ${formatBytesReadable(totalBytes)}）吗？`;
    if (typeof window !== 'undefined' && !window.confirm(confirmMsg)) return;
    setCleaning(true);
    try {
      const selectedLarge = new Set(report.items.filter((item) => item.category === 'large_session' && selectedKeys.has(item.storageKey)).map((item) => item.storageKey));
      const res = await cleanTavernStorageItemsAsync(keys, getValidCardIds(), selectedLarge);
      setSelectedKeys(new Set());
      setResultNotice(`已安全清理 ${res.removedCount} 项，释放 ${formatBytesReadable(res.freedBytes)}`);
      setRefreshTick((t) => t + 1);
      onCleaned?.(res.removedCount, res.freedBytes);
    } finally {
      setCleaning(false);
    }
  };

  const usagePct = Math.min(100, Math.round((report.totalLocalStorageBytes / report.estimatedQuotaBytes) * 100));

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
            <HardDrive className="h-4 w-4 text-pink-500" />
            <span className="text-xs font-black text-slate-800">存储空间管家（ST Data Maid）</span>
          </div>
          <button type="button" onClick={onClose} aria-label="关闭" className="rounded-xl p-1.5 text-slate-400 hover:bg-white hover:text-slate-700">
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="overflow-y-auto p-4 space-y-3">
          <div className="rounded-2xl border border-slate-200 bg-slate-50/80 p-3 space-y-1.5">
            <div className="flex flex-wrap items-center justify-between gap-1 text-[11px] font-bold text-slate-700">
              <span>LocalStorage：{formatBytesReadable(report.totalLocalStorageBytes)}</span>
              {typeof report.totalIndexedDbBytes === 'number' && report.totalIndexedDbBytes > 0 && (
                <span className="text-indigo-600">IndexedDB：{formatBytesReadable(report.totalIndexedDbBytes)}</span>
              )}
              <span className="text-emerald-600">可安全释放：{formatBytesReadable(report.reclaimableBytes)}</span>
            </div>
            <div className="h-2 w-full overflow-hidden rounded-full bg-slate-200">
              <div
                className={`h-full transition-all ${usagePct >= 80 ? 'bg-rose-500' : 'bg-pink-500'}`}
                style={{ width: `${Math.max(3, usagePct)}%` }}
              />
            </div>
          </div>

          {resultNotice && (
            <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-[11px] font-bold text-emerald-700">
              {resultNotice}
            </div>
          )}

          <div className="flex items-center justify-between">
            <span className="text-[10.5px] font-black text-slate-700">扫描到 {report.items.length} 个可关注项目</span>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={selectAllSafe}
                className="rounded-lg border border-pink-200 bg-pink-50 px-2 py-1 text-[10px] font-bold text-pink-700 hover:bg-pink-100"
              >
                全选安全可清项
              </button>
              <button
                type="button"
                disabled={selectedKeys.size === 0 || cleaning}
                onClick={() => void handleClean()}
                className="flex items-center gap-1 rounded-lg bg-rose-500 px-2.5 py-1 text-[10px] font-bold text-white disabled:opacity-40"
              >
                <Trash2 className="h-3 w-3" />
                {cleaning ? '清理中…' : `清理已选 (${selectedKeys.size})`}
              </button>
            </div>
          </div>

          {report.items.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-slate-200 py-8 text-center text-xs text-slate-500">
              本地存储非常干净，暂未发现孤立存档或冗余缓存！
            </div>
          ) : (
            <div className="space-y-2">
              {report.items.map((item) => {
                const checked = selectedKeys.has(item.storageKey);
                return (
                  <label
                    key={item.id}
                    className={`flex items-start gap-2.5 rounded-2xl border p-2.5 cursor-pointer transition ${
                      checked ? 'border-rose-300 bg-rose-50/50' : 'border-slate-200 bg-white hover:border-pink-200'
                    }`}
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() => toggleKey(item.storageKey)}
                      className="mt-1 h-3.5 w-3.5 accent-rose-500"
                    />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex min-w-0 items-center gap-1.5">
                          <span className="truncate text-[11px] font-black text-slate-800">{item.label}</span>
                          {item.safeToDelete ? (
                            <span className="shrink-0 rounded-full border border-emerald-200 bg-emerald-50 px-1.5 py-0.2 text-[8.5px] font-bold text-emerald-700">安全可清</span>
                          ) : (
                            <span data-testid="data-maid-risky-badge" className="shrink-0 rounded-full border border-amber-300 bg-amber-50 px-1.5 py-0.2 text-[8.5px] font-black text-amber-800">⚠️ 活跃会话，谨慎清理</span>
                          )}
                        </div>
                        <span className="shrink-0 font-mono text-[10px] font-bold text-pink-600">{formatBytesReadable(item.bytes)}</span>
                      </div>
                      <p className="mt-0.5 text-[10px] text-slate-500">{item.detail}</p>
                    </div>
                  </label>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
  return typeof document !== 'undefined' ? createPortal(content, document.body) : content;
};


export interface TavernGuidedRegenModalProps {
  open: boolean;
  charName: string;
  onClose: () => void;
  onConfirm: (guidance: string) => void;
}

const GUIDED_REGEN_CHIPS = [
  '语气更温柔细腻，多写神态与心理描写',
  '加快节奏，直接推进到下一幕冲突或转折',
  '回复更长更沉浸，加强环境氛围感',
  '收敛说教，严格贴合角色性格与口吻',
  '放慢节奏拉扯，增加眼神与肢体细节',
  '精简为自然口语化对白，减少冗长旁白',
  '制造一个意想不到的突发小插曲或悬念',
  '先表现出犹豫与试探，再反问玩家一个问题',
];

export const TavernGuidedRegenModal: React.FC<TavernGuidedRegenModalProps> = ({
  open,
  charName,
  onClose,
  onConfirm,
}) => {
  const [guidance, setGuidance] = useState('');

  useEffect(() => {
    if (open) setGuidance('');
  }, [open]);

  if (!open) return null;

  const content = (
    <div
      className="fixed inset-0 z-[95] flex items-center justify-center bg-black/55 p-3 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        className="flex max-h-[85vh] w-full max-w-lg flex-col overflow-hidden rounded-3xl border border-violet-100 bg-white shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex shrink-0 items-center justify-between border-b border-violet-100 bg-violet-50/70 px-4 py-3">
          <div className="flex items-center gap-2">
            <Sparkles className="h-4 w-4 text-violet-600" />
            <span className="text-xs font-black text-slate-800">带方向重摇 · {charName}</span>
          </div>
          <button type="button" onClick={onClose} aria-label="关闭" className="rounded-xl p-1.5 text-slate-400 hover:bg-white hover:text-slate-700">
            <X className="h-4 w-4" />
          </button>
        </div>

        <div data-allow-scroll="true" className="min-h-0 flex-1 overflow-y-auto p-4 space-y-3">
          <p className="text-[10.5px] leading-relaxed text-slate-500">
            输入临时导演指引重新生成本楼候选（不会插入额外玩家气泡，原有回复会保留在 Swipe 候选中随时切换）。
          </p>
          <div className="flex flex-wrap gap-1.5">
            {GUIDED_REGEN_CHIPS.map((chip) => (
              <button
                key={chip}
                type="button"
                onClick={() => setGuidance(chip)}
                className="rounded-full border border-violet-200 bg-violet-50/60 px-2.5 py-1 text-[9.5px] font-bold text-violet-700 hover:bg-violet-100 transition"
              >
                {chip}
              </button>
            ))}
          </div>
          <textarea
            rows={4}
            value={guidance}
            onChange={(e) => setGuidance(e.target.value.slice(0, 600))}
            placeholder="例如：不要这么快答应，先表现出犹豫和戒备，再反问玩家一个问题..."
            className="w-full resize-y rounded-2xl border border-violet-200 bg-slate-50/60 p-3 text-xs leading-relaxed text-slate-800 outline-none focus:border-violet-400 focus:bg-white"
          />
          <div className="flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-[11px] font-bold text-slate-600 hover:bg-slate-50 transition"
            >
              取消
            </button>
            <button
              type="button"
              disabled={!guidance.trim()}
              onClick={() => {
                if (!guidance.trim()) return;
                onConfirm(guidance.trim());
                onClose();
              }}
              className="rounded-xl bg-violet-600 px-4 py-2 text-[11px] font-black text-white shadow-sm hover:bg-violet-700 disabled:opacity-40 transition"
            >
              开始定向重摇
            </button>
          </div>
        </div>
      </div>
    </div>
  );
  return typeof document !== 'undefined' ? createPortal(content, document.body) : content;
};


export interface TavernInjectionsModalProps {
  open: boolean;
  charName: string;
  injections: TavernPromptInjection[];
  onAdd: (entry: Omit<TavernPromptInjection, 'updatedAt'>) => void;
  onDelete: (id: string) => void;
  onClearAll: () => void;
  onClose: () => void;
}

export const TavernInjectionsModal: React.FC<TavernInjectionsModalProps> = ({
  open,
  charName,
  injections,
  onAdd,
  onDelete,
  onClearAll,
  onClose,
}) => {
  const [idInput, setIdInput] = useState('rule_1');
  const [position, setPosition] = useState<'in_chat' | 'before' | 'after'>('in_chat');
  const [depth, setDepth] = useState(0);
  const [role, setRole] = useState<'system' | 'user' | 'assistant'>('system');
  const [ephemeral, setEphemeral] = useState(false);
  const [text, setText] = useState('');

  if (!open) return null;

  const content = (
    <div
      className="fixed inset-0 z-[95] flex items-center justify-center bg-black/55 p-3 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        className="flex max-h-[85vh] w-full max-w-lg flex-col overflow-hidden rounded-3xl border border-cyan-100 bg-white shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-cyan-100 bg-cyan-50/70 px-4 py-3">
          <div className="flex items-center gap-2">
            <Sparkles className="h-4 w-4 text-cyan-600" />
            <span className="text-xs font-black text-slate-800">临时提示词注入 (/inject) · {charName}（{injections.length} 条）</span>
          </div>
          <div className="flex items-center gap-1.5">
            {injections.length > 0 && (
              <button
                type="button"
                onClick={onClearAll}
                className="rounded-xl border border-rose-200 bg-rose-50 px-2.5 py-1 text-[10px] font-black text-rose-600 hover:bg-rose-100"
              >
                全部清空
              </button>
            )}
            <button type="button" onClick={onClose} aria-label="关闭" className="rounded-xl p-1.5 text-slate-400 hover:bg-white hover:text-slate-700">
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        <div className="overflow-y-auto p-4 space-y-3">
          <div className="rounded-2xl border border-cyan-100 bg-cyan-50/35 p-3 space-y-2">
            <div className="text-[10.5px] font-black text-cyan-900">新增 / 覆盖注入规则</div>
            <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-4">
              <input
                value={idInput}
                onChange={(e) => setIdInput(e.target.value)}
                placeholder="标签 ID"
                maxLength={64}
                className="rounded-xl border border-cyan-200 bg-white px-2 py-1 text-[10px] text-slate-800 outline-none"
              />
              <select
                value={position}
                onChange={(e) => setPosition(e.target.value as 'in_chat' | 'before' | 'after')}
                className="rounded-xl border border-cyan-200 bg-white px-2 py-1 text-[10px] font-bold text-slate-700 outline-none"
              >
                <option value="in_chat">对话深度 @D</option>
                <option value="before">系统前置</option>
                <option value="after">系统后置</option>
              </select>
              <select
                value={role}
                onChange={(e) => setRole(e.target.value as 'system' | 'user' | 'assistant')}
                className="rounded-xl border border-cyan-200 bg-white px-2 py-1 text-[10px] font-bold text-slate-700 outline-none"
              >
                <option value="system">System</option>
                <option value="user">User</option>
                <option value="assistant">Assistant</option>
              </select>
              <input
                type="number"
                min={0}
                max={20}
                value={depth}
                disabled={position !== 'in_chat'}
                onChange={(e) => setDepth(Math.min(20, Math.max(0, Math.round(Number(e.target.value) || 0))))}
                placeholder="深度 @D"
                className="rounded-xl border border-cyan-200 bg-white px-2 py-1 text-center font-mono text-[10px] text-slate-800 outline-none disabled:opacity-40"
              />
            </div>
            <textarea
              rows={2}
              value={text}
              onChange={(e) => setText(e.target.value.slice(0, 4000))}
              placeholder="输入要动态注入到上下文的规则、氛围或状态提示（支持宏）…"
              className="w-full resize-y rounded-xl border border-cyan-200 bg-white p-2 text-[11px] text-slate-800 outline-none"
            />
            <div className="flex items-center justify-between gap-2">
              <label className="flex items-center gap-1.5 text-[10px] font-bold text-slate-600 cursor-pointer">
                <input
                  type="checkbox"
                  checked={ephemeral}
                  onChange={(e) => setEphemeral(e.target.checked)}
                  className="accent-cyan-600"
                />
                仅本轮生效（发送后自动清除 ephemeral）
              </label>
              <button
                type="button"
                disabled={!text.trim()}
                onClick={() => {
                  if (!text.trim()) return;
                  onAdd({
                    id: idInput.trim() || `inj_${Date.now().toString(36)}`,
                    text: text.trim(),
                    position,
                    depth,
                    role,
                    ephemeral,
                    scan: false,
                  });
                  setText('');
                  setIdInput(`rule_${injections.length + 2}`);
                }}
                className="rounded-xl bg-cyan-600 px-3 py-1 text-[10.5px] font-black text-white shadow-xs hover:bg-cyan-700 disabled:opacity-40"
              >
                添加注入
              </button>
            </div>
          </div>

          {injections.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-slate-200 py-6 text-center text-[11px] text-slate-400">
              当前会话没有激活的 /inject 临时注入规则。
            </div>
          ) : (
            <div className="space-y-2">
              {injections.map((inj) => (
                <div key={inj.id} className="rounded-2xl border border-slate-200 bg-slate-50/70 p-2.5 space-y-1">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-1.5 text-[9.5px] font-bold">
                      <span className="rounded bg-cyan-100 px-1.5 py-0.5 font-mono text-cyan-800">{inj.id}</span>
                      <span className="rounded border border-slate-200 bg-slate-100 px-1.5 py-0.5 text-slate-700">
                        {inj.position === 'in_chat' ? `@D${inj.depth}` : inj.position} · {inj.role}
                      </span>
                      {inj.ephemeral && <span className="rounded bg-amber-100 px-1.5 py-0.5 text-amber-800">单轮</span>}
                    </div>
                    <button
                      type="button"
                      onClick={() => onDelete(inj.id)}
                      aria-label={`移除注入 ${inj.id}`}
                      className="rounded-lg p-1 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                  <p className="whitespace-pre-wrap break-words text-[10.5px] leading-relaxed text-slate-700">{inj.text}</p>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
  return typeof document !== 'undefined' ? createPortal(content, document.body) : content;
};



// ============================================================
// 11. ST 1.19 角色卡作者说明阅读浮窗（chats.js: formatCreatorNotes）
// ============================================================

export interface TavernCreatorNotesModalProps {
  open: boolean;
  cardName: string;
  creator?: string;
  version?: string;
  notes: string;
  onClose: () => void;
}

export const TavernCreatorNotesModal: React.FC<TavernCreatorNotesModalProps> = ({
  open,
  cardName,
  creator,
  version,
  notes,
  onClose,
}) => {
  const [copied, setCopied] = useState(false);
  if (!open) return null;
  const content = (
    <div
      className="fixed inset-0 z-[95] flex items-center justify-center bg-black/55 p-3 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        className="flex max-h-[85vh] w-full max-w-lg flex-col overflow-hidden rounded-3xl border border-amber-100 bg-white shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between gap-2 border-b border-amber-100 bg-amber-50/70 px-4 py-3">
          <div className="min-w-0">
            <div className="flex items-center gap-1.5 text-xs font-black text-slate-800">
              <StickyNote className="h-4 w-4 shrink-0 text-amber-600" />
              <span className="truncate">{cardName} · 作者说明</span>
            </div>
            {(creator || version) && (
              <div className="mt-0.5 text-[9.5px] text-slate-500">
                {creator ? `作者：${creator}` : ''}{creator && version ? ' · ' : ''}{version ? `版本：${version}` : ''}
              </div>
            )}
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => {
                void navigator.clipboard?.writeText(notes).then(() => {
                  setCopied(true);
                  window.setTimeout(() => setCopied(false), 1600);
                });
              }}
              className="inline-flex items-center gap-1 rounded-xl border border-amber-200 bg-white px-2.5 py-1 text-[10px] font-bold text-amber-700 hover:bg-amber-50"
            >
              {copied ? <Check className="h-3 w-3" /> : <Copy className="h-3 w-3" />}
              {copied ? '已复制' : '复制'}
            </button>
            <button type="button" onClick={onClose} aria-label="关闭作者说明" className="rounded-xl p-1.5 text-slate-400 hover:bg-white hover:text-slate-700">
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>
        <div className="overflow-y-auto p-4 text-xs leading-relaxed text-slate-700" data-allow-scroll="true">
          <TavernMessageContent content={sanitizeCreatorNotesText(notes)} isUser={false} />
        </div>
      </div>
    </div>
  );
  return typeof document !== 'undefined' ? createPortal(content, document.body) : content;
};
