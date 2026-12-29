import React, { useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Check, Users, Volume2, VolumeX, X } from 'lucide-react';
import { TavernAvatar } from './TavernAvatar';
import { loadTavernConnectionProfiles } from '../../core/tavern/tavernConnectionProfiles';
import {
  exportGroupSceneTemplateJson,
  getEffectiveTalkativeness,
  parseGroupSceneTemplateJson,
  saveTavernGroupChatSettings,
  type TavernGroupChatSettings,
} from '../../core/tavern/tavernGroupChat';
import { exportTextFileWithResult } from '../../core/ui/exportFile';
import type { TavernCharacterCard } from '../../core/tavern/tavernTypes';

export type GroupReplyStrategyMode = 'sequential' | 'mention_or_natural' | 'random_one' | 'manual';

export interface TavernGroupChatModalProps {
  open: boolean;
  onClose: () => void;
  activeCard: TavernCharacterCard;
  availableCards: TavernCharacterCard[];
  groupParticipants: TavernCharacterCard[];
  groupParticipantIds: string[];
  mutedGroupIds: string[];
  groupReplyStrategy: GroupReplyStrategyMode;
  cardProfileBindings: Record<string, string>;
  groupChatSettings: TavernGroupChatSettings;
  setGroupChatSettings: React.Dispatch<React.SetStateAction<TavernGroupChatSettings>>;
  updateGroupParticipants: (nextIds: string[]) => void;
  persistGroupOptions: (
    strategy: GroupReplyStrategyMode,
    mutedIds: string[],
    profileBindings?: Record<string, string>,
  ) => void;
  onNotice: (message: string) => void;
}

export const TavernGroupChatModal: React.FC<TavernGroupChatModalProps> = ({
  open,
  onClose,
  activeCard,
  availableCards,
  groupParticipants,
  groupParticipantIds,
  mutedGroupIds,
  groupReplyStrategy,
  cardProfileBindings,
  groupChatSettings,
  setGroupChatSettings,
  updateGroupParticipants,
  persistGroupOptions,
  onNotice,
}) => {
  const [groupTagFilter, setGroupTagFilter] = useState('');
  const groupTemplateImportRef = useRef<HTMLInputElement | null>(null);

  if (!open || typeof document === 'undefined') return null;

  const connectionProfiles = loadTavernConnectionProfiles();
  const allGroupTags = [...new Set(
    availableCards.flatMap((c) => [
      ...(Array.isArray(c.tags) ? c.tags : []),
      ...(c.tag ? [c.tag] : []),
    ]).map((t) => String(t || '').trim()).filter(Boolean),
  )].slice(0, 24);
  const visibleCards = groupTagFilter
    ? availableCards.filter((card) => {
        if (groupParticipantIds.includes(card.id)) return true;
        const cardTags = [
          ...(Array.isArray(card.tags) ? card.tags : []),
          ...(card.tag ? [card.tag] : []),
        ];
        return cardTags.includes(groupTagFilter);
      })
    : availableCards;

  return createPortal(
    <div className="fixed inset-0 z-[95] flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm" onClick={onClose}>
      <div className="flex max-h-[85vh] supports-[height:100dvh]:max-h-[85dvh] w-full max-w-sm flex-col overflow-hidden rounded-3xl border border-pink-200 bg-white p-4 shadow-2xl" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0 flex-1">
            <h3 className="flex items-center gap-1.5 text-sm font-black text-slate-800"><Users className="h-4 w-4 shrink-0 text-pink-500" />群像场景 / 多人酒馆</h3>
            <p className="mt-1 text-[10px] leading-relaxed text-slate-500">选择 2 到 8 位角色后，每次发送都会按成员策略生成发言；支持单聊无损升级群聊与自动接龙演戏。多人模式固定为纯文本，不会触发硬件世界书。</p>
          </div>
          <button onClick={onClose} aria-label="关闭多人酒馆设置" className="shrink-0 rounded-xl border border-pink-100 bg-pink-50/60 p-2 text-slate-500 hover:bg-pink-100 hover:text-slate-800"><X className="h-4 w-4" /></button>
        </div>

        <div className="mt-3 space-y-1.5">
          <span className="text-[10px] font-bold text-slate-700">发言策略</span>
          <div className="grid grid-cols-2 gap-1.5">
            {([
              ['sequential', '全员轮流'],
              ['mention_or_natural', '@点名优先'],
              ['random_one', '随机一位'],
              ['manual', '手动点将'],
            ] as const).map(([mode, label]) => (
              <button
                key={mode}
                type="button"
                onClick={() => persistGroupOptions(mode, mutedGroupIds)}
                className={`rounded-xl border px-2 py-1.5 text-[10px] font-bold transition ${
                  groupReplyStrategy === mode
                    ? 'border-pink-500 bg-pink-500 text-white shadow-xs'
                    : 'border-pink-100 bg-white text-slate-700 hover:border-pink-300 hover:bg-pink-50/50'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        <div data-allow-scroll="true" className="mt-3 min-h-0 flex-1 space-y-2 overflow-y-auto pr-1">
          {allGroupTags.length > 0 && (
            <div className="flex flex-wrap items-center gap-1 pb-1">
              <span className="text-[9px] font-bold text-slate-500">标签筛选:</span>
              <button
                type="button"
                onClick={() => setGroupTagFilter('')}
                className={`rounded-full px-2 py-0.5 text-[9px] font-bold transition ${
                  !groupTagFilter ? 'bg-pink-500 text-white' : 'border border-pink-100 bg-white text-slate-600 hover:bg-pink-50'
                }`}
              >
                全部 ({availableCards.length})
              </button>
              {allGroupTags.map((tag) => (
                <button
                  key={tag}
                  type="button"
                  onClick={() => setGroupTagFilter(groupTagFilter === tag ? '' : tag)}
                  className={`rounded-full px-2 py-0.5 text-[9px] font-bold transition ${
                    groupTagFilter === tag ? 'bg-pink-500 text-white' : 'border border-pink-100 bg-white text-slate-600 hover:bg-pink-50'
                  }`}
                >
                  #{tag}
                </button>
              ))}
            </div>
          )}
          {groupParticipantIds.length > 1 && (
            <div className="flex flex-wrap items-center justify-between gap-1.5 rounded-xl border border-pink-100 bg-pink-50/40 px-2.5 py-1.5 text-[9.5px]">
              <span className="font-bold text-slate-600">
                成员静音管理（已静音 {mutedGroupIds.filter((id) => groupParticipantIds.includes(id)).length}/{groupParticipantIds.length}）
              </span>
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => {
                    const nextMuted = groupParticipantIds.filter((id) => id !== activeCard.id);
                    persistGroupOptions(groupReplyStrategy, nextMuted);
                    onNotice(`🔇 已静音除主角色外的 ${nextMuted.length} 位群成员`);
                  }}
                  className="rounded-lg border border-rose-200 bg-white px-2 py-0.5 font-bold text-rose-600 hover:bg-rose-50"
                >
                  🔇 静音其余
                </button>
                <button
                  type="button"
                  onClick={() => {
                    persistGroupOptions(groupReplyStrategy, []);
                    onNotice('🔊 已恢复全部群成员发言');
                  }}
                  disabled={mutedGroupIds.length === 0}
                  className="rounded-lg border border-emerald-200 bg-white px-2 py-0.5 font-bold text-emerald-700 hover:bg-emerald-50 disabled:opacity-40"
                >
                  🔊 全部恢复
                </button>
              </div>
            </div>
          )}
          {(() => {
            const activeUnmutedTalkSum = groupParticipants
              .filter((c) => !mutedGroupIds.includes(c.id))
              .reduce((sum, c) => sum + getEffectiveTalkativeness(c, groupChatSettings), 0);
            return visibleCards.map((card) => {
            const selected = groupParticipantIds.includes(card.id);
            const muted = mutedGroupIds.includes(card.id);
            const isHost = card.id === activeCard.id;
            const atLimit = !selected && groupParticipantIds.length >= 8;
            const boundProfileId = cardProfileBindings[card.id] || '';
            const hasBoundProfile = boundProfileId && connectionProfiles.some((p) => p.id === boundProfileId);
            const talkVal = getEffectiveTalkativeness(card, groupChatSettings);
            const weightPct = !muted && activeUnmutedTalkSum > 0 ? Math.round((talkVal / activeUnmutedTalkSum) * 100) : 0;
            return (
              <div key={card.id} className={`rounded-2xl border p-2 transition-colors ${selected ? 'border-pink-300 bg-pink-50/90 shadow-xs' : 'border-slate-200 bg-white hover:border-pink-200'}`}>
                <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => updateGroupParticipants(selected ? groupParticipantIds.filter((id) => id !== card.id) : [...groupParticipantIds, card.id])}
                  disabled={isHost || atLimit}
                  className="flex min-w-0 flex-1 items-center gap-2 text-left disabled:cursor-not-allowed disabled:opacity-75"
                >
                  <div className="flex h-8 w-8 shrink-0 items-center justify-center overflow-hidden rounded-xl border border-pink-100 bg-pink-50/50 text-lg"><TavernAvatar avatar={card.avatar} name={card.name} /></div>
                  <div className="min-w-0 flex-1"><p className="truncate text-[11px] font-bold text-slate-800">{card.name}{isHost ? '（主角色）' : ''}</p><p className="truncate text-[9px] text-slate-500">{card.tag}</p></div>
                  {selected && <Check className="h-4 w-4 shrink-0 text-pink-500" />}
                </button>
                {selected && groupParticipantIds.length > 1 && (
                  <div className="flex shrink-0 items-center gap-1.5">
                    {connectionProfiles.length > 0 && (
                      <select
                        value={hasBoundProfile ? boundProfileId : ''}
                        onChange={(e) => {
                          const nextBindings = { ...cardProfileBindings };
                          if (e.target.value) nextBindings[card.id] = e.target.value;
                          else delete nextBindings[card.id];
                          persistGroupOptions(groupReplyStrategy, mutedGroupIds, nextBindings);
                        }}
                        title="为该角色绑定独立模型连接方案"
                        className="max-w-[90px] rounded-lg border border-pink-200 bg-white px-1.5 py-1 text-[9px] text-slate-700 outline-none"
                      >
                        <option value="">全局通道</option>
                        {connectionProfiles.map((p) => (
                          <option key={p.id} value={p.id}>{p.name}</option>
                        ))}
                      </select>
                    )}
                    <button
                      type="button"
                      onClick={() => persistGroupOptions(groupReplyStrategy, muted ? mutedGroupIds.filter((id) => id !== card.id) : [...mutedGroupIds, card.id])}
                      title={muted ? '取消静音' : '静音此成员'}
                      aria-label={`${muted ? '取消静音' : '静音'} ${card.name}`}
                      className={`rounded-lg border p-1.5 ${muted ? 'border-rose-200 bg-rose-50 text-rose-600' : 'border-slate-200 bg-white text-slate-500 hover:text-pink-600'}`}
                    >
                      {muted ? <VolumeX className="h-3.5 w-3.5" /> : <Volume2 className="h-3.5 w-3.5" />}
                    </button>
                  </div>
                )}
                </div>
                {selected && groupParticipantIds.length > 1 && (
                  <div className="mt-1.5 space-y-1 border-t border-pink-200/60 pt-1.5 text-[9px]">
                    <div className="flex flex-wrap items-center justify-between gap-1">
                      <span className="font-bold text-slate-600">
                        话痨度 {Math.round(talkVal * 100)}%{!muted ? ` · 权重 ${weightPct}%` : ' · 已静音'}
                      </span>
                      <div className="flex items-center gap-1">
                        {([
                          [0, '🔇0%'],
                          [0.25, '💬25%'],
                          [0.5, '⚖️50%'],
                          [0.85, '🔥85%'],
                        ] as const).map(([val, label]) => (
                          <button
                            key={val}
                            type="button"
                            onClick={() => {
                              const next = saveTavernGroupChatSettings(activeCard.id, {
                                ...groupChatSettings,
                                talkativenessByCard: {
                                  ...groupChatSettings.talkativenessByCard,
                                  [card.id]: val,
                                },
                              });
                              setGroupChatSettings(next);
                            }}
                            className={`rounded px-1.5 py-0.5 text-[8.5px] font-bold transition ${
                              Math.abs(talkVal - val) < 0.03
                                ? 'bg-pink-500 text-white'
                                : 'border border-pink-200 bg-white text-slate-600 hover:bg-pink-100'
                            }`}
                          >
                            {label}
                          </button>
                        ))}
                      </div>
                    </div>
                    <div className="h-1.5 w-full overflow-hidden rounded-full bg-pink-100/80">
                      <div
                        className={`h-full rounded-full transition-all ${muted ? 'bg-slate-300' : 'bg-gradient-to-r from-pink-400 to-rose-500'}`}
                        style={{ width: `${muted ? 0 : Math.max(4, weightPct)}%` }}
                      />
                    </div>
                  </div>
                )}
              </div>
            );
            });
          })()}

          <div className="rounded-xl border border-indigo-100 bg-indigo-50/50 px-3 py-2 space-y-1.5 text-[9.5px]">
            <div className="flex items-center justify-between gap-2">
              <span className="font-bold text-indigo-800">⏱️ 自动接龙间隔 (Auto-Mode Delay)</span>
              <span className="font-mono font-black text-indigo-700">{groupChatSettings.autoModeDelaySec ?? 6}s</span>
            </div>
            <input
              type="range"
              min={3}
              max={60}
              step={1}
              value={groupChatSettings.autoModeDelaySec ?? 6}
              onChange={(e) => {
                const delay = Math.min(60, Math.max(3, Number(e.target.value) || 6));
                const saved = saveTavernGroupChatSettings(activeCard.id, { ...groupChatSettings, autoModeDelaySec: delay });
                setGroupChatSettings(saved);
              }}
              className="w-full accent-indigo-600"
            />
            <label className="flex items-center gap-1.5 font-semibold text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                checked={groupChatSettings.allowSelfResponses === true}
                onChange={(e) => {
                  const saved = saveTavernGroupChatSettings(activeCard.id, { ...groupChatSettings, allowSelfResponses: e.target.checked });
                  setGroupChatSettings(saved);
                }}
                className="h-3 w-3 rounded accent-indigo-600"
              />
              允许同一成员连续回应自己 (allow_self_responses)
            </label>
            <label className="flex items-center gap-1.5 font-semibold text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                checked={groupChatSettings.favOnly === true}
                onChange={(e) => {
                  const saved = saveTavernGroupChatSettings(activeCard.id, { ...groupChatSettings, favOnly: e.target.checked || undefined });
                  setGroupChatSettings(saved);
                }}
                className="h-3 w-3 rounded accent-indigo-600"
              />
              仅置顶/星标角色参与自动接话 (ST fav_only)
            </label>
            <div className="space-y-1 border-t border-indigo-200/60 pt-1.5">
              <div className="flex items-center justify-between gap-2">
                <span className="font-bold text-indigo-800">🏛️ 群聊公共场景（Group Scenario）</span>
                <label className="flex items-center gap-1 text-[9px] font-bold text-indigo-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={groupChatSettings.scenarioOverride === true}
                    onChange={(e) => {
                      const saved = saveTavernGroupChatSettings(activeCard.id, {
                        ...groupChatSettings,
                        scenarioOverride: e.target.checked || undefined,
                      });
                      setGroupChatSettings(saved);
                    }}
                    className="h-3 w-3 rounded accent-indigo-600"
                  />
                  覆写成员独立场景 (scenario_override)
                </label>
              </div>
              <textarea
                rows={2}
                value={groupChatSettings.groupScenario || ''}
                onChange={(e) => {
                  const saved = saveTavernGroupChatSettings(activeCard.id, {
                    ...groupChatSettings,
                    groupScenario: e.target.value ? e.target.value.slice(0, 2_000) : undefined,
                  });
                  setGroupChatSettings(saved);
                }}
                placeholder="如：暴风雪夜，众人受困于古堡壁炉厅……勾选「覆写成员独立场景」可取代每张单人卡自带场景，防止设定打架"
                className="w-full rounded-lg border border-indigo-200 bg-white px-2 py-1 text-[9.5px] text-slate-800 outline-none focus:border-indigo-400"
              />
            </div>
          </div>
        </div>

        <div className="mt-3 shrink-0 space-y-2">
          <div className="flex items-center justify-between gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-[9.5px] font-bold text-amber-800">
            <span className="min-w-0 truncate">{groupParticipantIds.length > 1 ? `${groupParticipantIds.length} 位成员将在下一轮按策略发言` : '当前为单人对谈'}</span>
            {groupParticipantIds.length > 1 ? (
              <button onClick={() => updateGroupParticipants([activeCard.id])} className="shrink-0 whitespace-nowrap rounded-lg border border-amber-200 bg-white px-2.5 py-1 font-bold text-amber-700 hover:bg-amber-100">恢复单人</button>
            ) : availableCards.some((c) => c.id !== activeCard.id) ? (
              <button
                type="button"
                onClick={() => {
                  const companion = availableCards.find((c) => c.id !== activeCard.id);
                  if (!companion) return;
                  updateGroupParticipants([activeCard.id, companion.id]);
                  onNotice(`✨ 已将单聊无损升级为多人酒馆（${activeCard.name} + ${companion.name}），原有聊天记录已完整保留`);
                }}
                className="shrink-0 whitespace-nowrap rounded-lg border border-pink-300 bg-pink-500 px-2.5 py-1 font-bold text-white hover:bg-pink-600"
              >
                ✨ 一键升级群聊
              </button>
            ) : null}
          </div>
          <div className="flex items-center gap-1.5 text-[9.5px]">
            <input
              ref={groupTemplateImportRef}
              type="file"
              accept="application/json,.json"
              className="hidden"
              onChange={async (e) => {
                const file = e.target.files?.[0];
                e.target.value = '';
                if (!file) return;
                if (file.size > 1_048_576) {
                  onNotice('群聊模板文件超过 1 MB 上限，无法导入');
                  return;
                }
                try {
                  const text = await file.text();
                  const parsed = parseGroupSceneTemplateJson(text, availableCards, activeCard.id);
                  if (!parsed) {
                    onNotice('群聊模板 JSON 格式无效');
                    return;
                  }
                  updateGroupParticipants(parsed.participantIds);
                  const saved = saveTavernGroupChatSettings(activeCard.id, parsed.settings);
                  setGroupChatSettings(saved);
                  onNotice(
                    parsed.missingNames.length > 0
                      ? `已导入群聊模板（匹配 ${parsed.matchedNames.length} 人，未找到：${parsed.missingNames.join('、')}）`
                      : `已导入群聊模板（${parsed.participantIds.length} 位成员 + 发言策略）`,
                  );
                } catch {
                  onNotice('群聊模板文件读取失败');
                }
              }}
            />
            <button
              type="button"
              onClick={async () => {
                try {
                  const json = exportGroupSceneTemplateJson(activeCard, groupParticipants, groupChatSettings);
                  const safeName = activeCard.name.replace(/[\\/:*?"<>|\s]+/g, '_').slice(0, 32) || 'group';
                  const res = await exportTextFileWithResult(`group-scene-${safeName}.json`, json, { dialogTitle: '导出群聊场景模板' });
                  if (res === 'cancelled') onNotice('已取消导出群聊场景模板');
                  else onNotice(`已导出「${activeCard.name}」群聊场景模板 JSON`);
                } catch (err) {
                  onNotice(err instanceof Error ? `导出失败：${err.message}` : '导出群聊模板失败');
                }
              }}
              className="flex-1 rounded-xl border border-indigo-200 bg-indigo-50/70 py-1.5 font-bold text-indigo-700 hover:bg-indigo-100"
            >
              📤 导出群聊模板
            </button>
            <button
              type="button"
              onClick={() => groupTemplateImportRef.current?.click()}
              className="flex-1 rounded-xl border border-pink-200 bg-pink-50/70 py-1.5 font-bold text-pink-700 hover:bg-pink-100"
            >
              📥 导入群聊模板
            </button>
          </div>
        </div>
      </div>
    </div>,
    document.body,
  );
};
