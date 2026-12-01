import { useOverlayBack } from './useOverlayBack';
import { isTavernVideoWallpaperMime, MAX_TAVERN_VIDEO_WALLPAPER_BYTES, normalizeSceneWallpaper } from '../../core/tavern/tavernData';
import React, { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  Activity,
  BarChart3,
  Brain,
  Calculator,
  Check,
  ChevronLeft,
  ChevronRight,
  Clock,
  Copy,
  Download,
  HardDrive,
  History,
  Image as ImageIcon,
  LayoutGrid,
  MessageSquarePlus,
  Palette,
  Pause,
  Play,
  Plus,
  RotateCcw,
  Sparkles,
  Star,
  StickyNote,
  Target,
  Trash2,
  UserCheck,
  Users,
  X,
} from 'lucide-react';
import type { TavernCharacterCard, TavernMessageTokenLogprob, TavernSwipeMeta } from '../../core/tavern/tavernTypes';
import type { TavernGenerationConfig } from '../../core/tavern/tavernGeneration';
import type { TavernJailbreakConfig } from '../../core/tavern/tavernJailbreak';
import { TAVERN_SLASH_COMMAND_CATALOG, type TavernPromptInjection, type TavernSlashCommandCatalogItem } from '../../core/tavern/tavernSlashCommands';
import type { TavernNotepadState } from '../../core/tavern/tavernNotepad';
import type { TavernAutoBackupSnapshot, TavernChatStatsSummary, TavernGlobalStatsSummary } from '../../core/tavern/tavernChatBackups';
import { isVideoBackgroundUrl, type TavernSceneBackground } from '../../core/tavern/tavernBackgrounds';
import {
  TAVERN_MACRO_CATALOG,
  TAVERN_MACRO_CATEGORY_LABELS,
  expandTavernMacros,
  type TavernMacroCategory,
  previewTavernMacros,
  type TavernMacroContext,
} from '../../core/tavern/tavernMacros';
import { formatRelativeChatTime, type TavernRecentChatItem } from '../../core/tavern/tavernRecentChats';
import { TavernAvatar } from './TavernAvatar';
import {
  addTavernObjective,
  MAX_TAVERN_OBJECTIVES,
  type TavernObjectiveStatus,
  type TavernObjectivesState,
} from '../../core/tavern/tavernObjectives';
import {
  getEffectiveTalkativeness,
  type TavernGroupActivationStrategy,
  type TavernGroupChatSettings,
} from '../../core/tavern/tavernGroupChat';
import { immersiveBodyText } from '../../core/tavern/immersiveEnvelope';
import { createStoredWallpaper } from '../../core/tavern/tavernImageStorage';
import {
  extractDominantRgbFromImageUrl,
  generateThemePaletteFromRgb,
  type GeneratedWallpaperThemePalette,
} from '../../core/tavern/tavernThemeGenerator';
import { estimateTavernTokens } from '../../core/tavern/tavernContext';
import {
  segmentTextForTokenPreview,
  TAVERN_TOKEN_SLICE_COLORS,
} from '../../core/tavern/tavernTokenSlices';
import {
  TAVERN_CARD_THEME_PRESETS,
  type TavernCardThemeOverride,
} from '../../core/tavern/tavernCardThemes';
import {
  composeImaginePrompt,
  getCardImagePrompt,
  listAllTavernImageStylePresets,
  loadTavernImageStyleSettings,
  saveCardImagePromptChecked,
  MAX_CARD_IMAGE_PROMPT_LENGTH,
  saveTavernImageStyleSettings,
  TAVERN_IMAGINE_MODES,
  type TavernImageStylePreset,
  type TavernImagineMode,
} from '../../core/tavern/tavernImageModes';
import type { TavernTokenBreakdownReport } from '../../core/tavern/tavernPromptDebug';
import {
  cleanTavernStorageKeys,
  formatBytesReadable,
  scanTavernStorageDataMaid,
} from '../../core/tavern/tavernDataMaid';
import { sanitizeCreatorNotesText } from '../../core/tavern/tavernTextSanitizer';
import type { TavernWorldbook, WorldbookRecommendedEntry } from '../../core/tavern/tavernWorldbooks';
import {
  BUILT_IN_PERSONA_OVERLAY_CHIPS,
  MAX_PERSONA_OVERLAY_LENGTH,
  type TavernPersonaOverlayState,
} from '../../core/tavern/tavernPersonaOverlay';
import type { TavernPlayerPreset } from '../../core/tavern/tavernTypes';
import {
  inspectChatSlopAndRepetition,
  TAVERN_REWRITE_STYLE_PRESETS,
  type TavernRewriteStyle,
} from '../../core/tavern/tavernSlopInspector';
import {
  auditTavernCharacterCard,
  exportTavernCardAsMarkdownSheet,
} from '../../core/tavern/tavernCardLinter';
import {
  formatDiceRollForChat,
  rollTavernDiceTray,
  TAVERN_DICE_SIDES,
  type TavernDiceRollMode,
  type TavernDiceRollRecord,
} from '../../core/tavern/tavernDiceTray';
import {
  buildTavernQuoteCardSvg,
  buildTavernQuoteCardSvgDataUrl,
  extractBestQuoteSnippet,
  type TavernQuoteCardTheme,
} from '../../core/tavern/tavernQuoteCard';
import {
  adjustCharacterStatValue,
  applyCharacterStatsTemplate,
  BUILT_IN_CHARACTER_STATS_TEMPLATES,
  MAX_CHARACTER_STATS_PER_CARD,
  rollbackCharacterStatLog,
  type TavernCharacterStatsState,
  type TavernStatColor,
} from '../../core/tavern/tavernCharacterStats';
import {
  MAX_RELATIONS_PER_SCENE,
  TAVERN_RELATION_ATTITUDE_LABELS,
  type TavernGroupRelationsState,
  type TavernRelationAttitude,
} from '../../core/tavern/tavernGroupRelations';
import {
  deleteCustomPhraseSnippet,
  listAllPhraseSnippets,
  saveCustomPhraseSnippet,
} from '../../core/tavern/tavernPhraseSnippets';
import type { TavernStoryChoice } from '../../core/tavern/tavernStoryChoices';
import {
  addWorldClockScheduledEvent,
  advanceWorldClock,
  computeWorldClockSnapshot,
  jumpWorldClockToNextMorning,
  type TavernWorldClockState,
  type WorldClockCalendarMode,
} from '../../core/tavern/tavernWorldClock';
import { compareTavernSwipes } from '../../core/tavern/tavernSwipeCompare';
import {
  buildDirectorCueFromOracleEntry,
  ORACLE_GENRE_OPTIONS,
  ORACLE_ODDS_OPTIONS,
  rollFateOracle,
  rollSparkTwist,
  VERDICT_LABELS,
  type OracleGenreKey,
  type OracleHistoryEntry,
  type OracleOddsLevel,
  type TavernPlotOracleState,
} from '../../core/tavern/tavernPlotOracle';
import {
  computeTavernWritingAnalytics,
  formatWritingAnalyticsMarkdown,
  type TavernAnalyticsMessageInput,
} from '../../core/tavern/tavernWritingAnalytics';
import {
  adjustInventoryCurrency,
  applyInventoryStarterKit,
  INVENTORY_CATEGORY_LABELS,
  INVENTORY_STARTER_KITS,
  toggleInventoryEquipped,
  upsertInventoryItem,
  type InventoryCategory,
  type TavernInventoryState,
} from '../../core/tavern/tavernInventory';
import {
  addClueBoardItem,
  CLUE_STATUS_META,
  updateClueStatus,
  type ClueStatus,
  type TavernClueBoardState,
} from '../../core/tavern/tavernClueBoard';
import {
  addCustomWordBan,
  auditTextAgainstWordBan,
  BUILT_IN_WORD_BAN_PACKS,
  collectActiveBannedPhrases,
  removeCustomWordBan,
  type TavernWordBanState,
} from '../../core/tavern/tavernWordBan';
import {
  NARRATIVE_LENGTH_OPTIONS,
  NARRATIVE_POV_OPTIONS,
  NARRATIVE_TONE_OPTIONS,
  type TavernNarrativeStyleState,
} from '../../core/tavern/tavernNarrativeStyle';
import {
  advanceToNextArcBeat,
  applyArcTemplate,
  BUILT_IN_ARC_TEMPLATES,
  type TavernArcBeatsState,
} from '../../core/tavern/tavernArcBeats';
import {
  addMapLocationNode,
  applyLocationMapPreset,
  BUILT_IN_LOCATION_MAPS,
  travelToLocationById,
  type TavernLocationMapState,
} from '../../core/tavern/tavernLocationMap';
import {
  seedWardrobeStarters,
  upsertOutfitPreset,
  WARDROBE_CONDITION_CHIPS,
  type TavernWardrobeState,
} from '../../core/tavern/tavernWardrobe';
import {
  applySpeechStyleStarter,
  SPEECH_STYLE_STARTERS,
  type TavernSpeechStyleState,
} from '../../core/tavern/tavernSpeechStyle';
import {
  adjustFactionReputation,
  applyFactionStarterPack,
  deriveFactionStandingTier,
  FACTION_STARTER_PACKS,
  type TavernFactionsState,
} from '../../core/tavern/tavernFactions';
import {
  addStatusEffectItem,
  BUILT_IN_STATUS_EFFECT_CHIPS,
  type StatusEffectCategory,
  type TavernStatusEffectsState,
} from '../../core/tavern/tavernStatusEffects';
import {
  deliverInWorldMessage,
  INWORLD_CHANNEL_META,
  toggleInWorldMessageRead,
  type InWorldMessageChannel,
  type TavernInWorldMessagesState,
} from '../../core/tavern/tavernInWorldMessages';
import {
  addOathEntry,
  OATH_KIND_META,
  OATH_STATUS_META,
  setOathStatus,
  type OathKind,
  type OathStatus,
  type TavernContractsLedgerState,
} from '../../core/tavern/tavernContractsLedger';
import {
  applyPsychArchetype,
  PSYCH_ARCHETYPE_STARTERS,
  type TavernPsychProfileState,
} from '../../core/tavern/tavernPsychProfile';
import {
  addStoryMilestone,
  type TavernMilestonesState,
} from '../../core/tavern/tavernMilestones';
import {
  OUTPUT_BLUEPRINT_PRESETS,
  type OutputBlueprintPresetId,
  type TavernOutputBlueprintState,
} from '../../core/tavern/tavernOutputBlueprint';
import {
  MEMORY_BOOK_CATEGORY_LABELS,
  type MemoryBookProposal,
} from '../../core/tavern/tavernMemoryBooks';
import {
  searchAcrossAllTavernChats,
  type TavernGlobalChatHit,
} from '../../core/tavern/tavernGlobalSearch';
import type { TavernSceneTrackerState } from '../../core/tavern/tavernSceneTracker';
import { TavernMessageContent } from './TavernMessageContent';

export interface TavernSwipePickerModalProps {
  open: boolean;
  onClose: () => void;
  candidates: string[];
  activeIndex: number;
  swipeInfo?: Array<TavernSwipeMeta | undefined>;
  onSelect: (index: number) => void;
  onBranchFromSwipe?: (index: number) => void;
  onDelete?: (index: number) => void;
  onTogglePin?: (index: number) => void;
  onCopyCandidate?: (text: string) => void;
  onPruneUnpinned?: () => void;
}

export const TavernSwipePickerModal: React.FC<TavernSwipePickerModalProps> = ({
  open,
  onClose,
  candidates,
  activeIndex,
  swipeInfo,
  onSelect,
  onBranchFromSwipe,
  onDelete,
  onTogglePin,
  onCopyCandidate,
  onPruneUnpinned,
}) => {
  const [diffMode, setDiffMode] = useState(false);
  if (!open || candidates.length < 2) return null;
  const activeLines = new Set(
    immersiveBodyText(candidates[activeIndex] || '')
      .split(/\n+/)
      .map((l) => l.trim())
      .filter(Boolean),
  );
  const prunableCount = candidates.reduce((count, _text, idx) => (
    idx !== activeIndex && !swipeInfo?.[idx]?.pinned ? count + 1 : count
  ), 0);
  const content = (
    <div
      className="fixed inset-0 z-[95] flex items-center justify-center bg-black/55 p-3 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        className="flex max-h-[85vh] w-full max-w-2xl flex-col overflow-hidden rounded-3xl border border-pink-100 bg-white shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between gap-2 border-b border-pink-100 bg-pink-50/50 px-4 py-3">
          <div className="flex items-center gap-2">
            <LayoutGrid className="h-4 w-4 text-pink-500" />
            <span className="text-xs font-black text-slate-800">候选回复网格对比（共 {candidates.length} 条）</span>
          </div>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setDiffMode((v) => !v)}
              title="高亮标出每条候选与当前选中候选的差异段落"
              className={`rounded-xl border px-2.5 py-1 text-[10px] font-black transition ${
                diffMode
                  ? 'border-indigo-400 bg-indigo-600 text-white'
                  : 'border-indigo-200 bg-indigo-50 text-indigo-700 hover:bg-indigo-100'
              }`}
            >
              ⚖️ {diffMode ? '关闭差异高亮' : '差异对比'}
            </button>
            {onPruneUnpinned && prunableCount > 0 && (
              <button
                type="button"
                onClick={onPruneUnpinned}
                title="仅保留当前使用中及已标星的候选，一键清理其余草稿"
                className="inline-flex items-center gap-1 rounded-xl border border-amber-200 bg-amber-50 px-2.5 py-1 text-[10px] font-black text-amber-700 hover:bg-amber-100"
              >
                <Trash2 className="h-3 w-3" />
                清理未标星 ({prunableCount})
              </button>
            )}
            <button type="button" onClick={onClose} aria-label="关闭" className="rounded-xl p-1.5 text-slate-400 hover:bg-white hover:text-slate-700">
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>
        <div className="grid grid-cols-1 gap-2.5 overflow-y-auto p-3 sm:grid-cols-2">
          {candidates.map((text, idx) => {
            const isActive = idx === activeIndex;
            const meta = swipeInfo?.[idx];
            const cleanBody = immersiveBodyText(text).trim();
            const paragraphs = cleanBody ? cleanBody.split(/\n+/).map((p) => p.trim()).filter(Boolean) : [];
            const uniqueParaCount = !isActive
              ? paragraphs.filter((p) => !activeLines.has(p)).length
              : 0;
            return (
              <div
                key={`swipe_grid_${idx}`}
                className={`flex flex-col justify-between rounded-2xl border p-3 transition ${
                  isActive
                    ? 'border-pink-400 bg-pink-50/50 ring-2 ring-pink-200/70'
                    : 'border-slate-200 bg-white hover:border-pink-200'
                }`}
              >
                <div>
                  <div className="mb-1.5 flex items-center justify-between gap-2">
                    <span className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[9.5px] font-black ${isActive ? 'bg-pink-500 text-white' : 'bg-slate-100 text-slate-600'}`}>
                      {isActive && <Check className="h-2.5 w-2.5" />}
                      候选 #{idx + 1}
                      {diffMode && !isActive && (
                        <span className="ml-0.5 rounded bg-indigo-100 px-1 text-[8px] text-indigo-700">
                          {uniqueParaCount > 0 ? `+${uniqueParaCount}异段` : '同内容'}
                        </span>
                      )}
                    </span>
                    <div className="flex items-center gap-1.5 font-mono text-[8.5px] text-slate-400">
                      <span>{cleanBody.length} 字</span>
                      {meta?.thinking && (
                        <span className="inline-flex items-center gap-0.5 text-purple-500">
                          <Brain className="h-2.5 w-2.5" />{meta.thinking.length}
                        </span>
                      )}
                      {meta?.usage?.completionTokens ? <span>↓{meta.usage.completionTokens}</span> : null}
                    </div>
                  </div>
                  {diffMode && !isActive && paragraphs.length > 0 ? (
                    <div className="max-h-36 space-y-1 overflow-y-auto text-[10.5px] leading-relaxed">
                      {paragraphs.slice(0, 6).map((para, pIdx) => {
                        const isDiff = !activeLines.has(para);
                        return (
                          <p
                            key={pIdx}
                            className={`rounded px-1.5 py-0.5 ${
                              isDiff
                                ? 'bg-indigo-50 text-indigo-900 border-l-2 border-indigo-400'
                                : 'text-slate-400'
                            }`}
                          >
                            {para}
                          </p>
                        );
                      })}
                    </div>
                  ) : (
                    <p className="line-clamp-6 whitespace-pre-wrap text-[11px] leading-relaxed text-slate-700">
                      {cleanBody || '（空内容）'}
                    </p>
                  )}
                </div>
                <div className="mt-2.5 flex items-center justify-between gap-1.5 border-t border-slate-100 pt-2">
                  <button
                    type="button"
                    onClick={() => {
                      onSelect(idx);
                      onClose();
                    }}
                    className={`flex-1 rounded-xl py-1.5 text-[10px] font-black transition ${
                      isActive
                        ? 'bg-pink-100 text-pink-700'
                        : 'bg-gradient-to-r from-pink-500 to-rose-500 text-white hover:opacity-95'
                    }`}
                  >
                    {isActive ? '当前使用中' : '切换到此候选'}
                  </button>
                  {onBranchFromSwipe && (
                    <button
                      type="button"
                      onClick={() => {
                        onBranchFromSwipe(idx);
                        onClose();
                      }}
                      title="以此候选作为起点创建一个独立平行剧情分支"
                      className="rounded-xl border border-indigo-200 bg-indigo-50 px-2 py-1.5 text-[9.5px] font-black text-indigo-700 hover:bg-indigo-100"
                    >
                      🌿 分叉
                    </button>
                  )}
                  {onTogglePin && (
                    <button
                      type="button"
                      onClick={() => onTogglePin(idx)}
                      title={meta?.pinned ? '取消收藏标星' : '标星收藏此候选'}
                      className={`rounded-xl border p-1.5 transition ${
                        meta?.pinned
                          ? 'border-amber-300 bg-amber-50 text-amber-500'
                          : 'border-slate-100 text-slate-400 hover:bg-amber-50 hover:text-amber-500'
                      }`}
                    >
                      <Star className={`h-3.5 w-3.5 ${meta?.pinned ? 'fill-amber-400' : ''}`} />
                    </button>
                  )}
                  {onCopyCandidate && (
                    <button
                      type="button"
                      onClick={() => onCopyCandidate(cleanBody)}
                      title="复制此候选正文"
                      className="rounded-xl border border-slate-100 p-1.5 text-slate-400 hover:bg-slate-50 hover:text-slate-700"
                    >
                      <Copy className="h-3.5 w-3.5" />
                    </button>
                  )}
                  {onDelete && candidates.length > 1 && (
                    <button
                      type="button"
                      onClick={() => onDelete(idx)}
                      title="删除此候选"
                      className="rounded-xl border border-rose-100 p-1.5 text-rose-400 hover:bg-rose-50 hover:text-rose-600"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
  return typeof document !== 'undefined' ? createPortal(content, document.body) : content;
};


export interface TavernStatsAndBackupModalProps {
  open: boolean;
  initialTab?: 'stats' | 'global' | 'backups';
  onClose: () => void;
  stats: TavernChatStatsSummary;
  globalStats?: TavernGlobalStatsSummary;
  globalStatsFailed?: boolean;
  backups: TavernAutoBackupSnapshot[];
  onRestoreBackup: (backup: TavernAutoBackupSnapshot) => void;
  onDeleteBackup: (backupId: string) => void;
}

export const TavernStatsAndBackupModal: React.FC<TavernStatsAndBackupModalProps> = ({
  open,
  initialTab = 'stats',
  onClose,
  stats,
  globalStats,
  globalStatsFailed,
  backups,
  onRestoreBackup,
  onDeleteBackup,
}) => {
  const [tab, setTab] = useState<'stats' | 'global' | 'backups'>(initialTab);
  useEffect(() => { if (open) setTab(initialTab); }, [open, initialTab]);
  if (!open) return null;

  const formatNum = (n: number) => (n >= 10_000 ? `${(n / 10_000).toFixed(2)}万` : n.toLocaleString());
  const content = (
    <div
      className="fixed inset-0 z-[95] flex items-center justify-center bg-black/55 p-3 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        className="flex max-h-[85vh] supports-[height:100dvh]:max-h-[85dvh] w-full max-w-lg flex-col overflow-hidden rounded-3xl border border-pink-100 bg-white shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between gap-2 border-b border-pink-100 bg-pink-50/50 px-3 py-3">
          <div className="flex min-w-0 flex-1 gap-1 overflow-x-auto no-scrollbar">
            <button
              type="button"
              onClick={() => setTab('stats')}
              className={`inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-xl px-2.5 py-1.5 text-[11px] font-black transition ${tab === 'stats' ? 'bg-pink-500 text-white shadow-xs' : 'text-slate-600 hover:bg-white'}`}
            >
              <BarChart3 className="h-3.5 w-3.5 shrink-0" />本场统计
            </button>
            <button
              type="button"
              onClick={() => setTab('global')}
              className={`inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-xl px-2.5 py-1.5 text-[11px] font-black transition ${tab === 'global' ? 'bg-indigo-500 text-white shadow-xs' : 'text-slate-600 hover:bg-white'}`}
            >
              <Users className="h-3.5 w-3.5 shrink-0" />全局酒馆
            </button>
            <button
              type="button"
              onClick={() => setTab('backups')}
              className={`inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-xl px-2.5 py-1.5 text-[11px] font-black transition ${tab === 'backups' ? 'bg-pink-500 text-white shadow-xs' : 'text-slate-600 hover:bg-white'}`}
            >
              <History className="h-3.5 w-3.5 shrink-0" />误删恢复
              {backups.length > 0 && (
                <span className={`rounded-full px-1.5 py-0.2 text-[9px] ${tab === 'backups' ? 'bg-white/25 text-white' : 'bg-pink-100 text-pink-600'}`}>
                  {backups.length}
                </span>
              )}
            </button>
          </div>
          <button type="button" onClick={onClose} aria-label="关闭" className="shrink-0 rounded-xl p-1.5 text-slate-400 hover:bg-white hover:text-slate-700">
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain p-4 space-y-3" data-allow-scroll="true">
          {tab === 'global' ? (globalStats ? (
            <>
              <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3">
                <div className="rounded-2xl border border-indigo-100 bg-indigo-50/40 p-3">
                  <div className="text-[9.5px] font-bold text-slate-500">角色卡 / 已互动</div>
                  <div className="mt-0.5 text-lg font-black text-indigo-800">{globalStats.activeChattedCards} / {globalStats.totalCards}</div>
                  <div className="text-[9px] text-slate-400">全酒馆活跃角色</div>
                </div>
                <div className="rounded-2xl border border-pink-100 bg-pink-50/40 p-3">
                  <div className="text-[9.5px] font-bold text-slate-500">累计消息总量</div>
                  <div className="mt-0.5 text-lg font-black text-slate-800">{formatNum(globalStats.totalMessages)}</div>
                  <div className="text-[9px] text-slate-400">玩家 {formatNum(globalStats.userMessages)} · AI {formatNum(globalStats.assistantMessages)}</div>
                </div>
                <div className="rounded-2xl border border-sky-100 bg-sky-50/40 p-3">
                  <div className="text-[9.5px] font-bold text-slate-500">全库总字数</div>
                  <div className="mt-0.5 text-lg font-black text-slate-800">{formatNum(globalStats.totalChars)}</div>
                  <div className="text-[9px] text-slate-400">约 {formatNum(globalStats.estimatedTotalTokens)} tok</div>
                </div>
              </div>
              {globalStats.topCharacters.length > 0 && (
                <div className="rounded-2xl border border-slate-100 bg-slate-50/60 p-3 space-y-2">
                  <div className="text-[10.5px] font-black text-slate-700">最常互动角色排行（Top {globalStats.topCharacters.length}）</div>
                  {globalStats.topCharacters.map((item, idx) => {
                    const topMax = globalStats.topCharacters[0]?.messageCount || 1;
                    const pct = Math.max(6, Math.round((item.messageCount / topMax) * 100));
                    return (
                      <div key={item.id} className="space-y-1">
                        <div className="flex items-center justify-between text-[10px] font-bold text-slate-700">
                          <span className="truncate">{idx + 1}. {item.name}</span>
                          <span className="shrink-0 font-mono text-slate-500">{item.messageCount} 条 · {formatNum(item.totalChars)} 字</span>
                        </div>
                        <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-200">
                          <div className="h-full rounded-full bg-gradient-to-r from-indigo-400 to-pink-500" style={{ width: `${pct}%` }} />
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </>
          ) : <div role="status" className="p-3 text-sm text-slate-500">{globalStatsFailed ? '全局统计读取失败，请关闭后重试' : '正在读取全局会话记录…'}</div>) : tab === 'stats' ? (
            <>
              <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3">
                <div className="rounded-2xl border border-pink-100 bg-pink-50/40 p-3">
                  <div className="text-[9.5px] font-bold text-slate-500">总消息数</div>
                  <div className="mt-0.5 text-lg font-black text-slate-800">{stats.totalMessages}</div>
                  <div className="text-[9px] text-slate-400">玩家 {stats.userMessages} · AI {stats.assistantMessages}</div>
                </div>
                <div className="rounded-2xl border border-sky-100 bg-sky-50/40 p-3">
                  <div className="text-[9.5px] font-bold text-slate-500">总字数 / 估算 Token</div>
                  <div className="mt-0.5 text-lg font-black text-slate-800">{formatNum(stats.totalChars)}</div>
                  <div className="text-[9px] text-slate-400">约 {formatNum(stats.estimatedTotalTokens)} tok</div>
                </div>
                <div className="rounded-2xl border border-emerald-100 bg-emerald-50/40 p-3">
                  <div className="text-[9.5px] font-bold text-slate-500">累计缓存命中</div>
                  <div className="mt-0.5 text-lg font-black text-emerald-700">{formatNum(stats.totalCachedTokens)}</div>
                  <div className="text-[9px] text-emerald-600/80">
                    {stats.avgLatencyMs > 0 ? `均耗时 ${(stats.avgLatencyMs / 1000).toFixed(1)}s` : '暂未计入耗时'}
                    {stats.avgTokensPerSec > 0 ? ` · ${stats.avgTokensPerSec} t/s` : ''}
                  </div>
                </div>
              </div>
              {stats.speakerBreakdown.length > 0 && (
                <div className="rounded-2xl border border-slate-100 bg-slate-50/60 p-3 space-y-2">
                  <div className="text-[10.5px] font-black text-slate-700">角色发言分布</div>
                  {stats.speakerBreakdown.map((sp) => {
                    const pct = stats.totalMessages > 0 ? Math.round((sp.count / stats.totalMessages) * 100) : 0;
                    return (
                      <div key={sp.id} className="space-y-1">
                        <div className="flex items-center justify-between text-[10px] font-bold text-slate-700">
                          <span>{sp.name}</span>
                          <span className="font-mono text-slate-500">{sp.count} 条 ({pct}%) · {formatNum(sp.chars)} 字</span>
                        </div>
                        <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-200">
                          <div className="h-full rounded-full bg-gradient-to-r from-pink-400 to-rose-500" style={{ width: `${Math.max(4, pct)}%` }} />
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
              {stats.topKeywords && stats.topKeywords.length > 0 && (
                <div className="rounded-2xl border border-pink-100 bg-pink-50/40 p-3 space-y-2">
                  <div className="flex items-center justify-between text-[10.5px] font-black text-pink-800">
                    <span>🔥 剧情高频热词（Top {stats.topKeywords.length}）</span>
                    <span className="text-[9px] font-normal text-slate-400">自动过滤虚词</span>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {stats.topKeywords.map((kw, idx) => (
                      <span
                        key={kw.word}
                        className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 font-bold ${
                          idx < 3
                            ? 'border-pink-300 bg-pink-100/80 text-[10.5px] text-pink-800'
                            : 'border-slate-200 bg-white text-[9.5px] text-slate-600'
                        }`}
                      >
                        <span>{kw.word}</span>
                        <span className="font-mono text-[8.5px] opacity-70">×{kw.count}</span>
                      </span>
                    ))}
                  </div>
                </div>
              )}
              {stats.hiddenMessages > 0 && (
                <div className="rounded-xl bg-amber-50 px-3 py-2 text-[10px] font-bold text-amber-700">
                  当前共有 {stats.hiddenMessages} 条消息处于「对 AI 隐藏」状态（不计入上下文预算）。
                </div>
              )}
            </>
          ) : backups.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-pink-200 p-6 text-center text-xs text-slate-400">
              暂无自动防误删快照。在执行清空对话、裁剪楼层、批量删除或覆盖导入前，系统会自动保留最近 5 份快照。
            </div>
          ) : (
            <div className="space-y-2">
              {backups.map((bak) => (
                <div key={bak.id} className="rounded-2xl border border-pink-100 bg-pink-50/30 p-3">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-black text-slate-800">{bak.reason}</span>
                    <span className="inline-flex items-center gap-1 font-mono text-[9px] text-slate-400">
                      <Clock className="h-3 w-3" />
                      {new Date(bak.createdAt).toLocaleString()}
                    </span>
                  </div>
                  <div className="mt-1 text-[10px] text-slate-500">
                    共 {bak.messageCount} 条消息 · 末尾预览：{bak.preview || '（空）'}
                  </div>
                  <div className="mt-2 flex items-center justify-end gap-1.5">
                    <button
                      type="button"
                      onClick={() => onDeleteBackup(bak.id)}
                      className="rounded-xl border border-rose-100 px-2.5 py-1 text-[10px] font-bold text-rose-500 hover:bg-rose-50"
                    >
                      删除
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        onRestoreBackup(bak);
                        onClose();
                      }}
                      className="inline-flex items-center gap-1 rounded-xl bg-gradient-to-r from-pink-500 to-rose-500 px-3 py-1 text-[10px] font-black text-white shadow-xs"
                    >
                      <RotateCcw className="h-3 w-3" />恢复此快照
                    </button>
                  </div>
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
            <div className="text-[10.5px] font-black text-slate-700">群聊公共场景与背景（Group Scenario）</div>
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
  const report = useMemo(() => (open ? scanTavernStorageDataMaid(validCardIds) : null), [open, validCardIds, refreshTick]);
  const [selectedKeys, setSelectedKeys] = useState<Set<string>>(() => new Set());
  const [resultNotice, setResultNotice] = useState('');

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

  const handleClean = () => {
    const keys = [...selectedKeys];
    if (keys.length === 0) return;
    const selectedLarge = new Set(report.items.filter((item) => item.category === 'large_session' && selectedKeys.has(item.storageKey)).map((item) => item.storageKey));
    const res = cleanTavernStorageKeys(keys, getValidCardIds(), selectedLarge);
    setSelectedKeys(new Set());
    setResultNotice(`已安全清理 ${res.removedCount} 项，释放 ${formatBytesReadable(res.freedBytes)}`);
    setRefreshTick((t) => t + 1);
    onCleaned?.(res.removedCount, res.freedBytes);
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
            <div className="flex items-center justify-between text-[11px] font-bold text-slate-700">
              <span>本地 LocalStorage 已用：{formatBytesReadable(report.totalLocalStorageBytes)}</span>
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
                disabled={selectedKeys.size === 0}
                onClick={handleClean}
                className="flex items-center gap-1 rounded-lg bg-rose-500 px-2.5 py-1 text-[10px] font-bold text-white disabled:opacity-40"
              >
                <Trash2 className="h-3 w-3" />
                清理已选 ({selectedKeys.size})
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
                        <span className="truncate text-[11px] font-black text-slate-800">{item.label}</span>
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


// ============================================================
// 6. ST 1.19 Logprobs 逐词采样概率查看器
// ============================================================

export interface TavernLogprobsModalProps {
  open: boolean;
  logprobs: TavernMessageTokenLogprob[];
  onClose: () => void;
}

export const TavernLogprobsModal: React.FC<TavernLogprobsModalProps> = ({
  open,
  logprobs,
  onClose,
}) => {
  const [selectedIndex, setSelectedIndex] = useState<number>(0);

  useEffect(() => {
    if (open) setSelectedIndex(0);
  }, [open, logprobs]);

  if (!open) return null;

  const probOf = (lp: number) => Math.max(0, Math.min(100, Math.exp(lp) * 100));
  const selected = logprobs[selectedIndex] || logprobs[0];

  const badgeColor = (pct: number) => {
    if (pct >= 80) return 'bg-emerald-100 text-emerald-900 border-emerald-200';
    if (pct >= 45) return 'bg-amber-100 text-amber-900 border-amber-200';
    return 'bg-rose-100 text-rose-900 border-rose-200';
  };

  const content = (
    <div
      className="fixed inset-0 z-[95] flex items-center justify-center bg-black/55 p-3 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        className="flex max-h-[85vh] w-full max-w-xl flex-col overflow-hidden rounded-3xl border border-indigo-100 bg-white shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-indigo-100 bg-indigo-50/60 px-4 py-3">
          <div className="flex items-center gap-2">
            <Activity className="h-4 w-4 text-indigo-600" />
            <span className="text-xs font-black text-slate-800">逐词概率分布（Logprobs · 共 {logprobs.length} tokens）</span>
          </div>
          <button type="button" onClick={onClose} aria-label="关闭" className="rounded-xl p-1.5 text-slate-400 hover:bg-white hover:text-slate-700">
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="overflow-y-auto p-4 space-y-3">
          <div className="text-[10px] text-slate-500">
            点击任意词元查看模型当时考虑的 Top 候选词与概率（绿≥80% · 黄≥45% · 红&lt;45%）。
          </div>
          <div className="flex flex-wrap gap-1 rounded-2xl border border-slate-200 bg-slate-50 p-3 font-mono text-xs leading-relaxed">
            {logprobs.map((item, idx) => {
              const pct = probOf(item.logprob);
              const active = idx === selectedIndex;
              return (
                <button
                  key={idx}
                  type="button"
                  onClick={() => setSelectedIndex(idx)}
                  className={`rounded border px-1 py-0.5 transition ${badgeColor(pct)} ${active ? 'ring-2 ring-indigo-500 font-black' : ''}`}
                >
                  {item.token.replace(/\n/g, '↵')}
                </button>
              );
            })}
          </div>

          {selected && (
            <div className="rounded-2xl border border-indigo-100 bg-indigo-50/40 p-3 space-y-2">
              <div className="flex items-center justify-between text-[11px] font-black text-indigo-900">
                <span>选中词元：<code className="rounded bg-white px-1.5 py-0.5">{JSON.stringify(selected.token)}</code></span>
                <span>选中概率：{probOf(selected.logprob).toFixed(1)}% (logprob {selected.logprob.toFixed(3)})</span>
              </div>
              {selected.topLogprobs && selected.topLogprobs.length > 0 && (
                <div className="space-y-1">
                  {selected.topLogprobs.map((alt, i) => {
                    const p = probOf(alt.logprob);
                    return (
                      <div key={i} className="flex items-center gap-2 text-[10.5px]">
                        <code className="w-24 truncate rounded bg-white px-1.5 py-0.5 text-slate-700">{JSON.stringify(alt.token)}</code>
                        <div className="h-2 flex-1 overflow-hidden rounded-full bg-white">
                          <div className="h-full bg-indigo-500" style={{ width: `${Math.max(1, p)}%` }} />
                        </div>
                        <span className="w-12 text-right font-mono text-slate-600">{p.toFixed(1)}%</span>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
  return typeof document !== 'undefined' ? createPortal(content, document.body) : content;
};


// ============================================================
// 7. ST 1.19 角色专属媒体画廊（extensions/gallery）
// ============================================================

export interface TavernGalleryMediaItem {
  id: string;
  url: string;
  label: string;
  source: 'uploaded' | 'generated' | 'card_asset';
  timestamp?: number;
}

export interface TavernGalleryModalProps {
  open: boolean;
  cardName: string;
  items: TavernGalleryMediaItem[];
  onClose: () => void;
  onPreview: (url: string) => void;
  onDownload?: (url: string) => void;
  onSetWallpaper?: (url: string) => void;
  onSetAvatar?: (url: string) => void;
  onDeleteItems?: (ids: string[]) => void;
}

export const TavernGalleryModal: React.FC<TavernGalleryModalProps> = ({
  open,
  cardName,
  items,
  onClose,
  onPreview,
  onDownload,
  onSetWallpaper,
  onSetAvatar,
  onDeleteItems,
}) => {
  const [filter, setFilter] = useState<'all' | 'uploaded' | 'generated' | 'card_asset'>('all');
  const [sortBy, setSortBy] = useState<'newest' | 'oldest' | 'name'>('newest');
  const [lightboxIdx, setLightboxIdx] = useState<number | null>(null);
  const [slideshowPlaying, setSlideshowPlaying] = useState(false);
  useOverlayBack(() => {
    setSlideshowPlaying(false);
    setLightboxIdx(null);
  }, open && lightboxIdx !== null);
  const [selectMode, setSelectMode] = useState(false);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const touchStartXRef = React.useRef<number | null>(null);

  const visible = useMemo(() => {
    const filtered = filter === 'all' ? [...items] : items.filter((it) => it.source === filter);
    if (sortBy === 'name') {
      filtered.sort((a, b) => a.label.localeCompare(b.label, 'zh-Hans-CN'));
    } else if (sortBy === 'oldest') {
      filtered.sort((a, b) => (a.timestamp || 0) - (b.timestamp || 0));
    } else {
      filtered.sort((a, b) => (b.timestamp || 0) - (a.timestamp || 0));
    }
    return filtered;
  }, [items, filter, sortBy]);

  useEffect(() => {
    if (!open) {
      setLightboxIdx(null);
      setSlideshowPlaying(false);
      setSelectMode(false);
      setSelectedIds([]);
    }
  }, [open]);

  useEffect(() => {
    if (lightboxIdx !== null && visible.length === 0) {
      setLightboxIdx(null);
      setSlideshowPlaying(false);
    } else if (lightboxIdx !== null && lightboxIdx >= visible.length) {
      setLightboxIdx(Math.max(0, visible.length - 1));
    }
  }, [visible.length, lightboxIdx]);

  useEffect(() => {
    if (!open || lightboxIdx === null || !slideshowPlaying || visible.length <= 1) return;
    const timer = window.setInterval(() => {
      setLightboxIdx((cur) => (cur === null ? null : (cur + 1) % visible.length));
    }, 3500);
    return () => window.clearInterval(timer);
  }, [open, lightboxIdx, slideshowPlaying, visible.length]);

  useEffect(() => {
    if (!open || lightboxIdx === null) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'ArrowRight' && visible.length > 1) {
        setLightboxIdx((cur) => (cur === null ? 0 : (cur + 1) % visible.length));
      } else if (e.key === 'ArrowLeft' && visible.length > 1) {
        setLightboxIdx((cur) => (cur === null ? 0 : (cur - 1 + visible.length) % visible.length));
      } else if (e.key === ' ') {
        e.preventDefault();
        setSlideshowPlaying((v) => !v);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, lightboxIdx, visible.length]);

  if (!open) return null;

  const sourceBadge: Record<TavernGalleryMediaItem['source'], string> = {
    uploaded: '上传',
    generated: 'AI 生图',
    card_asset: '卡内素材',
  };

  const activeLightboxItem = lightboxIdx !== null ? visible[lightboxIdx] : null;
  const toggleSelectId = (id: string) => {
    setSelectedIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  const content = (
    <div
      className="fixed inset-0 z-[95] flex items-center justify-center bg-black/55 p-3 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        className="flex max-h-[86vh] w-full max-w-2xl flex-col overflow-hidden rounded-3xl border border-pink-100 bg-white shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-pink-100 bg-pink-50/60 px-4 py-3">
          <div className="flex items-center gap-2">
            <ImageIcon className="h-4 w-4 text-pink-500" />
            <span className="text-xs font-black text-slate-800">{cardName} · 媒体画廊 ({visible.length}/{items.length})</span>
          </div>
          <div className="flex items-center gap-1.5">
            {visible.length > 0 && (
              <button
                type="button"
                onClick={() => {
                  setLightboxIdx(0);
                  setSlideshowPlaying(visible.length > 1);
                }}
                className="flex items-center gap-1 rounded-xl border border-pink-200 bg-white px-2.5 py-1 text-[10px] font-bold text-pink-700 hover:bg-pink-50"
                title="全屏灯箱并自动幻灯片放映"
              >
                <Play className="h-3 w-3 fill-current" />幻灯片
              </button>
            )}
            {onDeleteItems && visible.some((it) => it.source !== 'card_asset') && (
              <button
                type="button"
                onClick={() => {
                  setSelectMode((v) => !v);
                  setSelectedIds([]);
                }}
                className={`rounded-xl border px-2.5 py-1 text-[10px] font-bold transition ${
                  selectMode
                    ? 'border-rose-300 bg-rose-50 text-rose-700'
                    : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                }`}
              >
                {selectMode ? '退出清理' : '多选清理'}
              </button>
            )}
            <button type="button" onClick={onClose} aria-label="关闭" className="rounded-xl p-1.5 text-slate-400 hover:bg-white hover:text-slate-700">
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 px-4 py-2">
          <div className="flex flex-wrap gap-1.5">
            {([
              ['all', '全部'],
              ['generated', 'AI 生图'],
              ['uploaded', '对话上传'],
              ['card_asset', '角色卡立绘/表情'],
            ] as const).map(([id, label]) => (
              <button
                key={id}
                type="button"
                onClick={() => setFilter(id)}
                className={`rounded-full px-2.5 py-0.5 text-[10px] font-bold transition ${
                  filter === id ? 'bg-pink-500 text-white' : 'border border-pink-100 bg-pink-50/60 text-pink-700'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
          <select
            aria-label="画廊排序方式"
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value as 'newest' | 'oldest' | 'name')}
            className="rounded-lg border border-slate-200 bg-white px-2 py-0.5 text-[10px] font-bold text-slate-600 outline-none"
          >
            <option value="newest">最新优先</option>
            <option value="oldest">最早优先</option>
            <option value="name">按名称 A-Z</option>
          </select>
        </div>

        {selectMode && onDeleteItems && (
          <div className="flex items-center justify-between gap-2 border-b border-rose-100 bg-rose-50/70 px-4 py-2 text-[10px]">
            <span className="font-bold text-rose-800">已选 {selectedIds.length} 张聊天/AI 生图素材</span>
            <button
              type="button"
              disabled={selectedIds.length === 0}
              onClick={() => {
                onDeleteItems(selectedIds);
                setSelectedIds([]);
                setSelectMode(false);
              }}
              className="flex items-center gap-1 rounded-xl bg-rose-600 px-3 py-1 font-black text-white disabled:opacity-40"
            >
              <Trash2 className="h-3 w-3" />删除所选
            </button>
          </div>
        )}

        <div className="overflow-y-auto p-4">
          {visible.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-slate-200 py-10 text-center text-xs text-slate-500">
              当前分类下还没有图片素材。
            </div>
          ) : (
            <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3">
              {visible.map((item, idx) => {
                const deletable = item.source !== 'card_asset';
                const checked = selectedIds.includes(item.id);
                return (
                  <div
                    key={item.id}
                    className={`group relative overflow-hidden rounded-2xl border bg-slate-50 transition ${
                      checked ? 'border-rose-400 ring-2 ring-rose-300/60' : 'border-pink-100'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => {
                        if (selectMode) {
                          if (deletable) toggleSelectId(item.id);
                          return;
                        }
                        setLightboxIdx(idx);
                      }}
                      className="block aspect-square w-full overflow-hidden"
                    >
                      <img src={item.url} alt={item.label} className="h-full w-full object-cover transition group-hover:scale-105" />
                    </button>
                    {selectMode && deletable && (
                      <span
                        className={`pointer-events-none absolute right-2 top-2 flex h-5 w-5 items-center justify-center rounded-full border text-[10px] font-black ${
                          checked ? 'border-rose-500 bg-rose-500 text-white' : 'border-white bg-black/45 text-white'
                        }`}
                      >
                        {checked ? '✓' : ''}
                      </span>
                    )}
                    <div className="flex items-center justify-between gap-1 bg-white/95 px-2 py-1.5">
                      <span className="truncate text-[9.5px] font-bold text-slate-700" title={item.label}>
                        {sourceBadge[item.source]} · {item.label}
                      </span>
                      <div className="flex shrink-0 items-center gap-0.5">
                        {onSetWallpaper && (
                          <button
                            type="button"
                            onClick={() => onSetWallpaper(item.url)}
                            aria-label="设为聊天壁纸"
                            title="一键设为聊天壁纸"
                            className="rounded-lg p-1 text-slate-500 hover:bg-sky-50 hover:text-sky-600"
                          >
                            <Sparkles className="h-3 w-3" />
                          </button>
                        )}
                        {onSetAvatar && (
                          <button
                            type="button"
                            onClick={() => onSetAvatar(item.url)}
                            aria-label="设为角色头像"
                            title="一键设为角色头像"
                            className="rounded-lg p-1 text-slate-500 hover:bg-violet-50 hover:text-violet-600"
                          >
                            <UserCheck className="h-3 w-3" />
                          </button>
                        )}
                        {onDownload && (
                          <button
                            type="button"
                            onClick={() => onDownload(item.url)}
                            aria-label="下载图片"
                            title="下载图片"
                            className="rounded-lg p-1 text-slate-500 hover:bg-pink-50 hover:text-pink-600"
                          >
                            <Download className="h-3 w-3" />
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );

  // Separate body portal: a lightbox is not part of the gallery stacking context.
  const lightbox = activeLightboxItem && lightboxIdx !== null && (
        <div
          className="fixed inset-0 z-[130] flex flex-col bg-slate-950/95 text-white backdrop-blur-md"
          onClick={(e) => {
            e.stopPropagation();
            setSlideshowPlaying(false);
            setLightboxIdx(null);
          }}
          onTouchStart={(e) => {
            touchStartXRef.current = e.touches[0]?.clientX ?? null;
          }}
          onTouchEnd={(e) => {
            const startX = touchStartXRef.current;
            const endX = e.changedTouches[0]?.clientX;
            touchStartXRef.current = null;
            if (startX === null || endX === undefined || visible.length <= 1) return;
            const dx = endX - startX;
            if (dx > 48) setLightboxIdx((lightboxIdx - 1 + visible.length) % visible.length);
            else if (dx < -48) setLightboxIdx((lightboxIdx + 1) % visible.length);
          }}
        >
          <div className="flex items-center justify-between gap-2 px-4 py-3" onClick={(e) => e.stopPropagation()}>
            <div className="min-w-0">
              <div className="truncate text-xs font-black">
                {sourceBadge[activeLightboxItem.source]} · {activeLightboxItem.label}
              </div>
              <div className="font-mono text-[10px] text-slate-400">
                {lightboxIdx + 1} / {visible.length}{slideshowPlaying ? ' · 幻灯片播放中 (3.5s)' : ''}
              </div>
            </div>
            <div className="flex items-center gap-1.5">
              {visible.length > 1 && (
                <button
                  type="button"
                  onClick={() => setSlideshowPlaying((v) => !v)}
                  className={`flex items-center gap-1 rounded-xl border px-2.5 py-1.5 text-[10.5px] font-bold ${
                    slideshowPlaying
                      ? 'border-pink-400 bg-pink-600 text-white'
                      : 'border-white/20 bg-white/10 text-white hover:bg-white/20'
                  }`}
                >
                  {slideshowPlaying ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
                  {slideshowPlaying ? '暂停轮播' : '自动轮播'}
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  setSlideshowPlaying(false);
                  setLightboxIdx(null);
                }}
                aria-label="关闭灯箱"
                className="rounded-xl border border-white/20 bg-white/10 p-1.5 hover:bg-white/20"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          </div>

          <div className="relative flex flex-1 items-center justify-center overflow-hidden px-10 py-2" onClick={(e) => e.stopPropagation()}>
            {visible.length > 1 && (
              <button
                type="button"
                aria-label="上一张"
                onClick={() => setLightboxIdx((lightboxIdx - 1 + visible.length) % visible.length)}
                className="absolute left-2 z-10 flex h-10 w-10 items-center justify-center rounded-full border border-white/20 bg-black/50 text-white hover:bg-black/75 active:scale-95"
              >
                <ChevronLeft className="h-5 w-5" />
              </button>
            )}
            <img
              src={activeLightboxItem.url}
              alt={activeLightboxItem.label}
              onClick={() => onPreview(activeLightboxItem.url)}
              className="max-h-full max-w-full rounded-2xl object-contain shadow-2xl"
            />
            {visible.length > 1 && (
              <button
                type="button"
                aria-label="下一张"
                onClick={() => setLightboxIdx((lightboxIdx + 1) % visible.length)}
                className="absolute right-2 z-10 flex h-10 w-10 items-center justify-center rounded-full border border-white/20 bg-black/50 text-white hover:bg-black/75 active:scale-95"
              >
                <ChevronRight className="h-5 w-5" />
              </button>
            )}
          </div>

          <div className="flex flex-wrap items-center justify-center gap-2 border-t border-white/10 bg-black/40 px-4 py-3" onClick={(e) => e.stopPropagation()}>
            {onSetWallpaper && (
              <button
                type="button"
                onClick={() => onSetWallpaper(activeLightboxItem.url)}
                className="flex items-center gap-1 rounded-xl border border-sky-400/50 bg-sky-500/20 px-3 py-1.5 text-[11px] font-bold text-sky-200 hover:bg-sky-500/35"
              >
                <Sparkles className="h-3.5 w-3.5" />设为聊天壁纸
              </button>
            )}
            {onSetAvatar && (
              <button
                type="button"
                onClick={() => onSetAvatar(activeLightboxItem.url)}
                className="flex items-center gap-1 rounded-xl border border-violet-400/50 bg-violet-500/20 px-3 py-1.5 text-[11px] font-bold text-violet-200 hover:bg-violet-500/35"
              >
                <UserCheck className="h-3.5 w-3.5" />设为角色头像
              </button>
            )}
            {onDownload && (
              <button
                type="button"
                onClick={() => onDownload(activeLightboxItem.url)}
                className="flex items-center gap-1 rounded-xl border border-pink-400/50 bg-pink-500/20 px-3 py-1.5 text-[11px] font-bold text-pink-200 hover:bg-pink-500/35"
              >
                <Download className="h-3.5 w-3.5" />下载原图
              </button>
            )}
          </div>
        </div>
  );
  return typeof document !== 'undefined' ? <>{createPortal(content, document.body)}{lightbox && createPortal(lightbox, document.body)}</> : <>{content}{lightbox}</>;
};


// ============================================================
// 8. ST 1.19 剧情便签本（extensions/attachments/notepad.html）
// ============================================================

export interface TavernNotepadModalProps {
  open: boolean;
  cardName: string;
  value: TavernNotepadState;
  onClose: () => void;
  onSave: (next: TavernNotepadState) => void;
}

export const TavernNotepadModal: React.FC<TavernNotepadModalProps> = ({
  open,
  cardName,
  value,
  onClose,
  onSave,
}) => {
  const [draft, setDraft] = useState<TavernNotepadState>(value);

  useEffect(() => {
    if (open) setDraft(value);
  }, [open, value]);

  if (!open) return null;

  const content = (
    <div
      className="fixed inset-0 z-[95] flex items-center justify-center bg-black/55 p-3 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        className="flex max-h-[85vh] supports-[height:100dvh]:max-h-[85dvh] w-full max-w-lg flex-col overflow-hidden rounded-3xl border border-amber-200 bg-white shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-amber-100 bg-amber-50/70 px-4 py-3">
          <div className="flex items-center gap-2">
            <StickyNote className="h-4 w-4 text-amber-600" />
            <span className="text-xs font-black text-slate-800">{cardName} · 剧情便签本 (Notepad)</span>
          </div>
          <button type="button" onClick={onClose} aria-label="关闭" className="rounded-xl p-1.5 text-slate-400 hover:bg-white hover:text-slate-700">
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain p-4 space-y-3" data-allow-scroll="true">
          <p className="text-[10.5px] leading-relaxed text-slate-500">
            按角色独立保存剧情备忘、线索、道具或 NPC 清单；支持 <code className="rounded bg-amber-50 px-1 text-amber-800">{'{{char}}'}</code> / <code className="rounded bg-amber-50 px-1 text-amber-800">{'{{user}}'}</code> 宏变量。勾选注入后会在指定 <code className="rounded bg-amber-50 px-1 text-amber-800">@D</code> 深度带入对话上下文。
          </p>
          <textarea
            rows={8}
            value={draft.content}
            onChange={(e) => setDraft((prev) => ({ ...prev, content: e.target.value }))}
            placeholder="例如：当前地点：雨夜车站；关键线索：红色怀表；临时约定：明早 7 点在站台汇合..."
            className="w-full resize-y rounded-2xl border border-amber-200/80 bg-amber-50/20 p-3 text-xs leading-relaxed text-slate-800 outline-none focus:border-amber-400 focus:bg-white"
          />

          <div className="rounded-2xl border border-amber-100 bg-amber-50/40 p-3 space-y-2">
            <label className="flex items-center gap-2 text-[11px] font-bold text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                checked={draft.injectToPrompt}
                onChange={(e) => setDraft((prev) => ({ ...prev, injectToPrompt: e.target.checked }))}
                className="h-3.5 w-3.5 rounded accent-amber-500"
              />
              将便签内容自动注入 AI 提示词（聊天内 @D 深度）
            </label>
            {draft.injectToPrompt && (
              <div className="grid grid-cols-2 gap-2 pl-5">
                <label className="text-[10px] font-bold text-slate-600">
                  注入深度 (@D，0=最末)
                  <input
                    type="number"
                    min={0}
                    max={20}
                    value={draft.depth}
                    onChange={(e) => setDraft((prev) => ({ ...prev, depth: Math.max(0, Math.min(20, Math.round(Number(e.target.value) || 0))) }))}
                    className="mt-1 w-full rounded-xl border border-amber-200 bg-white px-2.5 py-1.5 text-xs font-mono text-slate-800 outline-none focus:border-amber-400"
                  />
                </label>
                <label className="text-[10px] font-bold text-slate-600">
                  注入角色 (Role)
                  <select
                    value={draft.role}
                    onChange={(e) => setDraft((prev) => ({ ...prev, role: e.target.value as TavernNotepadState['role'] }))}
                    className="mt-1 w-full rounded-xl border border-amber-200 bg-white px-2.5 py-1.5 text-xs text-slate-800 outline-none focus:border-amber-400"
                  >
                    <option value="system">System（系统）</option>
                    <option value="user">User（用户）</option>
                    <option value="assistant">Assistant（角色）</option>
                  </select>
                </label>
              </div>
            )}
          </div>

          <div className="flex items-center justify-between gap-2 pt-1">
            <button
              type="button"
              onClick={() => setDraft((prev) => ({ ...prev, content: '' }))}
              className="rounded-xl border border-rose-100 bg-rose-50 px-3 py-2 text-[11px] font-bold text-rose-600 hover:bg-rose-100 transition"
            >
              清空内容
            </button>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onClose}
                className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-[11px] font-bold text-slate-600 hover:bg-slate-50 transition"
              >
                取消
              </button>
              <button
                type="button"
                onClick={() => {
                  onSave({ ...draft, updatedAt: Date.now() });
                  onClose();
                }}
                className="rounded-xl bg-amber-500 px-4 py-2 text-[11px] font-black text-white shadow-sm hover:bg-amber-600 transition"
              >
                保存便签
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
  return typeof document !== 'undefined' ? createPortal(content, document.body) : content;
};


// ============================================================
// 9. ST 1.19 在任意楼层前/后插入消息（chats.js）
// ============================================================

export interface TavernInsertMessageModalProps {
  open: boolean;
  position: 'before' | 'after';
  anchorFloor: number;
  charName: string;
  userName: string;
  onClose: () => void;
  onConfirm: (payload: { role: 'user' | 'assistant' | 'system'; content: string }) => void;
}

export const TavernInsertMessageModal: React.FC<TavernInsertMessageModalProps> = ({
  open,
  position,
  anchorFloor,
  charName,
  userName,
  onClose,
  onConfirm,
}) => {
  const [role, setRole] = useState<'user' | 'assistant' | 'system'>('assistant');
  const [text, setText] = useState('');

  useEffect(() => {
    if (open) {
      setRole('assistant');
      setText('');
    }
  }, [open, position, anchorFloor]);

  if (!open) return null;

  const posLabel = position === 'before' ? `第 ${anchorFloor} 楼之前` : `第 ${anchorFloor} 楼之后`;

  const content = (
    <div
      className="fixed inset-0 z-[95] flex items-center justify-center bg-black/55 p-3 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        className="flex max-h-[85vh] supports-[height:100dvh]:max-h-[85dvh] w-full max-w-lg flex-col overflow-hidden rounded-3xl border border-pink-100 bg-white shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-pink-100 bg-pink-50/70 px-4 py-3">
          <div className="flex items-center gap-2">
            <MessageSquarePlus className="h-4 w-4 text-pink-500" />
            <span className="text-xs font-black text-slate-800">在{posLabel}插入消息</span>
          </div>
          <button type="button" onClick={onClose} aria-label="关闭" className="rounded-xl p-1.5 text-slate-400 hover:bg-white hover:text-slate-700">
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain p-4 space-y-3" data-allow-scroll="true">
          <div className="grid grid-cols-3 gap-1.5">
            {([
              ['user', `用户 (${userName || '你'})`],
              ['assistant', `角色 (${charName})`],
              ['system', '旁白 / 系统'],
            ] as const).map(([id, label]) => (
              <button
                key={id}
                type="button"
                onClick={() => setRole(id)}
                className={`rounded-xl border px-2.5 py-2 text-[10.5px] font-bold transition ${
                  role === id
                    ? 'border-pink-400 bg-pink-500 text-white shadow-xs'
                    : 'border-pink-100 bg-pink-50/40 text-slate-700 hover:bg-pink-50'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          <textarea
            rows={5}
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder={
              role === 'system'
                ? '例如：【旁白】窗外忽然下起了大雨，走廊的灯闪了两下熄灭了。'
                : '输入要插入的剧情台词或动作描写...'
            }
            className="w-full resize-y rounded-2xl border border-pink-100 bg-slate-50/60 p-3 text-xs leading-relaxed text-slate-800 outline-none focus:border-pink-300 focus:bg-white"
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
              disabled={!text.trim()}
              onClick={() => {
                if (!text.trim()) return;
                onConfirm({ role, content: text.trim() });
                onClose();
              }}
              className="rounded-xl bg-pink-500 px-4 py-2 text-[11px] font-black text-white shadow-sm hover:bg-pink-600 disabled:opacity-40 transition"
            >
              确认插入
            </button>
          </div>
        </div>
      </div>
    </div>
  );
  return typeof document !== 'undefined' ? createPortal(content, document.body) : content;
};


// ============================================================
// 10. ST 1.19 定向引导重生成（Regenerate With Guidance）
// ============================================================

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

        <div className="min-h-0 flex-1 overflow-y-auto p-4 space-y-3">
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


// ============================================================
// 11. ST 1.19 `backgrounds.js` 场景壁纸与遮罩明暗设置弹窗
// ============================================================

const BUILTIN_SCENE_WALLPAPERS: Array<{ id: string; label: string; url: string }> = [
  {
    id: 'starry_tavern',
    label: '星夜酒馆',
    url: `data:image/svg+xml;utf8,${encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="800" height="1200" viewBox="0 0 800 1200"><defs><radialGradient id="g" cx="50%" cy="22%" r="78%"><stop offset="0%" stop-color="#4c1d95"/><stop offset="52%" stop-color="#1e1b4b"/><stop offset="100%" stop-color="#090d1f"/></radialGradient></defs><rect width="800" height="1200" fill="url(#g)"/><circle cx="150" cy="180" r="2.2" fill="#fde68a" opacity="0.85"/><circle cx="620" cy="140" r="1.8" fill="#fef3c7" opacity="0.75"/><circle cx="480" cy="260" r="2.5" fill="#fbcfe8" opacity="0.7"/><circle cx="290" cy="320" r="1.6" fill="#e0e7ff" opacity="0.8"/><circle cx="710" cy="390" r="2" fill="#fde68a" opacity="0.65"/></svg>')}`,
  },
  {
    id: 'sakura_dusk',
    label: '樱花暮色',
    url: `data:image/svg+xml;utf8,${encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="800" height="1200" viewBox="0 0 800 1200"><defs><linearGradient id="g" x1="0%" y1="0%" x2="100%" y2="100%"><stop offset="0%" stop-color="#831843"/><stop offset="45%" stop-color="#be185d"/><stop offset="100%" stop-color="#1e1b4b"/></linearGradient></defs><rect width="800" height="1200" fill="url(#g)"/><ellipse cx="220" cy="260" rx="180" ry="180" fill="#f9a8d4" opacity="0.16"/><ellipse cx="640" cy="880" rx="240" ry="240" fill="#f472b6" opacity="0.14"/></svg>')}`,
  },
  {
    id: 'parchment_glow',
    label: '古卷微光',
    url: `data:image/svg+xml;utf8,${encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="800" height="1200" viewBox="0 0 800 1200"><defs><radialGradient id="g" cx="50%" cy="35%" r="80%"><stop offset="0%" stop-color="#78350f"/><stop offset="55%" stop-color="#451a03"/><stop offset="100%" stop-color="#1c1917"/></radialGradient></defs><rect width="800" height="1200" fill="url(#g)"/><circle cx="400" cy="360" r="260" fill="#fbbf24" opacity="0.1"/></svg>')}`,
  },
  {
    id: 'abyss_teal',
    label: '深海星渊',
    url: `data:image/svg+xml;utf8,${encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="800" height="1200" viewBox="0 0 800 1200"><defs><linearGradient id="g" x1="0%" y1="0%" x2="0%" y2="100%"><stop offset="0%" stop-color="#0f766e"/><stop offset="48%" stop-color="#115e59"/><stop offset="100%" stop-color="#042f2e"/></linearGradient></defs><rect width="800" height="1200" fill="url(#g)"/><ellipse cx="520" cy="220" rx="220" ry="140" fill="#5eead4" opacity="0.12"/></svg>')}`,
  },
];

export interface TavernWallpaperModalProps {
  open: boolean;
  charName: string;
  cardId?: string;
  wallpaper?: string;
  overlay?: number;
  fit?: 'cover' | 'contain';
  blur?: number;
  sceneBackgrounds?: TavernSceneBackground[];
  autoBgSwitch?: boolean;
  onUpdateSceneBackgrounds?: (items: TavernSceneBackground[]) => void;
  onToggleAutoBgSwitch?: (enabled: boolean) => void;
  onApplyThemePalette?: (palette: GeneratedWallpaperThemePalette) => void;
  onSave: (
    nextWallpaper: string | undefined,
    nextOverlay: number,
    nextFit?: 'cover' | 'contain',
    nextBlur?: number,
  ) => Promise<boolean>;
  onClose: () => void;
}

export const TavernWallpaperModal: React.FC<TavernWallpaperModalProps> = ({
  open,
  charName,
  cardId,
  wallpaper,
  overlay = 0.65,
  fit = 'cover',
  blur = 2,
  sceneBackgrounds = [],
  autoBgSwitch = true,
  onUpdateSceneBackgrounds,
  onToggleAutoBgSwitch,
  onApplyThemePalette,
  onSave,
  onClose,
}) => {
  const clampOverlay = (value: number) => Math.max(0.2, Math.min(0.9, Number.isFinite(value) ? value : 0.65));
  const clampBlur = (value: number) => Math.max(0, Math.min(16, Number.isFinite(value) ? Math.round(value) : 2));
  const [draftUrl, setDraftUrl] = useState<string | undefined>(wallpaper);
  const [draftOverlay, setDraftOverlay] = useState<number>(() => clampOverlay(overlay));
  const [draftFit, setDraftFit] = useState<'cover' | 'contain'>(fit === 'contain' ? 'contain' : 'cover');
  const [draftBlur, setDraftBlur] = useState<number>(() => clampBlur(blur));
  const [videoUrlInput, setVideoUrlInput] = useState('');
  const [uploadError, setUploadError] = useState('');
  const [savingWallpaper, setSavingWallpaper] = useState(false);
  const [failedPreviewUrl, setFailedPreviewUrl] = useState<string | undefined>();
  const [extractedPalette, setExtractedPalette] = useState<GeneratedWallpaperThemePalette | null>(null);
  const [extractingPalette, setExtractingPalette] = useState(false);
  const [bgCategoryFilter, setBgCategoryFilter] = useState('全部');
  const [bgSortOrder, setBgSortOrder] = useState<'newest' | 'az'>('newest');
  const [bgNameDraft, setBgNameDraft] = useState('');
  const [bgCategoryDraft, setBgCategoryDraft] = useState('室内');
  const [bgKeywordsDraft, setBgKeywordsDraft] = useState('');
  const [bgCardScoped, setBgCardScoped] = useState(false);

  useEffect(() => {
    if (open) {
      setDraftUrl(wallpaper);
      setDraftOverlay(clampOverlay(overlay));
      setDraftFit(fit === 'contain' ? 'contain' : 'cover');
      setDraftBlur(clampBlur(blur));
      setVideoUrlInput('');
      setUploadError('');
      setFailedPreviewUrl(undefined);
      setExtractedPalette(null);
      setBgNameDraft('');
      setBgKeywordsDraft('');
    }
  }, [open, wallpaper, overlay, fit, blur]);

  useEffect(() => {
    setExtractedPalette(null);
  }, [draftUrl]);

  const bgCategories = useMemo(() => {
    const cats = new Set<string>(['全部']);
    sceneBackgrounds.forEach((bg) => cats.add(bg.category || '默认场景'));
    return [...cats];
  }, [sceneBackgrounds]);

  const filteredBackgrounds = useMemo(() => {
    const base = bgCategoryFilter === '全部'
      ? [...sceneBackgrounds]
      : sceneBackgrounds.filter((bg) => (bg.category || '默认场景') === bgCategoryFilter);
    return base.sort((a, b) => (
      bgSortOrder === 'az'
        ? a.name.localeCompare(b.name, 'zh-CN')
        : (b.createdAt || 0) - (a.createdAt || 0)
    ));
  }, [sceneBackgrounds, bgCategoryFilter, bgSortOrder]);

  if (!open) return null;

  const isDraftVideo = isVideoBackgroundUrl(draftUrl);

  const handleSaveToLibrary = () => {
    if (!draftUrl || failedPreviewUrl === draftUrl || !onUpdateSceneBackgrounds) return;
    const keywords = bgKeywordsDraft
      .split(/[,，、\s]+/)
      .map((s) => s.trim())
      .filter(Boolean)
      .slice(0, 20);
    const nextBg: TavernSceneBackground = {
      id: `bg_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
      name: bgNameDraft.trim() || `场景 ${sceneBackgrounds.length + 1}`,
      category: bgCategoryDraft.trim() || '默认场景',
      imageUrl: draftUrl,
      keywords,
      ...(bgCardScoped && cardId ? { cardId } : {}),
      overlay: Math.round(draftOverlay * 100),
      fit: draftFit,
      blur: draftBlur,
      createdAt: Date.now(),
    };
    onUpdateSceneBackgrounds([nextBg, ...sceneBackgrounds]);
    setBgNameDraft('');
    setBgKeywordsDraft('');
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (file.type.startsWith('video/')) {
      if (!isTavernVideoWallpaperMime(file.type)) {
        setUploadError('动态壁纸仅支持 MP4 / WebM / Ogg 短视频');
        return;
      }
      if (file.size > MAX_TAVERN_VIDEO_WALLPAPER_BYTES) {
        setUploadError('本地动态视频壁纸请控制在 4 MB 以内（更大视频请填下方外链 URL）');
        return;
      }
      try {
        setUploadError('');
        const dataUrl = await new Promise<string>((resolve, reject) => {
          const reader = new FileReader();
          reader.onerror = () => reject(new Error('视频读取失败'));
          reader.onload = () => resolve(String(reader.result || ''));
          reader.readAsDataURL(file);
        });
        const validated = normalizeSceneWallpaper(dataUrl);
        if (!validated) throw new Error('视频壁纸格式或大小无效');
        setDraftUrl(validated);
      } catch (err) {
        setUploadError(err instanceof Error ? err.message : '视频壁纸读取失败');
      }
      return;
    }
    if (!file.type.startsWith('image/')) {
      setUploadError('请选择图片或 MP4/WebM 动态壁纸文件');
      return;
    }
    if (file.size > 10_000_000) {
      setUploadError('壁纸图片不能超过 10 MB');
      return;
    }
    try {
      setUploadError('');
      const compressed = await createStoredWallpaper(file);
      setDraftUrl(compressed);
    } catch (err) {
      setUploadError(err instanceof Error ? err.message : '壁纸处理失败');
    }
  };

  const content = (
    <div
      className="fixed inset-0 z-[95] flex items-center justify-center bg-black/55 p-3 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        className="flex max-h-[85vh] supports-[height:100dvh]:max-h-[85dvh] w-full max-w-lg flex-col overflow-hidden rounded-3xl border border-pink-100 bg-white shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-pink-100 bg-pink-50/70 px-4 py-3">
          <div className="flex items-center gap-2">
            <ImageIcon className="h-4 w-4 text-pink-500" />
            <span className="text-xs font-black text-slate-800">场景壁纸与遮罩 · {charName}</span>
          </div>
          <button type="button" onClick={onClose} aria-label="关闭" className="rounded-xl p-1.5 text-slate-400 hover:bg-white hover:text-slate-700">
            <X className="h-4 w-4" />
          </button>
        </div>

        <div data-allow-scroll="true" className="min-h-0 flex-1 overflow-y-auto overscroll-contain p-4 space-y-3.5">
          <div className="relative h-32 w-full overflow-hidden rounded-2xl border border-slate-200 bg-slate-900">
            {draftUrl && failedPreviewUrl === draftUrl && (
              <p role="alert" className="absolute inset-x-0 bottom-0 z-10 bg-rose-950 px-2 py-1 text-white">无法载入该壁纸，请更换文件或链接。</p>
            )}
            {draftUrl ? (
              <>
                {isDraftVideo ? (
                  <video
                    src={draftUrl}
                    onError={() => setFailedPreviewUrl(draftUrl)}
                    onLoadedData={() => setFailedPreviewUrl((current) => current === draftUrl ? undefined : current)}
                    autoPlay
                    loop
                    muted
                    playsInline
                    className={`h-full w-full ${draftFit === 'contain' ? 'object-contain' : 'object-cover'}`}
                    style={draftBlur > 0 ? { filter: `blur(${draftBlur}px)` } : undefined}
                  />
                ) : (
                  <img
                    src={draftUrl}
                    onError={() => setFailedPreviewUrl(draftUrl)}
                    onLoad={() => setFailedPreviewUrl((current) => current === draftUrl ? undefined : current)}
                    alt="壁纸预览"
                    className={`h-full w-full ${draftFit === 'contain' ? 'object-contain' : 'object-cover'}`}
                    style={draftBlur > 0 ? { filter: `blur(${draftBlur}px)` } : undefined}
                  />
                )}
                <div className="absolute inset-0" style={{ backgroundColor: `rgba(2, 6, 23, ${draftOverlay})` }} />
                <div className="absolute inset-0 flex items-center justify-center">
                  <span className="rounded-2xl bg-white/90 px-3 py-1.5 text-[11px] font-bold text-slate-800 shadow">
                    {isDraftVideo ? '🎞️ 动态壁纸 · ' : ''}遮罩 {Math.round(draftOverlay * 100)}% · 模糊 {draftBlur}px
                  </span>
                </div>
              </>
            ) : (
              <div className="flex h-full items-center justify-center text-[11px] font-semibold text-slate-400">
                当前未设置专属场景壁纸（使用默认主题背景）
              </div>
            )}
          </div>

          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
            <div className="space-y-1">
              <div className="flex items-center justify-between text-[10.5px] font-bold text-slate-700">
                <span>暗化遮罩浓度</span>
                <span className="font-mono text-pink-600">{Math.round(draftOverlay * 100)}%</span>
              </div>
              <input
                type="range"
                min={0.2}
                max={0.9}
                step={0.05}
                value={draftOverlay}
                onChange={(e) => setDraftOverlay(Number(e.target.value))}
                className="w-full accent-pink-500"
              />
            </div>
            <div className="space-y-1">
              <div className="flex items-center justify-between text-[10.5px] font-bold text-slate-700">
                <span>背景模糊度 (Blur)</span>
                <span className="font-mono text-pink-600">{draftBlur} px</span>
              </div>
              <input
                type="range"
                min={0}
                max={16}
                step={1}
                value={draftBlur}
                onChange={(e) => setDraftBlur(clampBlur(Number(e.target.value)))}
                className="w-full accent-pink-500"
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-pink-100 bg-pink-50/40 px-3 py-1.5 text-[10px]">
            <span className="font-bold text-slate-700">画面适配模式（ST Fitting）</span>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => setDraftFit('cover')}
                className={`rounded-lg px-2.5 py-0.5 font-bold transition ${
                  draftFit === 'cover' ? 'bg-pink-500 text-white' : 'border border-pink-200 bg-white text-slate-600'
                }`}
              >
                填充裁切 (Cover)
              </button>
              <button
                type="button"
                onClick={() => setDraftFit('contain')}
                className={`rounded-lg px-2.5 py-0.5 font-bold transition ${
                  draftFit === 'contain' ? 'bg-pink-500 text-white' : 'border border-pink-200 bg-white text-slate-600'
                }`}
              >
                完整留白 (Contain)
              </button>
            </div>
          </div>

          <div className="space-y-1.5">
            <span className="block text-[10.5px] font-bold text-slate-700">内置氛围预设</span>
            <div className="grid grid-cols-4 gap-1.5">
              {BUILTIN_SCENE_WALLPAPERS.map((preset) => (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() => setDraftUrl(preset.url)}
                  className={`overflow-hidden rounded-xl border text-left transition ${
                    draftUrl === preset.url ? 'border-pink-500 ring-2 ring-pink-200' : 'border-slate-200 hover:border-pink-300'
                  }`}
                >
                  <div className="h-10 w-full bg-cover bg-center" style={{ backgroundImage: `url("${preset.url}")` }} />
                  <div className="bg-white px-1.5 py-1 text-center text-[9px] font-bold text-slate-700">{preset.label}</div>
                </button>
              ))}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-pink-200 bg-pink-50 px-3 py-1.5 text-[10.5px] font-bold text-pink-700 hover:bg-pink-100">
              <ImageIcon className="h-3.5 w-3.5" />
              上传图片 / 动态视频壁纸
              <input type="file" accept="image/*,video/mp4,video/webm" onChange={(e) => void handleFileChange(e)} className="hidden" />
            </label>
            {draftUrl && (
              <button
                type="button"
                onClick={() => { setDraftUrl(undefined); setExtractedPalette(null); }}
                className="inline-flex items-center gap-1 rounded-xl border border-rose-200 bg-rose-50 px-3 py-1.5 text-[10.5px] font-bold text-rose-600 hover:bg-rose-100"
              >
                <Trash2 className="h-3.5 w-3.5" />
                清除壁纸
              </button>
            )}
            {draftUrl && onApplyThemePalette && (
              <button
                type="button"
                disabled={extractingPalette}
                onClick={async () => {
                  if (!draftUrl) return;
                  setExtractingPalette(true);
                  setUploadError('');
                  try {
                    const rgb = await extractDominantRgbFromImageUrl(draftUrl);
                    const palette = generateThemePaletteFromRgb(rgb);
                    setExtractedPalette(palette);
                    onApplyThemePalette(palette);
                  } catch (err) {
                    setUploadError(err instanceof Error ? err.message : '壁纸取色失败（可能受跨域限制）');
                  } finally {
                    setExtractingPalette(false);
                  }
                }}
                className="inline-flex items-center gap-1 rounded-xl border border-violet-200 bg-violet-50 px-3 py-1.5 text-[10.5px] font-bold text-violet-700 hover:bg-violet-100 disabled:opacity-50"
              >
                <Sparkles className="h-3.5 w-3.5" />
                {extractingPalette ? '提取配色中…' : '🎨 Oklch 自动适配对话配色'}
              </button>
            )}
          </div>
          {extractedPalette && (
            <div className="flex flex-wrap items-center gap-2 rounded-xl border border-violet-100 bg-violet-50/50 px-2.5 py-1.5 text-[10px] font-bold text-slate-700">
              <span>已应用壁纸主题色：</span>
              <span className="inline-flex items-center gap-1">
                <span className="h-3 w-3 rounded-full border border-black/10" style={{ backgroundColor: extractedPalette.dominantHex }} />
                主色
              </span>
              <span className="inline-flex items-center gap-1">
                <span className="h-3 w-3 rounded-full border border-black/10" style={{ backgroundColor: extractedPalette.dialogueColor }} />
                台词 {extractedPalette.dialogueColor}
              </span>
              <span className="inline-flex items-center gap-1">
                <span className="h-3 w-3 rounded-full border border-black/10" style={{ backgroundColor: extractedPalette.italicsColor }} />
                旁白 {extractedPalette.italicsColor}
              </span>
            </div>
          )}
          {uploadError && <p className="text-[10px] font-bold text-rose-600">{uploadError}</p>}

          <div className="flex items-center gap-1.5">
            <input
              type="url"
              value={videoUrlInput}
              onChange={(e) => setVideoUrlInput(e.target.value)}
              placeholder="粘贴图片 / GIF / MP4 / WebM 动态壁纸直链 URL…"
              className="flex-1 rounded-xl border border-slate-200 bg-slate-50/70 px-2.5 py-1.5 text-[10px] text-slate-700 outline-none focus:border-pink-400 focus:bg-white"
            />
            <button
              type="button"
              disabled={!videoUrlInput.trim()}
              onClick={() => {
                const candidate = normalizeSceneWallpaper(videoUrlInput);
                if (!candidate || !/^https?:\/\//i.test(candidate)) {
                  setUploadError('请输入有效的 HTTPS 图片/视频直链（本机 HTTP 除外）');
                  return;
                }
                setUploadError('');
                setDraftUrl(candidate);
                setVideoUrlInput('');
              }}
              className="shrink-0 rounded-xl bg-slate-800 px-3 py-1.5 text-[10px] font-bold text-white hover:bg-slate-700 disabled:opacity-40"
            >
              载入链接
            </button>
          </div>

          {/* 动态场景背景库 & 自动切图 */}
          {onUpdateSceneBackgrounds && (
            <div className="space-y-2.5 rounded-2xl border border-indigo-100 bg-indigo-50/40 p-3">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <div className="text-[10.5px] font-black text-indigo-800">动态场景背景库（{sceneBackgrounds.length}）</div>
                  <p className="text-[9.5px] text-slate-500">给场景绑定地点关键词，剧情提到对应地点或沉浸模式场景名时自动渐变切换。</p>
                </div>
                {onToggleAutoBgSwitch && (
                  <button
                    type="button"
                    aria-pressed={autoBgSwitch}
                    onClick={() => onToggleAutoBgSwitch(!autoBgSwitch)}
                    className={`shrink-0 rounded-full px-2.5 py-1 text-[9.5px] font-black transition ${
                      autoBgSwitch ? 'bg-indigo-600 text-white' : 'border border-indigo-200 bg-white text-slate-500'
                    }`}
                  >
                    {autoBgSwitch ? '自动切图: 开' : '自动切图: 关'}
                  </button>
                )}
              </div>

              {draftUrl && (
                <div className="space-y-1.5 rounded-xl border border-indigo-100 bg-white/90 p-2.5">
                  <div className="text-[9.5px] font-bold text-indigo-700">将当前预览图存入场景库</div>
                  <div className="grid grid-cols-2 gap-1.5">
                    <input
                      type="text"
                      value={bgNameDraft}
                      onChange={(e) => setBgNameDraft(e.target.value)}
                      placeholder="场景名称（如 雨夜咖啡馆）"
                      className="rounded-lg border border-slate-200 px-2 py-1 text-[10px] text-slate-700 outline-none focus:border-indigo-400"
                    />
                    <input
                      type="text"
                      value={bgCategoryDraft}
                      onChange={(e) => setBgCategoryDraft(e.target.value)}
                      placeholder="分类（如 室内 / 街景 / 奇幻）"
                      className="rounded-lg border border-slate-200 px-2 py-1 text-[10px] text-slate-700 outline-none focus:border-indigo-400"
                    />
                  </div>
                  <input
                    type="text"
                    value={bgKeywordsDraft}
                    onChange={(e) => setBgKeywordsDraft(e.target.value)}
                    placeholder="触发关键词（逗号分隔，如：咖啡馆, 雨夜, 吧台, cafe）"
                    className="w-full rounded-lg border border-slate-200 px-2 py-1 text-[10px] text-slate-700 outline-none focus:border-indigo-400"
                  />
                  <div className="flex items-center justify-between gap-2">
                    <label className="inline-flex items-center gap-1 text-[9.5px] text-slate-600">
                      <input
                        type="checkbox"
                        checked={bgCardScoped}
                        onChange={(e) => setBgCardScoped(e.target.checked)}
                        className="accent-indigo-600"
                      />
                      仅当前角色生效
                    </label>
                    <button
                      type="button"
                      onClick={handleSaveToLibrary}
                      className="inline-flex items-center gap-1 rounded-lg bg-indigo-600 px-2.5 py-1 text-[10px] font-bold text-white hover:bg-indigo-700"
                    >
                      <Plus className="h-3 w-3" />
                      存入场景库
                    </button>
                  </div>
                </div>
              )}

              {sceneBackgrounds.length > 0 && (
                <>
                  <div className="flex flex-wrap items-center justify-between gap-1.5">
                    <div className="flex flex-wrap gap-1">
                      {bgCategories.map((cat) => (
                        <button
                          key={cat}
                          type="button"
                          onClick={() => setBgCategoryFilter(cat)}
                          className={`rounded-full px-2 py-0.5 text-[9.5px] font-bold transition ${
                            bgCategoryFilter === cat
                              ? 'bg-indigo-600 text-white'
                              : 'bg-white text-slate-600 border border-indigo-100 hover:border-indigo-300'
                          }`}
                        >
                          {cat}
                        </button>
                      ))}
                    </div>
                    <select
                      aria-label="场景背景排序"
                      value={bgSortOrder}
                      onChange={(e) => setBgSortOrder(e.target.value as 'newest' | 'az')}
                      className="rounded-lg border border-indigo-200 bg-white px-1.5 py-0.5 text-[9px] font-bold text-indigo-700 outline-none"
                    >
                      <option value="newest">最新优先</option>
                      <option value="az">按名称 A-Z</option>
                    </select>
                  </div>
                  <div className="grid grid-cols-2 gap-2 max-h-44 overflow-y-auto pr-0.5">
                    {filteredBackgrounds.map((bg) => (
                      <div
                        key={bg.id}
                        className={`overflow-hidden rounded-xl border bg-white transition ${
                          draftUrl === bg.imageUrl ? 'border-pink-500 ring-2 ring-pink-200' : 'border-slate-200'
                        }`}
                      >
                        <button
                          type="button"
                          onClick={() => {
                            setDraftUrl(bg.imageUrl);
                            if (typeof bg.overlay === 'number') {
                              setDraftOverlay(clampOverlay(bg.overlay / 100));
                            }
                            if (bg.fit) setDraftFit(bg.fit);
                            if (typeof bg.blur === 'number') setDraftBlur(clampBlur(bg.blur));
                          }}
                          className="block w-full text-left"
                        >
                          {isVideoBackgroundUrl(bg.imageUrl) ? (
                            <div className="relative h-14 w-full overflow-hidden bg-slate-900">
                              <video src={bg.imageUrl} muted loop playsInline className="h-full w-full object-cover" />
                              <span className="absolute right-1 top-1 rounded bg-black/70 px-1 text-[8px] font-bold text-white">🎞️ 动态</span>
                            </div>
                          ) : (
                            <div className="h-14 w-full bg-cover bg-center" style={{ backgroundImage: `url("${bg.imageUrl}")` }} />
                          )}
                          <div className="px-2 py-1">
                            <div className="flex items-center justify-between gap-1">
                              <span className="truncate text-[10px] font-bold text-slate-800">{bg.name}</span>
                              <span className="shrink-0 rounded bg-indigo-50 px-1 text-[8.5px] font-bold text-indigo-600">{bg.category}</span>
                            </div>
                            {bg.keywords.length > 0 && (
                              <div className="mt-0.5 truncate text-[8.5px] text-slate-400">
                                关键词: {bg.keywords.join(', ')}
                              </div>
                            )}
                          </div>
                        </button>
                        <div className="flex items-center justify-between border-t border-slate-100 px-2 py-1">
                          <span className="text-[8.5px] text-slate-400">{bg.cardId ? '当前角色' : '全局'}</span>
                          <button
                            type="button"
                            onClick={() => onUpdateSceneBackgrounds(sceneBackgrounds.filter((item) => item.id !== bg.id))}
                            className="text-[9px] font-bold text-rose-500 hover:text-rose-700"
                          >
                            删除
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                </>
              )}
            </div>
          )}

          <div className="flex items-center justify-end gap-2 border-t border-slate-100 pt-3">
            <button type="button" onClick={onClose} className="rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-[11px] font-bold text-slate-600">
              取消
            </button>
            <button
              type="button"
              disabled={savingWallpaper || Boolean(draftUrl && failedPreviewUrl === draftUrl)}
              onClick={async () => {
                setSavingWallpaper(true);
                try {
                  if (await onSave(draftUrl, draftOverlay, draftFit, draftBlur)) onClose();
                  else setUploadError('保存失败，请检查壁纸地址、格式或剩余存储空间');
                } finally {
                  setSavingWallpaper(false);
                }
              }}
              className="rounded-xl bg-pink-500 px-4 py-1.5 text-[11px] font-black text-white shadow-sm hover:bg-pink-600"
            >
              应用壁纸设置
            </button>
          </div>
        </div>
      </div>
    </div>
  );
  return typeof document !== 'undefined' ? createPortal(content, document.body) : content;
};


// ============================================================
// 12. ST 1.19 `/inject` 临时提示词注入管理面板
// ============================================================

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


// ============================================================
// 14. 剧情任务 / 阶段目标追踪器（Story Objectives）
// ============================================================

export interface TavernObjectivesModalProps {
  open: boolean;
  charName: string;
  state: TavernObjectivesState;
  onChange: (next: TavernObjectivesState) => void;
  /** ST `extensions/objective`: 可选 AI 自动拆解总目标为阶段任务链回调 */
  onAutoBreakdownGoal?: (bigGoal: string) => Promise<number>;
  onClose: () => void;
}

export const TavernObjectivesModal: React.FC<TavernObjectivesModalProps> = ({
  open,
  charName,
  state,
  onChange,
  onAutoBreakdownGoal,
  onClose,
}) => {
  const [titleInput, setTitleInput] = useState('');
  const [detailInput, setDetailInput] = useState('');
  const [bigGoalInput, setBigGoalInput] = useState('');
  const [breakingDown, setBreakingDown] = useState(false);
  const [breakdownHint, setBreakdownHint] = useState('');

  if (!open) return null;

  const activeCount = state.items.filter((i) => i.status === 'active').length;
  const completedCount = state.items.filter((i) => i.status === 'completed').length;

  const handleAdd = () => {
    const clean = titleInput.trim();
    if (!clean) return;
    onChange(addTavernObjective(state, clean, detailInput.trim() || undefined));
    setTitleInput('');
    setDetailInput('');
  };

  const cycleStatus = (id: string, target?: TavernObjectiveStatus) => {
    onChange({
      ...state,
      items: state.items.map((item) => {
        if (item.id !== id) return item;
        const nextStatus: TavernObjectiveStatus = target
          || (item.status === 'active' ? 'completed' : item.status === 'completed' ? 'failed' : 'active');
        return {
          ...item,
          status: nextStatus,
          completedAt: nextStatus === 'completed' ? Date.now() : undefined,
        };
      }),
    });
  };

  const content = (
    <div
      className="fixed inset-0 z-[95] flex items-center justify-center bg-black/55 p-3 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        className="flex max-h-[86vh] w-full max-w-lg flex-col overflow-hidden rounded-3xl border border-emerald-100 bg-white shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-emerald-100 bg-emerald-50/75 px-4 py-3">
          <div className="flex items-center gap-2">
            <Target className="h-4 w-4 text-emerald-600" />
            <div>
              <div className="text-xs font-black text-slate-800">剧情目标追踪器 · {charName}</div>
              <div className="text-[9.5px] text-slate-500">
                进行中 {activeCount} · 已完成 {completedCount} · 自动注入 @D{state.injectDepth} 防止跑偏
              </div>
            </div>
          </div>
          <button type="button" onClick={onClose} aria-label="关闭剧情目标" className="rounded-xl p-1.5 text-slate-400 hover:bg-white hover:text-slate-700">
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="overflow-y-auto p-4 space-y-3" data-allow-scroll="true">
          {onAutoBreakdownGoal && (
            <div className="rounded-2xl border border-violet-200 bg-violet-50/60 p-2.5 space-y-1.5">
              <div className="text-[10px] font-black text-violet-900">✨ AI 自动拆解阶段任务树（ST Objective）</div>
              <div className="flex gap-1.5">
                <input
                  value={bigGoalInput}
                  onChange={(e) => setBigGoalInput(e.target.value)}
                  maxLength={200}
                  placeholder="输入大目标（如：帮她解开古堡失踪案的真相）…"
                  className="min-w-0 flex-1 rounded-xl border border-violet-200 bg-white px-2.5 py-1.5 text-[10.5px] text-slate-800 outline-none focus:border-violet-400"
                />
                <button
                  type="button"
                  disabled={breakingDown || !bigGoalInput.trim()}
                  onClick={async () => {
                    const goal = bigGoalInput.trim();
                    if (!goal || breakingDown) return;
                    setBreakingDown(true);
                    setBreakdownHint('');
                    try {
                      const added = await onAutoBreakdownGoal(goal);
                      if (added > 0) {
                        setBigGoalInput('');
                        setBreakdownHint(`✅ 已自动拆解并追加 ${added} 步阶段任务`);
                      } else {
                        setBreakdownHint('未解析出有效阶段任务，请换个描述重试');
                      }
                    } catch (err) {
                      setBreakdownHint(err instanceof Error ? err.message : 'AI 拆解失败');
                    } finally {
                      setBreakingDown(false);
                    }
                  }}
                  className="shrink-0 rounded-xl bg-violet-600 px-3 py-1.5 text-[10px] font-black text-white hover:bg-violet-700 disabled:opacity-45"
                >
                  {breakingDown ? '拆解中…' : 'AI 拆解'}
                </button>
              </div>
              {breakdownHint && <p className="text-[9.5px] font-bold text-violet-700">{breakdownHint}</p>}
            </div>
          )}
          <div className="flex flex-wrap items-center gap-2 rounded-2xl border border-emerald-100 bg-emerald-50/50 p-2.5 text-[10px]">
            <label className="inline-flex items-center gap-1.5 font-bold text-slate-700">
              <input
                type="checkbox"
                checked={state.enabled}
                onChange={(e) => onChange({ ...state, enabled: e.target.checked })}
                className="accent-emerald-600"
              />
              注入上下文
            </label>
            <label className="inline-flex items-center gap-1.5 font-bold text-slate-700">
              <input
                type="checkbox"
                checked={state.autoCheck}
                onChange={(e) => onChange({ ...state, autoCheck: e.target.checked })}
                className="accent-emerald-600"
              />
              每轮自动检测达成
            </label>
            <label className="ml-auto inline-flex items-center gap-1 font-bold text-slate-600">
              <span>深度 @D</span>
              <select
                value={state.injectDepth}
                onChange={(e) => onChange({ ...state, injectDepth: Number(e.target.value) })}
                className="rounded-lg border border-emerald-200 bg-white px-1.5 py-0.5 text-[10px] font-mono text-emerald-700"
              >
                {[0, 1, 2, 3, 4, 5].map((d) => (
                  <option key={d} value={d}>{d}</option>
                ))}
              </select>
            </label>
          </div>

          <div className="space-y-1.5 rounded-2xl border border-slate-200 bg-slate-50/60 p-3">
            <input
              type="text"
              value={titleInput}
              onChange={(e) => setTitleInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey) {
                  e.preventDefault();
                  handleAdd();
                }
              }}
              placeholder="新增阶段目标（如：套出管家隐瞒的地下室钥匙去向）"
              className="w-full rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-[11px] font-medium text-slate-800 outline-none focus:border-emerald-400"
            />
            <div className="flex items-center gap-2">
              <input
                type="text"
                value={detailInput}
                onChange={(e) => setDetailInput(e.target.value)}
                placeholder="可选：达成判定条件或补充提示"
                className="flex-1 rounded-xl border border-slate-200 bg-white px-2.5 py-1 text-[10px] text-slate-600 outline-none focus:border-emerald-400"
              />
              <button
                type="button"
                disabled={!titleInput.trim() || state.items.length >= MAX_TAVERN_OBJECTIVES}
                onClick={handleAdd}
                className="inline-flex shrink-0 items-center gap-1 rounded-xl bg-emerald-600 px-3 py-1.5 text-[10.5px] font-black text-white hover:bg-emerald-700 disabled:opacity-45"
              >
                <Plus className="h-3.5 w-3.5" />
                添加目标
              </button>
            </div>
          </div>

          {state.items.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-slate-200 py-8 text-center text-[11px] text-slate-400">
              还没有设定剧情目标。添加后 AI 会持续围绕目标推进剧情，并在目标达成时自动打勾提醒。
            </div>
          ) : (
            <div className="space-y-2">
              {state.items.map((item) => {
                const badgeClass = item.status === 'completed'
                  ? 'border-emerald-200 bg-emerald-50/70 text-emerald-700'
                  : item.status === 'failed'
                    ? 'border-rose-200 bg-rose-50/70 text-rose-700'
                    : 'border-amber-200 bg-amber-50/50 text-amber-800';
                const statusLabel = item.status === 'completed' ? '已达成' : item.status === 'failed' ? '已失败' : '进行中';
                return (
                  <div key={item.id} className={`rounded-2xl border p-2.5 transition ${badgeClass}`}>
                    <div className="flex items-start justify-between gap-2">
                      <button
                        type="button"
                        onClick={() => cycleStatus(item.id)}
                        className="flex min-w-0 flex-1 items-start gap-2 text-left"
                        title="点击切换状态（进行中 → 已达成 → 已失败）"
                      >
                        <span className={`mt-0.5 inline-flex h-4 w-4 shrink-0 items-center justify-center rounded-full border text-[9px] font-black ${
                          item.status === 'completed'
                            ? 'border-emerald-500 bg-emerald-500 text-white'
                            : item.status === 'failed'
                              ? 'border-rose-400 bg-rose-400 text-white'
                              : 'border-amber-400 bg-white text-amber-600'
                        }`}>
                          {item.status === 'completed' ? '✓' : item.status === 'failed' ? '×' : '•'}
                        </span>
                        <div className="min-w-0">
                          <div className={`text-[11px] font-bold ${item.status === 'completed' ? 'line-through opacity-80' : ''}`}>
                            {item.title}
                          </div>
                          {item.detail && <div className="mt-0.5 text-[9.5px] opacity-80">{item.detail}</div>}
                        </div>
                      </button>
                      <div className="flex shrink-0 items-center gap-1">
                        <span className="rounded-full bg-white/80 px-2 py-0.5 text-[9px] font-black">{statusLabel}</span>
                        <button
                          type="button"
                          onClick={() => onChange({ ...state, items: state.items.filter((x) => x.id !== item.id) })}
                          aria-label={`删除目标 ${item.title}`}
                          className="rounded-lg p-1 text-slate-400 hover:bg-white hover:text-rose-500"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {completedCount > 0 && (
            <div className="flex justify-end pt-1">
              <button
                type="button"
                onClick={() => onChange({ ...state, items: state.items.filter((i) => i.status !== 'completed') })}
                className="text-[10px] font-bold text-slate-500 hover:text-rose-600"
              >
                清除已完成目标
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
  return typeof document !== 'undefined' ? createPortal(content, document.body) : content;
};


// ============================================================
// 15. AI 自动记忆书 & 世界书智能建条（Memory Books / WI Recommender）
// ============================================================

export interface TavernMemoryBookModalProps {
  open: boolean;
  charName: string;
  existingEntryCount: number;
  loading: boolean;
  error?: string | null;
  proposals: MemoryBookProposal[];
  onGenerate: () => void;
  onApply: (selected: MemoryBookProposal[]) => void;
  onClose: () => void;
}

export const TavernMemoryBookModal: React.FC<TavernMemoryBookModalProps> = ({
  open,
  charName,
  existingEntryCount,
  loading,
  error,
  proposals,
  onGenerate,
  onApply,
  onClose,
}) => {
  const [drafts, setDrafts] = useState<MemoryBookProposal[]>(proposals);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);

  useEffect(() => {
    setDrafts(proposals);
    setSelectedIds(proposals.map((p) => p.id));
  }, [proposals]);

  if (!open) return null;

  const selectedSet = new Set(selectedIds);
  const toggleSelect = (id: string) => {
    setSelectedIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };
  const updateDraft = (id: string, patch: Partial<MemoryBookProposal>) => {
    setDrafts((prev) => prev.map((item) => (item.id === id ? { ...item, ...patch } : item)));
  };

  const content = (
    <div
      className="fixed inset-0 z-[95] flex items-center justify-center bg-black/55 p-3 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        className="flex max-h-[88vh] w-full max-w-lg flex-col overflow-hidden rounded-3xl border border-violet-200 bg-white shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-violet-100 bg-violet-50/75 px-4 py-3">
          <div className="flex items-center gap-2">
            <Brain className="h-4 w-4 text-violet-600" />
            <div>
              <div className="text-xs font-black text-slate-800">AI 自动记忆书 · {charName}</div>
              <div className="text-[9.5px] text-slate-500">
                自动将近期剧情沉淀为可按关键词动态唤起的世界书词条（已有 {existingEntryCount} 条）
              </div>
            </div>
          </div>
          <button type="button" onClick={onClose} aria-label="关闭 AI 记忆书" className="rounded-xl p-1.5 text-slate-400 hover:bg-white hover:text-slate-700">
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="overflow-y-auto p-4 space-y-3" data-allow-scroll="true">
          <div className="flex items-center justify-between gap-2 rounded-2xl border border-violet-100 bg-violet-50/50 p-3">
            <p className="text-[10px] leading-relaxed text-slate-600">
              优先调用「辅助轻量模型」扫描最近剧情，提炼新登场人物、约定、地点、道具与关系转折。确认后再写入角色专属记忆书。
            </p>
            <button
              type="button"
              disabled={loading}
              onClick={onGenerate}
              className="inline-flex shrink-0 items-center gap-1 rounded-xl bg-violet-600 px-3 py-2 text-[10.5px] font-black text-white shadow-xs hover:bg-violet-700 disabled:opacity-50"
            >
              <Sparkles className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
              {loading ? '提炼中…' : 'AI 提炼词条'}
            </button>
          </div>

          {error && (
            <div className="rounded-2xl border border-rose-200 bg-rose-50 px-3 py-2 text-[10.5px] font-bold text-rose-700">
              {error}
            </div>
          )}

          {drafts.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-violet-200 py-8 text-center text-[11px] text-slate-400">
              {loading ? '正在分析近期剧情并抽取关键设定…' : '点击上方「AI 提炼词条」从当前剧情中自动建议记忆书词条。'}
            </div>
          ) : (
            <div className="space-y-2.5">
              {drafts.map((item) => {
                const checked = selectedSet.has(item.id);
                return (
                  <div
                    key={item.id}
                    className={`rounded-2xl border p-3 space-y-2 transition ${
                      checked ? 'border-violet-300 bg-violet-50/40' : 'border-slate-200 bg-white opacity-65'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <label className="flex items-center gap-2 min-w-0 flex-1">
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => toggleSelect(item.id)}
                          className="accent-violet-600"
                        />
                        <span className={`shrink-0 rounded-full px-2 py-0.5 text-[9px] font-black ${
                          item.action === 'update' ? 'bg-amber-100 text-amber-800' : 'bg-emerald-100 text-emerald-700'
                        }`}>
                          {item.action === 'update' ? '更新旧条' : '新增词条'}
                        </span>
                        <span className="shrink-0 rounded-full bg-violet-100 px-2 py-0.5 text-[9px] font-bold text-violet-700">
                          {MEMORY_BOOK_CATEGORY_LABELS[item.category]}
                        </span>
                      </label>
                      {item.reason && (
                        <span className="truncate text-[9px] text-slate-400 max-w-[160px]" title={item.reason}>
                          {item.reason}
                        </span>
                      )}
                    </div>
                    <input
                      type="text"
                      value={item.name}
                      onChange={(e) => updateDraft(item.id, { name: e.target.value })}
                      placeholder="词条标题"
                      className="w-full rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-[11px] font-bold text-slate-800 outline-none focus:border-violet-400"
                    />
                    <input
                      type="text"
                      value={item.keywords.join(', ')}
                      onChange={(e) => updateDraft(item.id, {
                        keywords: e.target.value.split(/[,，、;；]+/).map((s) => s.trim()).filter(Boolean),
                      })}
                      placeholder="触发关键词（逗号分隔）"
                      className="w-full rounded-xl border border-slate-200 bg-white px-2.5 py-1 text-[10px] font-mono text-slate-600 outline-none focus:border-violet-400"
                    />
                    <textarea
                      rows={3}
                      value={item.content}
                      onChange={(e) => updateDraft(item.id, { content: e.target.value })}
                      className="w-full rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-[10.5px] leading-relaxed text-slate-700 outline-none focus:border-violet-400"
                    />
                  </div>
                );
              })}
            </div>
          )}
        </div>

        <div className="flex items-center justify-between border-t border-violet-100 bg-slate-50/70 px-4 py-3">
          <span className="text-[10px] font-bold text-slate-500">
            已勾选 {selectedIds.length} / {drafts.length} 条
          </span>
          <div className="flex items-center gap-2">
            <button type="button" onClick={onClose} className="rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-[11px] font-bold text-slate-600">
              取消
            </button>
            <button
              type="button"
              disabled={selectedIds.length === 0 || loading}
              onClick={() => onApply(drafts.filter((d) => selectedSet.has(d.id)))}
              className="rounded-xl bg-violet-600 px-4 py-1.5 text-[11px] font-black text-white shadow-sm hover:bg-violet-700 disabled:opacity-45"
            >
              写入角色记忆书
            </button>
          </div>
        </div>
      </div>
    </div>
  );
  return typeof document !== 'undefined' ? createPortal(content, document.body) : content;
};


// ============================================================
// 16. 聊天内嵌式「快速采样与预设微调抽屉」（Quick Sampler Drawer）
// ============================================================

export interface TavernQuickSamplerDrawerProps {
  open: boolean;
  generationConfig: TavernGenerationConfig;
  jailbreakConfig: TavernJailbreakConfig;
  onSaveGeneration: (next: TavernGenerationConfig) => void;
  onSelectJailbreakPreset: (presetId: string) => void;
  onClose: () => void;
}

export const TavernQuickSamplerDrawer: React.FC<TavernQuickSamplerDrawerProps> = ({
  open,
  generationConfig,
  jailbreakConfig,
  onSaveGeneration,
  onSelectJailbreakPreset,
  onClose,
}) => {
  const [draft, setDraft] = useState<TavernGenerationConfig>(generationConfig);

  useEffect(() => {
    if (open) setDraft(generationConfig);
  }, [open, generationConfig]);

  if (!open) return null;

  const applyQuickMood = (temperature: number, topP: number) => {
    const next = { ...draft, temperature, topP };
    setDraft(next);
    onSaveGeneration(next);
  };

  const content = (
    <div
      className="fixed inset-0 z-[95] flex items-end sm:items-center justify-center bg-black/45 p-2 sm:p-3 backdrop-blur-xs"
      onClick={onClose}
    >
      <div
        className="w-full max-w-md overflow-hidden rounded-3xl border border-pink-200 bg-white shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-pink-100 bg-pink-50/70 px-4 py-3">
          <div className="flex items-center gap-2">
            <Sparkles className="h-4 w-4 text-pink-500" />
            <div>
              <div className="text-xs font-black text-slate-800">快速采样与预设微调</div>
              <div className="text-[9.5px] text-slate-500">无需退出对话，实时调节随机度、回复长度与破甲预设</div>
            </div>
          </div>
          <button type="button" onClick={onClose} aria-label="关闭快速采样抽屉" className="rounded-xl p-1.5 text-slate-400 hover:bg-white hover:text-slate-700">
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="p-4 space-y-3.5 max-h-[75vh] overflow-y-auto" data-allow-scroll="true">
          <div className="grid grid-cols-3 gap-1.5">
            <button
              type="button"
              onClick={() => applyQuickMood(0.4, 0.85)}
              className="rounded-xl border border-sky-200 bg-sky-50/75 px-2 py-1.5 text-[10px] font-black text-sky-800 hover:bg-sky-100"
            >
              🎯 精确推理 0.4
            </button>
            <button
              type="button"
              onClick={() => applyQuickMood(0.85, 0.92)}
              className="rounded-xl border border-pink-200 bg-pink-50/75 px-2 py-1.5 text-[10px] font-black text-pink-800 hover:bg-pink-100"
            >
              ⚖️ 平衡剧情 0.85
            </button>
            <button
              type="button"
              onClick={() => applyQuickMood(1.25, 0.96)}
              className="rounded-xl border border-amber-200 bg-amber-50/75 px-2 py-1.5 text-[10px] font-black text-amber-800 hover:bg-amber-100"
            >
              🔥 发散狂想 1.25
            </button>
          </div>

          <div className="space-y-1">
            <div className="flex items-center justify-between text-[10.5px] font-bold text-slate-700">
              <span>Temperature（随机创造力）</span>
              <span className="font-mono text-pink-600">{draft.temperature.toFixed(2)}</span>
            </div>
            <input
              type="range"
              min={0}
              max={2}
              step={0.05}
              value={draft.temperature}
              onChange={(e) => {
                const next = { ...draft, temperature: Number(e.target.value) };
                setDraft(next);
                onSaveGeneration(next);
              }}
              className="w-full"
            />
          </div>

          <div className="space-y-1">
            <div className="flex items-center justify-between text-[10.5px] font-bold text-slate-700">
              <span>Top-P（核采样范围）</span>
              <span className="font-mono text-pink-600">{draft.topP.toFixed(2)}</span>
            </div>
            <input
              type="range"
              min={0.1}
              max={1}
              step={0.02}
              value={draft.topP}
              onChange={(e) => {
                const next = { ...draft, topP: Number(e.target.value) };
                setDraft(next);
                onSaveGeneration(next);
              }}
              className="w-full"
            />
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            <label className="space-y-1 text-[10.5px] font-bold text-slate-700">
              <span>最大输出 Token</span>
              <input
                type="number"
                min={128}
                max={8192}
                step={128}
                value={draft.maxTokens || ''}
                onChange={(e) => {
                  const raw = e.target.value;
                  const parsed = Number(raw);
                  setDraft((prev) => ({ ...prev, maxTokens: raw === '' ? 0 : (Number.isFinite(parsed) ? parsed : prev.maxTokens) }));
                  if (Number.isFinite(parsed) && parsed >= 128 && parsed <= 8192) {
                    onSaveGeneration({ ...draft, maxTokens: Math.round(parsed) });
                  }
                }}
                onBlur={() => {
                  const val = Math.min(8192, Math.max(128, Math.round(Number(draft.maxTokens) || 2048)));
                  const next = { ...draft, maxTokens: val };
                  setDraft(next);
                  onSaveGeneration(next);
                }}
                className="w-full rounded-xl border border-slate-200 px-2.5 py-1.5 font-mono text-xs"
              />
            </label>
            <label className="space-y-1 text-[10.5px] font-bold text-slate-700">
              <span>携带历史轮数</span>
              <input
                type="number"
                min={4}
                max={200}
                step={2}
                value={draft.historyMessages || ''}
                onChange={(e) => {
                  const raw = e.target.value;
                  const parsed = Number(raw);
                  setDraft((prev) => ({ ...prev, historyMessages: raw === '' ? 0 : (Number.isFinite(parsed) ? parsed : prev.historyMessages) }));
                  if (Number.isFinite(parsed) && parsed >= 4 && parsed <= 200) {
                    onSaveGeneration({ ...draft, historyMessages: Math.round(parsed) });
                  }
                }}
                onBlur={() => {
                  const val = Math.min(200, Math.max(4, Math.round(Number(draft.historyMessages) || 30)));
                  const next = { ...draft, historyMessages: val };
                  setDraft(next);
                  onSaveGeneration(next);
                }}
                className="w-full rounded-xl border border-slate-200 px-2.5 py-1.5 font-mono text-xs"
              />
            </label>
          </div>

          {jailbreakConfig.presets.length > 0 && (
            <div className="space-y-1">
              <span className="block text-[10.5px] font-bold text-slate-700">当前破甲 / 编排预设</span>
              <select
                value={jailbreakConfig.enabled ? jailbreakConfig.activePresetId : ''}
                onChange={(e) => onSelectJailbreakPreset(e.target.value)}
                className="w-full rounded-xl border border-pink-200 bg-white px-2.5 py-1.5 text-xs font-bold text-slate-700 outline-none"
              >
                <option value="">（关闭破甲编排）</option>
                {jailbreakConfig.presets.map((p) => (
                  <option key={p.id} value={p.id}>{p.name}</option>
                ))}
              </select>
            </div>
          )}
        </div>
      </div>
    </div>
  );
  return typeof document !== 'undefined' ? createPortal(content, document.body) : content;
};


// ============================================================
// 17. 全局跨角色对话全文搜索引擎（Global Cross-Character Chat Search）
// ============================================================

export interface TavernGlobalSearchModalProps {
  open: boolean;
  onSelectHit: (hit: TavernGlobalChatHit) => void;
  onClose: () => void;
}

export const TavernGlobalSearchModal: React.FC<TavernGlobalSearchModalProps> = ({
  open,
  onSelectHit,
  onClose,
}) => {
  const [query, setQuery] = useState('');
  const [includeArchives, setIncludeArchives] = useState(true);
  const [loading, setLoading] = useState(false);
  const [hits, setHits] = useState<TavernGlobalChatHit[]>([]);
  const [searched, setSearched] = useState(false);

  const runSearch = async () => {
    const trimmed = query.trim();
    if (!trimmed) {
      setHits([]);
      setSearched(false);
      return;
    }
    setLoading(true);
    try {
      const res = await searchAcrossAllTavernChats(trimmed, { includeArchives, maxHits: 80 });
      setHits(res);
      setSearched(true);
    } finally {
      setLoading(false);
    }
  };

  if (!open) return null;

  const content = (
    <div
      className="fixed inset-0 z-[96] flex items-center justify-center bg-black/55 p-3 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        className="flex max-h-[86vh] w-full max-w-lg flex-col overflow-hidden rounded-3xl border border-indigo-200 bg-white shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-indigo-100 bg-indigo-50/75 px-4 py-3">
          <div>
            <div className="text-xs font-black text-slate-800">🔍 跨角色全局对话搜索</div>
            <div className="text-[9.5px] text-slate-500">
              跨全部角色卡的当前对话与历史存档，支持空格分隔多关键词 AND 精确检索
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="关闭跨角色搜索"
            className="rounded-xl p-1.5 text-slate-400 hover:bg-white hover:text-slate-700"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="border-b border-slate-100 p-3 space-y-2">
          <div className="flex gap-2">
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  void runSearch();
                }
              }}
              placeholder="输入关键词（空格分隔可同时匹配多个词，如：契约 咖啡馆）"
              className="flex-1 rounded-xl border border-indigo-200 bg-white px-3 py-2 text-xs text-slate-800 outline-none focus:border-indigo-400"
            />
            <button
              type="button"
              disabled={loading || !query.trim()}
              onClick={() => { void runSearch(); }}
              className="shrink-0 rounded-xl bg-indigo-600 px-3.5 py-2 text-xs font-black text-white shadow-xs hover:bg-indigo-700 disabled:opacity-45"
            >
              {loading ? '检索中…' : '搜索'}
            </button>
          </div>
          <div className="flex items-center justify-between text-[10px]">
            <label className="inline-flex items-center gap-1.5 font-bold text-slate-600 cursor-pointer">
              <input
                type="checkbox"
                checked={includeArchives}
                onChange={(e) => setIncludeArchives(e.target.checked)}
                className="accent-indigo-600"
              />
              <span>同时扫描所有历史存档与剧情分支</span>
            </label>
            {searched && (
              <span className="font-bold text-indigo-600">命中 {hits.length} 条记录</span>
            )}
          </div>
        </div>

        <div className="flex-1 overflow-y-auto p-3 space-y-2" data-allow-scroll="true">
          {!searched ? (
            <div className="rounded-2xl border border-dashed border-slate-200 py-10 text-center text-[11px] text-slate-400">
              输入台词片段、道具名或关键剧情，一键定位是哪张角色卡的哪一层对话。
            </div>
          ) : hits.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-slate-200 py-10 text-center text-[11px] text-slate-400">
              未在任何角色对话或存档中找到同时包含「{query.trim()}」的内容。
            </div>
          ) : (
            hits.map((hit) => (
              <button
                key={`${hit.cardId}-${hit.source}-${hit.archiveId || 'cur'}-${hit.messageId}-${hit.floorIndex}`}
                type="button"
                onClick={() => onSelectHit(hit)}
                className="w-full rounded-2xl border border-slate-200 bg-white p-2.5 text-left transition hover:border-indigo-300 hover:bg-indigo-50/40 active:scale-[0.99]"
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5 min-w-0">
                    <span className="truncate text-[11px] font-black text-slate-800">{hit.cardName}</span>
                    <span className={`shrink-0 rounded-full px-1.5 py-0.5 text-[8.5px] font-black ${
                      hit.source === 'current'
                        ? 'bg-emerald-100 text-emerald-700'
                        : 'bg-amber-100 text-amber-800'
                    }`}>
                      {hit.source === 'current' ? '当前线' : `存档·${hit.archiveTitle || '分支'}`}
                    </span>
                    <span className="shrink-0 rounded bg-slate-100 px-1.5 py-0.5 text-[8.5px] font-mono font-bold text-slate-500">
                      #{hit.floorIndex} · {hit.role === 'user' ? '玩家' : '角色'}
                    </span>
                  </div>
                  {hit.timestamp > 0 && (
                    <span className="shrink-0 text-[9px] font-mono text-slate-400">
                      {new Date(hit.timestamp).toLocaleDateString('zh-CN')}
                    </span>
                  )}
                </div>
                <p className="mt-1 text-[10.5px] leading-relaxed text-slate-600 line-clamp-2">
                  {hit.snippet}
                </p>
              </button>
            ))
          )}
        </div>
      </div>
    </div>
  );
  return typeof document !== 'undefined' ? createPortal(content, document.body) : content;
};


// ============================================================
// 18. ST `SillyTavern-Tracker` 剧情场景状态追踪面板
// ============================================================

export interface TavernSceneTrackerModalProps {
  open: boolean;
  charName: string;
  state: TavernSceneTrackerState;
  syncing?: boolean;
  onChange: (next: TavernSceneTrackerState) => void;
  onAiSync?: () => Promise<void> | void;
  onClose: () => void;
}

export const TavernSceneTrackerModal: React.FC<TavernSceneTrackerModalProps> = ({
  open,
  charName,
  state,
  syncing = false,
  onChange,
  onAiSync,
  onClose,
}) => {
  const [draft, setDraft] = useState<TavernSceneTrackerState>(state);
  useEffect(() => {
    if (open) setDraft(state);
  }, [open, state]);

  if (!open) return null;

  const updateField = <K extends keyof TavernSceneTrackerState>(key: K, val: TavernSceneTrackerState[K]) => {
    const next = { ...draft, [key]: val };
    setDraft(next);
    onChange(next);
  };

  const fields: Array<{ key: keyof TavernSceneTrackerState; label: string; placeholder: string }> = [
    { key: 'time', label: '🕒 当前时间', placeholder: '例如：深夜 23:40 / 秋日黄昏' },
    { key: 'location', label: '📍 所在地点', placeholder: '例如：旧图书馆二层靠窗角落' },
    { key: 'weather', label: '🌦️ 天气 / 氛围', placeholder: '例如：细雨绵绵，暖黄台灯微光' },
    { key: 'outfit', label: '👗 角色衣着外观', placeholder: `例如：${charName}穿着米色长风衣、微湿黑发` },
    { key: 'mood', label: '💭 当前情绪心境', placeholder: '例如：表面冷静克制，内心略有动摇' },
    { key: 'relationship', label: '💞 双方关系状态', placeholder: '例如：彼此试探中的秘密盟友' },
    { key: 'inventory', label: '🎒 关键道具 / 随身物', placeholder: '例如：银色钟楼钥匙、未拆封信件' },
    { key: 'notes', label: '📝 补充状态备忘', placeholder: '任何不希望 AI 遗忘或穿帮的细节…' },
  ];

  const content = (
    <div
      className="fixed inset-0 z-[96] flex items-center justify-center bg-black/55 p-3 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        className="flex max-h-[86vh] w-full max-w-lg flex-col overflow-hidden rounded-3xl border border-emerald-200 bg-white shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-emerald-100 bg-emerald-50/70 px-4 py-3">
          <div>
            <div className="text-xs font-black text-slate-800">📍 场景状态追踪（ST Tracker）· {charName}</div>
            <div className="text-[9.5px] text-slate-500">
              自动将时间、地点、衣着、心情与道具注入上下文 @D{draft.injectDepth}，彻底防止长对话穿帮
            </div>
          </div>
          <button type="button" onClick={onClose} aria-label="关闭场景状态追踪" className="rounded-xl p-1.5 text-slate-400 hover:bg-white hover:text-slate-700">
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-4 space-y-3" data-allow-scroll="true">
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-emerald-200/80 bg-emerald-50/40 p-2.5 text-[10px]">
            <label className="inline-flex items-center gap-1.5 font-black text-emerald-900 cursor-pointer">
              <input
                type="checkbox"
                checked={draft.enabled}
                onChange={(e) => updateField('enabled', e.target.checked)}
                className="accent-emerald-600"
              />
              <span>启用状态注入</span>
            </label>
            <label className="inline-flex items-center gap-1.5 font-bold text-slate-600">
              <span>注入深度 @D</span>
              <input
                type="number"
                min={0}
                max={8}
                value={draft.injectDepth}
                onChange={(e) => updateField('injectDepth', Math.min(8, Math.max(0, Number(e.target.value) || 0)))}
                className="w-12 rounded-lg border border-emerald-200 bg-white px-1.5 py-0.5 text-center font-mono text-[10px]"
              />
            </label>
            {onAiSync && (
              <button
                type="button"
                disabled={syncing}
                onClick={() => { void onAiSync(); }}
                className="inline-flex items-center gap-1 rounded-xl bg-emerald-600 px-2.5 py-1 text-[10px] font-black text-white shadow-xs hover:bg-emerald-700 disabled:opacity-50"
              >
                <Sparkles className={`h-3 w-3 ${syncing ? 'animate-spin' : ''}`} />
                {syncing ? '提取中…' : '✨ AI 从剧情自动同步'}
              </button>
            )}
          </div>

          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            {fields.map((f) => (
              <label key={f.key} className={`block text-[10px] font-bold text-slate-600 ${f.key === 'notes' || f.key === 'outfit' ? 'sm:col-span-2' : ''}`}>
                <span>{f.label}</span>
                <input
                  type="text"
                  value={String(draft[f.key] || '')}
                  onChange={(e) => updateField(f.key, e.target.value as never)}
                  placeholder={f.placeholder}
                  className="mt-1 w-full rounded-xl border border-slate-200 bg-slate-50/60 px-2.5 py-1.5 text-[11px] font-normal text-slate-800 outline-none focus:border-emerald-400 focus:bg-white"
                />
              </label>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
  return typeof document !== 'undefined' ? createPortal(content, document.body) : content;
};


// ============================================================
// 19. ST `Timelines` 长对话楼层时间轴快速导航抽屉
// ============================================================

export interface TavernTimelineModalProps {
  open: boolean;
  charName: string;
  messages: ReadonlyArray<{ id: string; role: string; content: string; timestamp?: number; emotion?: string; hiddenFromAi?: boolean }>;
  bookmarkedIds: ReadonlySet<string>;
  onLocate: (messageId: string) => void;
  onClose: () => void;
}

export const TavernTimelineModal: React.FC<TavernTimelineModalProps> = ({
  open,
  charName,
  messages,
  bookmarkedIds,
  onLocate,
  onClose,
}) => {
  const [filter, setFilter] = useState<'milestones' | 'all' | 'bookmarks'>('milestones');
  if (!open) return null;

  const items = messages
    .map((m, index) => ({
      ...m,
      floor: index,
      isBookmarked: bookmarkedIds.has(m.id),
      preview: immersiveBodyText(m.content || '').replace(/\s+/g, ' ').trim().slice(0, 96),
    }))
    .filter((item) => {
      if (filter === 'bookmarks') return item.isBookmarked;
      if (filter === 'milestones') {
        return item.floor === 0
          || item.floor === messages.length - 1
          || item.isBookmarked
          || item.floor % 5 === 0;
      }
      return true;
    });

  const content = (
    <div
      className="fixed inset-0 z-[96] flex items-center justify-center bg-black/55 p-3 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        className="flex max-h-[86vh] w-full max-w-lg flex-col overflow-hidden rounded-3xl border border-pink-200 bg-white shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-pink-100 bg-pink-50/70 px-4 py-3">
          <div>
            <div className="text-xs font-black text-slate-800">⏳ 剧情时间轴导航（ST Timelines）· {charName}</div>
            <div className="text-[9.5px] text-slate-500">
              当前共 {messages.length} 层楼 · 点击任意节点瞬间跳转到对应剧情位置
            </div>
          </div>
          <button type="button" onClick={onClose} aria-label="关闭剧情时间轴" className="rounded-xl p-1.5 text-slate-400 hover:bg-white hover:text-slate-700">
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex items-center gap-1.5 border-b border-slate-100 px-4 py-2 text-[10px]">
          {([
            ['milestones', '关键节点 (每5楼+收藏)'],
            ['all', `全部楼层 (${messages.length})`],
            ['bookmarks', `仅收藏 (${bookmarkedIds.size})`],
          ] as const).map(([mode, label]) => (
            <button
              key={mode}
              type="button"
              onClick={() => setFilter(mode)}
              className={`rounded-full px-2.5 py-1 font-bold transition ${
                filter === mode
                  ? 'bg-pink-500 text-white'
                  : 'border border-pink-100 bg-white text-slate-600 hover:bg-pink-50'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        <div className="flex-1 overflow-y-auto p-3 space-y-2" data-allow-scroll="true">
          {items.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-slate-200 py-8 text-center text-[11px] text-slate-400">
              当前筛选下没有可显示的楼层节点。
            </div>
          ) : (
            items.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  onLocate(item.id);
                  onClose();
                }}
                className="flex w-full items-start gap-2.5 rounded-2xl border border-slate-200 bg-white p-2.5 text-left transition hover:border-pink-300 hover:bg-pink-50/40"
              >
                <div className="flex shrink-0 flex-col items-center">
                  <span className={`rounded-lg px-1.5 py-0.5 font-mono text-[9.5px] font-black ${
                    item.isBookmarked
                      ? 'bg-amber-100 text-amber-800'
                      : item.role === 'user'
                        ? 'bg-sky-100 text-sky-700'
                        : 'bg-pink-100 text-pink-700'
                  }`}>
                    #{item.floor}
                  </span>
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center justify-between gap-2 text-[9.5px]">
                    <span className="font-black text-slate-700">
                      {item.role === 'user' ? '玩家' : charName}
                      {item.isBookmarked ? ' ⭐' : ''}
                      {item.hiddenFromAi ? ' · 已对AI隐藏' : ''}
                    </span>
                    {item.timestamp ? (
                      <span className="font-mono text-slate-400">
                        {new Date(item.timestamp).toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit' })}
                      </span>
                    ) : null}
                  </div>
                  <p className="mt-0.5 line-clamp-2 text-[10.5px] leading-relaxed text-slate-600">
                    {item.preview || '（空白消息）'}
                  </p>
                </div>
              </button>
            ))
          )}
        </div>
      </div>
    </div>
  );
  return typeof document !== 'undefined' ? createPortal(content, document.body) : content;
};

// ============================================================
// 20. ST `WorldInfo Recommender` (bmen25124): AI 从剧情提炼世界书词条
// ============================================================

export interface TavernWorldbookRecommenderModalProps {
  open: boolean;
  charName: string;
  books: TavernWorldbook[];
  recommendations: WorldbookRecommendedEntry[];
  loading: boolean;
  onGenerate: () => void | Promise<void>;
  onCommit: (targetBookId: string | null, selected: WorldbookRecommendedEntry[]) => void;
  onClose: () => void;
}

export const TavernWorldbookRecommenderModal: React.FC<TavernWorldbookRecommenderModalProps> = ({
  open,
  charName,
  books,
  recommendations,
  loading,
  onGenerate,
  onCommit,
  onClose,
}) => {
  const [targetBookId, setTargetBookId] = useState<string>(books[0]?.id || '__new__');
  const [selectedSet, setSelectedSet] = useState<Set<number>>(new Set());

  useEffect(() => {
    if (open) {
      setSelectedSet(new Set(recommendations.map((_, i) => i)));
      if (books.length > 0 && !books.some((b) => b.id === targetBookId)) {
        setTargetBookId(books[0].id);
      }
    }
  }, [open, recommendations, books, targetBookId]);

  if (!open) return null;

  const toggleIdx = (idx: number) => {
    setSelectedSet((prev) => {
      const next = new Set(prev);
      if (next.has(idx)) next.delete(idx);
      else next.add(idx);
      return next;
    });
  };

  const chosen = recommendations.filter((_, i) => selectedSet.has(i));

  const content = (
    <div
      className="fixed inset-0 z-[96] flex items-center justify-center bg-black/55 p-3 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        className="flex max-h-[86vh] w-full max-w-lg flex-col overflow-hidden rounded-3xl border border-indigo-200 bg-white shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-indigo-100 bg-indigo-50/70 px-4 py-3">
          <div>
            <div className="text-xs font-black text-slate-800">📖 AI 提炼世界书词条（ST WorldInfo Recommender）</div>
            <div className="text-[9.5px] text-slate-500">
              从与 {charName} 的近期剧情中自动抽取新人物、地点、道具与约定，勾选后一键写入世界书
            </div>
          </div>
          <button type="button" onClick={onClose} aria-label="关闭世界书提炼器" className="rounded-xl p-1.5 text-slate-400 hover:bg-white hover:text-slate-700">
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 px-4 py-2.5 text-[10px]">
          <label className="flex items-center gap-1.5 font-bold text-slate-600">
            <span>写入目标：</span>
            <select
              value={targetBookId}
              onChange={(e) => setTargetBookId(e.target.value)}
              className="rounded-lg border border-indigo-200 bg-white px-2 py-1 text-[10px] font-bold text-slate-800"
            >
              {books.map((b) => (
                <option key={b.id} value={b.id}>{b.name}（{b.entries.length}条）</option>
              ))}
              <option value="__new__">＋ 新建专属设定集（{charName} · 剧情沉淀）</option>
            </select>
          </label>
          <button
            type="button"
            disabled={loading}
            onClick={() => { void onGenerate(); }}
            className="inline-flex items-center gap-1 rounded-xl bg-indigo-600 px-3 py-1.5 text-[10px] font-black text-white shadow-xs hover:bg-indigo-700 disabled:opacity-50"
          >
            <Sparkles className={`h-3 w-3 ${loading ? 'animate-spin' : ''}`} />
            {loading ? '提炼中…' : recommendations.length > 0 ? '重新提炼' : '✨ 从近期剧情提炼'}
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-4 space-y-2.5" data-allow-scroll="true">
          {recommendations.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-indigo-200 bg-indigo-50/30 p-6 text-center text-[10.5px] text-slate-500">
              点击右上角「✨ 从近期剧情提炼」，AI 将自动归纳近期新出现的设定词条并生成触发关键词。
            </div>
          ) : (
            recommendations.map((rec, idx) => {
              const checked = selectedSet.has(idx);
              return (
                <label
                  key={`${rec.name}_${idx}`}
                  className={`block cursor-pointer rounded-2xl border p-3 transition ${
                    checked ? 'border-indigo-300 bg-indigo-50/40' : 'border-slate-200 bg-white opacity-60'
                  }`}
                >
                  <div className="flex items-start gap-2">
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() => toggleIdx(idx)}
                      className="mt-0.5 accent-indigo-600"
                    />
                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="text-[11px] font-black text-slate-800">{rec.name}</span>
                        {rec.keywords.map((kw) => (
                          <span key={kw} className="rounded-md bg-indigo-100 px-1.5 py-0.5 text-[8.5px] font-bold text-indigo-700">
                            {kw}
                          </span>
                        ))}
                      </div>
                      <p className="text-[10px] leading-relaxed text-slate-600">{rec.content}</p>
                    </div>
                  </div>
                </label>
              );
            })
          )}
        </div>

        <div className="flex items-center justify-between gap-2 border-t border-slate-100 bg-slate-50/70 px-4 py-2.5">
          <span className="text-[10px] font-bold text-slate-500">已勾选 {chosen.length} / {recommendations.length} 条</span>
          <button
            type="button"
            disabled={chosen.length === 0}
            onClick={() => onCommit(targetBookId === '__new__' ? null : targetBookId, chosen)}
            className="rounded-xl bg-gradient-to-r from-indigo-600 to-violet-600 px-4 py-1.5 text-[10.5px] font-black text-white shadow-sm disabled:opacity-40"
          >
            一键写入世界书 ({chosen.length})
          </button>
        </div>
      </div>
    </div>
  );
  return typeof document !== 'undefined' ? createPortal(content, document.body) : content;
};

// ============================================================
// 21. ST `QuickPersona` + `Persona Management Extended` 快捷切人设 & 临时身份补丁
// ============================================================

export interface TavernQuickPersonaModalProps {
  open: boolean;
  charName: string;
  presets: TavernPlayerPreset[];
  boundPresetId?: string;
  overlay: TavernPersonaOverlayState;
  onSelectBoundPreset: (presetId: string | undefined) => void;
  onChangeOverlay: (next: TavernPersonaOverlayState) => void;
  onClose: () => void;
}

export const TavernQuickPersonaModal: React.FC<TavernQuickPersonaModalProps> = ({
  open,
  charName,
  presets,
  boundPresetId,
  overlay,
  onSelectBoundPreset,
  onChangeOverlay,
  onClose,
}) => {
  const [draft, setDraft] = useState<TavernPersonaOverlayState>(overlay);

  useEffect(() => {
    if (open) setDraft(overlay);
  }, [open, overlay]);

  if (!open) return null;

  const commitOverlay = (next: TavernPersonaOverlayState) => {
    setDraft(next);
    onChangeOverlay(next);
  };

  const content = (
    <div
      className="fixed inset-0 z-[96] flex items-center justify-center bg-black/55 p-3 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        className="flex max-h-[86vh] w-full max-w-lg flex-col overflow-hidden rounded-3xl border border-pink-200 bg-white shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-pink-100 bg-pink-50/70 px-4 py-3">
          <div>
            <div className="text-xs font-black text-slate-800">🎭 快捷切换人设 & 临时场景身份补丁</div>
            <div className="text-[9.5px] text-slate-500">
              对话内无缝切换绑定人设，或为「{charName}」叠加不污染主档的临时伪装/状态设定
            </div>
          </div>
          <button type="button" onClick={onClose} aria-label="关闭快捷人设面板" className="rounded-xl p-1.5 text-slate-400 hover:bg-white hover:text-slate-700">
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-4 space-y-4" data-allow-scroll="true">
          <section className="space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-[10.5px] font-black text-slate-700">1. 对话专属人设锁定（ST QuickPersona）</span>
              {boundPresetId && (
                <button
                  type="button"
                  onClick={() => onSelectBoundPreset(undefined)}
                  className="text-[9.5px] font-bold text-pink-600 hover:underline"
                >
                  恢复跟随全局人设
                </button>
              )}
            </div>
            {presets.length === 0 ? (
              <p className="rounded-xl border border-dashed border-slate-200 p-3 text-[10px] text-slate-500">
                暂无保存的玩家人设，可在「角色/人设」页创建多套人设后回来一键切换。
              </p>
            ) : (
              <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
                {presets.map((preset) => {
                  const active = boundPresetId === preset.id;
                  return (
                    <button
                      key={preset.id}
                      type="button"
                      onClick={() => onSelectBoundPreset(active ? undefined : preset.id)}
                      className={`rounded-2xl border p-2.5 text-left transition ${
                        active
                          ? 'border-pink-400 bg-pink-50/80 shadow-xs'
                          : 'border-slate-200 bg-white hover:border-pink-200'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-1">
                        <span className="truncate text-[10.5px] font-black text-slate-800">{preset.name}</span>
                        <span className={`rounded px-1.5 py-0.5 text-[8.5px] font-black ${active ? 'bg-pink-500 text-white' : 'bg-slate-100 text-slate-500'}`}>
                          {active ? '已锁定' : '切换'}
                        </span>
                      </div>
                      {(preset.description || preset.prompt) && (
                        <p className="mt-1 line-clamp-2 text-[9px] text-slate-500">{preset.description || preset.prompt}</p>
                      )}
                    </button>
                  );
                })}
              </div>
            )}
          </section>

          <section className="space-y-2.5 rounded-2xl border border-amber-200/80 bg-amber-50/40 p-3">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[10.5px] font-black text-amber-900">2. 临时场景身份补丁（Persona Extended）</span>
              <label className="inline-flex items-center gap-1.5 text-[10px] font-black text-amber-800 cursor-pointer">
                <input
                  type="checkbox"
                  checked={draft.enabled}
                  onChange={(e) => commitOverlay({ ...draft, enabled: e.target.checked })}
                  className="accent-amber-600"
                />
                <span>本剧情生效</span>
              </label>
            </div>
            <input
              type="text"
              value={draft.tempAlias || ''}
              maxLength={40}
              onChange={(e) => commitOverlay({ ...draft, tempAlias: e.target.value, enabled: true })}
              placeholder="临时化名/称呼（可选，留空沿用原人设名）"
              className="w-full rounded-xl border border-amber-200 bg-white px-2.5 py-1.5 text-[11px] text-slate-800 outline-none focus:border-amber-400"
            />
            <textarea
              rows={3}
              value={draft.note}
              maxLength={MAX_PERSONA_OVERLAY_LENGTH}
              onChange={(e) => commitOverlay({ ...draft, note: e.target.value, enabled: Boolean(e.target.value.trim() || draft.tempAlias?.trim()) })}
              placeholder="例如：本幕中你伪装成夜间药剂师潜入钟楼，左手缠着绷带……（不修改主档人设）"
              className="w-full resize-y rounded-xl border border-amber-200 bg-white p-2.5 text-[11px] leading-relaxed text-slate-800 outline-none focus:border-amber-400"
            />
            <div className="flex flex-wrap gap-1.5">
              {BUILT_IN_PERSONA_OVERLAY_CHIPS.map((chip) => (
                <button
                  key={chip.id}
                  type="button"
                  onClick={() => {
                    const merged = [draft.note.trim(), chip.text].filter(Boolean).join('\n').slice(0, MAX_PERSONA_OVERLAY_LENGTH);
                    commitOverlay({ ...draft, note: merged, enabled: true });
                  }}
                  className="rounded-lg border border-amber-200 bg-white px-2 py-1 text-[9px] font-bold text-amber-800 hover:bg-amber-100"
                >
                  + {chip.label}
                </button>
              ))}
              {(draft.note || draft.tempAlias) && (
                <button
                  type="button"
                  onClick={() => commitOverlay({ enabled: false, tempAlias: '', note: '' })}
                  className="rounded-lg border border-rose-200 bg-rose-50 px-2 py-1 text-[9px] font-bold text-rose-600 hover:bg-rose-100"
                >
                  清空补丁
                </button>
              )}
            </div>
          </section>
        </div>
      </div>
    </div>
  );
  return typeof document !== 'undefined' ? createPortal(content, document.body) : content;
};

// ============================================================
// 22. ST `Repetition-Inspector` & `SloppySeconds` 防套话与复读体检面板
// ============================================================

export interface TavernSlopInspectorModalProps {
  open: boolean;
  charName: string;
  messages: ReadonlyArray<{ role: string; content: string; hiddenFromAi?: boolean }>;
  onApplyAntiSlopToAuthorNote: (ruleText: string) => void;
  onClose: () => void;
}

export const TavernSlopInspectorModal: React.FC<TavernSlopInspectorModalProps> = ({
  open,
  charName,
  messages,
  onApplyAntiSlopToAuthorNote,
  onClose,
}) => {
  const report = useMemo(
    () => (open ? inspectChatSlopAndRepetition(messages) : null),
    [open, messages],
  );
  if (!open || !report) return null;

  const scoreTone = report.healthScore >= 80
    ? 'border-emerald-200 bg-emerald-50 text-emerald-700'
    : report.healthScore >= 55
      ? 'border-amber-200 bg-amber-50 text-amber-800'
      : 'border-rose-200 bg-rose-50 text-rose-700';

  const content = (
    <div
      className="fixed inset-0 z-[96] flex items-center justify-center bg-black/55 p-3 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        className="flex max-h-[86vh] w-full max-w-lg flex-col overflow-hidden rounded-3xl border border-amber-200 bg-white shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-amber-100 bg-amber-50/70 px-4 py-3">
          <div>
            <div className="text-xs font-black text-slate-800">🛡️ AI 防套话与复读体检（ST Repetition-Inspector）</div>
            <div className="text-[9.5px] text-slate-500">
              扫描「{charName}」最近 {report.totalAiMessages} 条 AI 回复中的高频八股文与跨回合复读短语
            </div>
          </div>
          <button type="button" onClick={onClose} aria-label="关闭防套话体检" className="rounded-xl p-1.5 text-slate-400 hover:bg-white hover:text-slate-700">
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-4 space-y-3" data-allow-scroll="true">
          <div className={`flex items-center justify-between rounded-2xl border px-3.5 py-2.5 ${scoreTone}`}>
            <div>
              <div className="text-[10px] font-bold opacity-80">当前文风自然度评分</div>
              <div className="text-lg font-black">{report.healthScore} / 100</div>
            </div>
            <div className="text-right text-[9.5px] font-bold">
              <div>命中套话：{report.clicheHits.length} 类</div>
              <div>跨轮复读：{report.repeatedPhrases.length} 组</div>
            </div>
          </div>

          <section className="space-y-1.5">
            <h4 className="text-[10.5px] font-black text-slate-700">高频 AI 套话命中</h4>
            {report.clicheHits.length === 0 ? (
              <p className="rounded-xl border border-emerald-100 bg-emerald-50/50 px-3 py-2 text-[10px] text-emerald-700">
                太棒了！近期 AI 回复中未检测到常见中英文 AI 套话。
              </p>
            ) : (
              <div className="flex flex-wrap gap-1.5">
                {report.clicheHits.map((hit) => (
                  <span key={hit.phrase} className="rounded-xl border border-rose-200 bg-rose-50 px-2 py-1 text-[10px] font-bold text-rose-700">
                    「{hit.phrase}」 ×{hit.count}
                  </span>
                ))}
              </div>
            )}
          </section>

          <section className="space-y-1.5">
            <h4 className="text-[10.5px] font-black text-slate-700">跨回合微复读短语</h4>
            {report.repeatedPhrases.length === 0 ? (
              <p className="rounded-xl border border-slate-100 bg-slate-50 px-3 py-2 text-[10px] text-slate-500">
                暂无明显跨回合重复句式。
              </p>
            ) : (
              <div className="flex flex-wrap gap-1.5">
                {report.repeatedPhrases.map((hit) => (
                  <span key={hit.phrase} className="rounded-xl border border-amber-200 bg-amber-50 px-2 py-1 text-[10px] font-bold text-amber-800">
                    {hit.phrase}（{hit.count}轮）
                  </span>
                ))}
              </div>
            )}
          </section>

          {report.suggestedAntiSlopRule && (
            <section className="space-y-2 rounded-2xl border border-indigo-200 bg-indigo-50/50 p-3">
              <div className="text-[10px] font-black text-indigo-900">💡 建议防复读负向约束</div>
              <p className="text-[10px] leading-relaxed text-slate-700">{report.suggestedAntiSlopRule}</p>
              <button
                type="button"
                onClick={() => {
                  onApplyAntiSlopToAuthorNote(report.suggestedAntiSlopRule);
                  onClose();
                }}
                className="w-full rounded-xl bg-indigo-600 py-2 text-[10.5px] font-black text-white shadow-xs hover:bg-indigo-700"
              >
                ✨ 一键追加到作者注释（立即生效）
              </button>
            </section>
          )}
        </div>
      </div>
    </div>
  );
  return typeof document !== 'undefined' ? createPortal(content, document.body) : content;
};

// ============================================================
// 23. ST `Rewrite / ProsePolisher` 单条 AI 回复无损润色改写弹窗
// ============================================================

export interface TavernRewriteMessageModalProps {
  open: boolean;
  charName: string;
  originalContent: string;
  loading: boolean;
  onRunRewrite: (style: TavernRewriteStyle, customInstruction?: string) => void | Promise<void>;
  onClose: () => void;
}

export const TavernRewriteMessageModal: React.FC<TavernRewriteMessageModalProps> = ({
  open,
  charName,
  originalContent,
  loading,
  onRunRewrite,
  onClose,
}) => {
  const [style, setStyle] = useState<TavernRewriteStyle>('polish');
  const [customInstruction, setCustomInstruction] = useState('');

  if (!open) return null;

  const content = (
    <div
      className="fixed inset-0 z-[96] flex items-center justify-center bg-black/55 p-3 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        className="flex max-h-[86vh] w-full max-w-lg flex-col overflow-hidden rounded-3xl border border-violet-200 bg-white shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-violet-100 bg-violet-50/70 px-4 py-3">
          <div>
            <div className="text-xs font-black text-slate-800">🪄 无损润色与文风改写（ST ProsePolisher）</div>
            <div className="text-[9.5px] text-slate-500">
              保留「{charName}」原剧情走向并生成新候选 (Swipe)，随时可左右切回原版
            </div>
          </div>
          <button type="button" onClick={onClose} aria-label="关闭润色改写" className="rounded-xl p-1.5 text-slate-400 hover:bg-white hover:text-slate-700">
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-4 space-y-3" data-allow-scroll="true">
          <div className="rounded-2xl border border-slate-200 bg-slate-50/80 p-2.5 text-[10px] leading-relaxed text-slate-600 line-clamp-4">
            {immersiveBodyText(originalContent).trim() || originalContent}
          </div>

          <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
            {TAVERN_REWRITE_STYLE_PRESETS.map((preset) => (
              <button
                key={preset.id}
                type="button"
                onClick={() => setStyle(preset.id)}
                className={`rounded-2xl border p-2.5 text-left transition ${
                  style === preset.id
                    ? 'border-violet-400 bg-violet-50 shadow-xs'
                    : 'border-slate-200 bg-white hover:border-violet-200'
                }`}
              >
                <div className="text-[10.5px] font-black text-slate-800">{preset.label}</div>
                <p className="mt-0.5 text-[9px] leading-snug text-slate-500">{preset.desc}</p>
              </button>
            ))}
          </div>

          <div>
            <label className="block text-[10px] font-black text-slate-700">自定义改写要求（选填，填写后自动按自定义执行）</label>
            <textarea
              rows={2}
              value={customInstruction}
              onChange={(e) => {
                setCustomInstruction(e.target.value);
                if (e.target.value.trim()) setStyle('custom');
              }}
              placeholder="例如：改成更冷淡克制的口吻；去掉最后一段心理总结；多描写窗外雨声……"
              className="mt-1 w-full resize-y rounded-xl border border-violet-200 bg-white p-2.5 text-[11px] text-slate-800 outline-none focus:border-violet-400"
            />
          </div>
        </div>

        <div className="flex items-center justify-end gap-2 border-t border-slate-100 bg-slate-50/70 px-4 py-2.5">
          <button type="button" onClick={onClose} className="rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-[10px] font-bold text-slate-600">
            取消
          </button>
          <button
            type="button"
            disabled={loading}
            onClick={() => { void onRunRewrite(customInstruction.trim() ? 'custom' : style, customInstruction.trim() || undefined); }}
            className="inline-flex items-center gap-1 rounded-xl bg-gradient-to-r from-violet-600 to-pink-600 px-4 py-1.5 text-[10.5px] font-black text-white shadow-sm disabled:opacity-50"
          >
            <Sparkles className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
            {loading ? '润色生成中…' : '生成润色新候选'}
          </button>
        </div>
      </div>
    </div>
  );
  return typeof document !== 'undefined' ? createPortal(content, document.body) : content;
};

// ============================================================
// 24. ST `NovelMode` 全屏纯享沉浸小说阅读器模式
// ============================================================

export interface TavernNovelReaderModalProps {
  open: boolean;
  charName: string;
  userName: string;
  messages: ReadonlyArray<{ id: string; role: string; content: string; hiddenFromAi?: boolean; timestamp?: number }>;
  onExportStory?: (format: 'markdown' | 'html' | 'txt') => void;
  onClose: () => void;
}

export const TavernNovelReaderModal: React.FC<TavernNovelReaderModalProps> = ({
  open,
  charName,
  userName,
  messages,
  onExportStory,
  onClose,
}) => {
  const [theme, setTheme] = useState<'paper' | 'sepia' | 'night'>('sepia');
  const [fontSize, setFontSize] = useState<number>(16);
  const [scrollPct, setScrollPct] = useState<number>(0);

  const visibleEntries = useMemo(() => (
    messages
      .filter((m) => !m.hiddenFromAi && (m.role === 'user' || m.role === 'assistant'))
      .map((m, idx) => ({
        id: m.id,
        floor: idx + 1,
        speaker: m.role === 'user' ? userName : charName,
        isUser: m.role === 'user',
        text: immersiveBodyText(m.content).trim(),
      }))
      .filter((item) => item.text.length > 0)
  ), [messages, charName, userName]);

  if (!open) return null;

  const themeClass = theme === 'night'
    ? 'bg-[#141218] text-[#e5e0ec] border-white/10'
    : theme === 'sepia'
      ? 'bg-[#f8f2e4] text-[#352b1f] border-[#e6d8be]'
      : 'bg-[#ffffff] text-[#1e293b] border-slate-200';

  const content = (
    <div className="fixed inset-0 z-[97] flex flex-col bg-black/70 backdrop-blur-sm">
      <div className={`mx-auto flex h-full w-full max-w-3xl flex-col border-x shadow-2xl ${themeClass}`}>
        <header className="flex flex-wrap items-center justify-between gap-2 border-b border-current/10 px-4 py-2.5">
          <div className="min-w-0">
            <div className="truncate text-xs font-black">📖 《{charName}》 · 纯享小说阅读器（{visibleEntries.length} 幕 · 已读 {scrollPct}%）</div>
          </div>
          <div className="flex flex-wrap items-center gap-1.5 text-[10px]">
            {([['paper', '宣纸'], ['sepia', '护眼'], ['night', '深夜']] as const).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => setTheme(key)}
                className={`rounded-lg border px-2 py-0.5 font-bold ${theme === key ? 'border-pink-500 bg-pink-500 text-white' : 'border-current/20 opacity-75 hover:opacity-100'}`}
              >
                {label}
              </button>
            ))}
            <button
              type="button"
              onClick={() => setFontSize((s) => Math.max(13, s - 1))}
              className="rounded-lg border border-current/20 px-1.5 py-0.5 font-bold"
            >
              A-
            </button>
            <span className="font-mono text-[9.5px] opacity-75">{fontSize}px</span>
            <button
              type="button"
              onClick={() => setFontSize((s) => Math.min(22, s + 1))}
              className="rounded-lg border border-current/20 px-1.5 py-0.5 font-bold"
            >
              A+
            </button>
            {onExportStory && (
              <button
                type="button"
                onClick={() => onExportStory('html')}
                className="rounded-lg border border-current/20 px-2 py-0.5 font-bold hover:opacity-100"
              >
                导出电子书
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label="退出小说阅读器"
              className="rounded-xl border border-current/20 p-1 hover:opacity-100"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </header>

        <div
          className="flex-1 overflow-y-auto px-5 py-6 sm:px-10"
          data-allow-scroll="true"
          onScroll={(e) => {
            const el = e.currentTarget;
            const max = Math.max(1, el.scrollHeight - el.clientHeight);
            setScrollPct(Math.min(100, Math.round((el.scrollTop / max) * 100)));
          }}
        >
          {visibleEntries.length === 0 ? (
            <p className="py-12 text-center text-sm opacity-60">当前对话还没有可阅读的正文内容。</p>
          ) : (
            <article className="mx-auto max-w-2xl space-y-6" style={{ fontSize: `${fontSize}px`, lineHeight: 1.9 }}>
              {visibleEntries.map((entry) => (
                <section key={entry.id} className="space-y-1.5">
                  <div className="flex items-center gap-2 text-[11px] font-bold opacity-55">
                    <span>{entry.speaker}</span>
                    <span>·</span>
                    <span>第 {entry.floor} 幕</span>
                  </div>
                  <div className="whitespace-pre-wrap break-words indent-[2em]">
                    {entry.text}
                  </div>
                </section>
              ))}
            </article>
          )}
        </div>
      </div>
    </div>
  );
  return typeof document !== 'undefined' ? createPortal(content, document.body) : content;
};

// ============================================================
// 25. ST `Qvink MessageSummarize` 分段剧情章回折叠压缩弹窗
// ============================================================

export interface TavernChapterCollapseModalProps {
  open: boolean;
  charName: string;
  totalMessages: number;
  loading: boolean;
  onRunCollapse: (startFloor: number, endFloor: number, hideOriginals: boolean) => void | Promise<void>;
  onClose: () => void;
}

export const TavernChapterCollapseModal: React.FC<TavernChapterCollapseModalProps> = ({
  open,
  charName,
  totalMessages,
  loading,
  onRunCollapse,
  onClose,
}) => {
  const [startFloor, setStartFloor] = useState(1);
  const [endFloor, setEndFloor] = useState(Math.max(1, Math.min(20, totalMessages)));
  const [hideOriginals, setHideOriginals] = useState(true);

  useEffect(() => {
    if (open) {
      setStartFloor(1);
      setEndFloor(Math.max(1, Math.min(20, totalMessages)));
    }
  }, [open, totalMessages]);

  if (!open) return null;

  const validRange = totalMessages > 0 && startFloor >= 1 && endFloor >= startFloor && endFloor <= totalMessages;

  const content = (
    <div
      className="fixed inset-0 z-[96] flex items-center justify-center bg-black/55 p-3 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        className="flex max-h-[84vh] w-full max-w-md flex-col overflow-hidden rounded-3xl border border-indigo-200 bg-white shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-indigo-100 bg-indigo-50/70 px-4 py-3">
          <div>
            <div className="text-xs font-black text-slate-800">📦 分段剧情章回折叠（ST Qvink）</div>
            <div className="text-[9.5px] text-slate-500">
              将「{charName}」指定楼层区间浓缩为章回摘要，并可选对 AI 隐藏原文以释放海量上下文
            </div>
          </div>
          <button type="button" onClick={onClose} aria-label="关闭章回折叠" className="rounded-xl p-1.5 text-slate-400 hover:bg-white hover:text-slate-700">
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="space-y-3 p-4 text-[10.5px]">
          <div className="grid grid-cols-2 gap-2.5">
            <label className="font-bold text-slate-600">
              起始楼层（共 {totalMessages} 楼）
              <input
                type="number"
                min={1}
                max={Math.max(1, totalMessages)}
                value={startFloor}
                onChange={(e) => setStartFloor(Math.max(1, Number(e.target.value) || 1))}
                className="mt-1 w-full rounded-xl border border-indigo-200 bg-white px-2.5 py-1.5 font-mono text-xs text-slate-800"
              />
            </label>
            <label className="font-bold text-slate-600">
              结束楼层
              <input
                type="number"
                min={startFloor}
                max={Math.max(1, totalMessages)}
                value={endFloor}
                onChange={(e) => setEndFloor(Math.max(startFloor, Math.min(totalMessages, Number(e.target.value) || startFloor)))}
                className="mt-1 w-full rounded-xl border border-indigo-200 bg-white px-2.5 py-1.5 font-mono text-xs text-slate-800"
              />
            </label>
          </div>

          <label className="flex items-start gap-2 rounded-2xl border border-indigo-100 bg-indigo-50/50 p-2.5 text-[10px] font-bold text-indigo-900 cursor-pointer">
            <input
              type="checkbox"
              checked={hideOriginals}
              onChange={(e) => setHideOriginals(e.target.checked)}
              className="mt-0.5 accent-indigo-600"
            />
            <span>折叠后对 AI 隐藏 #{startFloor}–#{endFloor} 原文（界面仍可完整回看，随时可用 /unhide 恢复）</span>
          </label>
        </div>

        <div className="flex items-center justify-end gap-2 border-t border-slate-100 bg-slate-50/70 px-4 py-2.5">
          <button type="button" onClick={onClose} className="rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-[10px] font-bold text-slate-600">
            取消
          </button>
          <button
            type="button"
            disabled={!validRange || loading}
            onClick={() => { void onRunCollapse(startFloor, endFloor, hideOriginals); }}
            className="inline-flex items-center gap-1 rounded-xl bg-indigo-600 px-4 py-1.5 text-[10.5px] font-black text-white shadow-sm hover:bg-indigo-700 disabled:opacity-40"
          >
            <Sparkles className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
            {loading ? '浓缩总结中…' : `生成 #${startFloor}–#${endFloor} 章回摘要`}
          </button>
        </div>
      </div>
    </div>
  );
  return typeof document !== 'undefined' ? createPortal(content, document.body) : content;
};

// ============================================================
// 26. 聊天内角色档案速查卡 & Markdown 设定集说明书导出 (/bio)
// ============================================================

export interface TavernCharacterBioModalProps {
  open: boolean;
  card: TavernCharacterCard;
  onClose: () => void;
}

export const TavernCharacterBioModal: React.FC<TavernCharacterBioModalProps> = ({
  open,
  card,
  onClose,
}) => {
  const audit = useMemo(() => (open ? auditTavernCharacterCard(card) : null), [open, card]);
  if (!open || !audit) return null;

  const handleExportMd = () => {
    const md = exportTavernCardAsMarkdownSheet(card);
    const blob = new Blob([md], { type: 'text/markdown;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${(card.name || 'character').replace(/[\\/:*?"<>|\s]+/g, '_')}_dossier.md`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const content = (
    <div
      className="fixed inset-0 z-[96] flex items-center justify-center bg-black/55 p-3 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        className="flex max-h-[86vh] w-full max-w-lg flex-col overflow-hidden rounded-3xl border border-pink-200 bg-white shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-pink-100 bg-pink-50/70 px-4 py-3">
          <div>
            <div className="text-xs font-black text-slate-800">🪪 {card.nickname ? `${card.name}（${card.nickname}）` : card.name} · 角色设定速查</div>
            <div className="text-[9.5px] text-slate-500">
              常驻 ~{audit.permanentTokens} tok · 健康评分 {audit.score}/100 · 内置世界书 {card.worldBookEntries?.length || 0} 条
            </div>
          </div>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={handleExportMd}
              className="inline-flex items-center gap-1 rounded-xl border border-pink-200 bg-white px-2.5 py-1 text-[9.5px] font-black text-pink-700 hover:bg-pink-50"
            >
              <Download className="h-3 w-3" />
              导出 .md
            </button>
            <button type="button" onClick={onClose} aria-label="关闭角色速查" className="rounded-xl p-1.5 text-slate-400 hover:bg-white hover:text-slate-700">
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto p-4 space-y-3 text-[10.5px]" data-allow-scroll="true">
          {card.tags && card.tags.length > 0 && (
            <div className="flex flex-wrap gap-1">
              {card.tags.map((t) => (
                <span key={t} className="rounded-full bg-pink-100 px-2 py-0.5 text-[9px] font-bold text-pink-700">
                  #{t}
                </span>
              ))}
            </div>
          )}
          {card.description && (
            <section className="rounded-2xl border border-slate-100 bg-slate-50/70 p-3">
              <h4 className="mb-1 text-[10px] font-black text-slate-700">角色描述</h4>
              <p className="whitespace-pre-wrap leading-relaxed text-slate-600">{card.description}</p>
            </section>
          )}
          {card.personality && (
            <section className="rounded-2xl border border-slate-100 bg-slate-50/70 p-3">
              <h4 className="mb-1 text-[10px] font-black text-slate-700">性格设定</h4>
              <p className="whitespace-pre-wrap leading-relaxed text-slate-600">{card.personality}</p>
            </section>
          )}
          {card.scenario && (
            <section className="rounded-2xl border border-slate-100 bg-slate-50/70 p-3">
              <h4 className="mb-1 text-[10px] font-black text-slate-700">世界与场景</h4>
              <p className="whitespace-pre-wrap leading-relaxed text-slate-600">{card.scenario}</p>
            </section>
          )}
        </div>
      </div>
    </div>
  );
  return typeof document !== 'undefined' ? createPortal(content, document.body) : content;
};

// ============================================================
// 27. ST `Extension-Dice` 可视化 D&D 多面骰盘（优势/劣势 + 历史记录）
// ============================================================

export interface TavernDiceTrayModalProps {
  open: boolean;
  onSendRollToChat: (formattedText: string, asSystemNote: boolean) => void;
  onClose: () => void;
}

export const TavernDiceTrayModal: React.FC<TavernDiceTrayModalProps> = ({
  open,
  onSendRollToChat,
  onClose,
}) => {
  const [sides, setSides] = useState<number>(20);
  const [count, setCount] = useState<number>(1);
  const [modifier, setModifier] = useState<number>(0);
  const [mode, setMode] = useState<TavernDiceRollMode>('normal');
  const [label, setLabel] = useState<string>('');
  const [history, setHistory] = useState<TavernDiceRollRecord[]>([]);

  if (!open) return null;

  const latest = history[0] || null;
  const doRoll = (overrideSides?: number) => {
    const rec = rollTavernDiceTray({
      sides: overrideSides ?? sides,
      count,
      modifier,
      mode,
      label,
    });
    if (overrideSides) setSides(overrideSides);
    setHistory((prev) => [rec, ...prev].slice(0, 12));
  };

  const content = (
    <div
      className="fixed inset-0 z-[96] flex items-center justify-center bg-black/55 p-3 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        className="flex max-h-[86vh] w-full max-w-md flex-col overflow-hidden rounded-3xl border border-violet-200 bg-white shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-violet-100 bg-violet-50/70 px-4 py-3">
          <div>
            <div className="text-xs font-black text-slate-800">🎲 可视化跑团骰盘（ST Extension-Dice）</div>
            <div className="text-[9.5px] text-slate-500">支持 d4–d100、修正值、D&amp;D 5e 优势/劣势检定与大成功判定</div>
          </div>
          <button type="button" onClick={onClose} aria-label="关闭跑团骰盘" className="rounded-xl p-1.5 text-slate-400 hover:bg-white hover:text-slate-700">
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-4 space-y-3" data-allow-scroll="true">
          <div className="grid grid-cols-4 gap-1.5 sm:grid-cols-7">
            {TAVERN_DICE_SIDES.map((s) => (
              <button
                key={s}
                type="button"
                onClick={() => doRoll(s)}
                className={`rounded-xl border py-2 text-center font-mono text-[11px] font-black transition active:scale-95 ${
                  sides === s
                    ? 'border-violet-500 bg-violet-600 text-white shadow-sm'
                    : 'border-violet-200 bg-violet-50/60 text-violet-800 hover:bg-violet-100'
                }`}
              >
                d{s}
              </button>
            ))}
          </div>

          <div className="grid grid-cols-3 gap-2 text-[10px]">
            <label className="font-bold text-slate-600">
              颗数
              <input
                type="number"
                min={1}
                max={20}
                disabled={mode !== 'normal'}
                value={mode === 'normal' ? count : 2}
                onChange={(e) => setCount(Math.min(20, Math.max(1, Number(e.target.value) || 1)))}
                className="mt-0.5 w-full rounded-xl border border-slate-200 bg-white px-2 py-1 font-mono text-xs disabled:opacity-50"
              />
            </label>
            <label className="font-bold text-slate-600">
              修正值 (+/-)
              <input
                type="number"
                min={-99}
                max={99}
                value={modifier}
                onChange={(e) => setModifier(Number(e.target.value) || 0)}
                className="mt-0.5 w-full rounded-xl border border-slate-200 bg-white px-2 py-1 font-mono text-xs"
              />
            </label>
            <label className="font-bold text-slate-600">
              检定模式
              <select
                value={mode}
                onChange={(e) => setMode(e.target.value as TavernDiceRollMode)}
                className="mt-0.5 w-full rounded-xl border border-slate-200 bg-white px-1.5 py-1 text-[10.5px] font-bold"
              >
                <option value="normal">普通</option>
                <option value="advantage">优势 (高)</option>
                <option value="disadvantage">劣势 (低)</option>
              </select>
            </label>
          </div>

          <div className="flex gap-1.5">
            <input
              type="text"
              value={label}
              maxLength={40}
              onChange={(e) => setLabel(e.target.value)}
              placeholder="检定项名称（如：察觉检定 / 魅力游说 / 敏捷豁免）"
              className="min-w-0 flex-1 rounded-xl border border-violet-200 bg-white px-2.5 py-1.5 text-[11px] outline-none focus:border-violet-400"
            />
            <button
              type="button"
              onClick={() => doRoll()}
              className="shrink-0 rounded-xl bg-gradient-to-r from-violet-600 to-indigo-600 px-3.5 py-1.5 text-[11px] font-black text-white shadow-sm active:scale-95"
            >
              掷骰！
            </button>
          </div>

          {latest && (
            <div className={`rounded-2xl border p-3 text-center space-y-2 ${
              latest.crit === 'nat_max'
                ? 'border-emerald-300 bg-emerald-50'
                : latest.crit === 'nat_one'
                  ? 'border-rose-300 bg-rose-50'
                  : 'border-violet-200 bg-violet-50/50'
            }`}>
              <div className="font-mono text-3xl font-black text-slate-900">{latest.total}</div>
              <div className="text-[10.5px] font-bold text-slate-700">{formatDiceRollForChat(latest)}</div>
              <div className="grid grid-cols-2 gap-1.5 pt-1">
                <button
                  type="button"
                  onClick={() => {
                    onSendRollToChat(formatDiceRollForChat(latest), true);
                    onClose();
                  }}
                  className="rounded-xl border border-violet-300 bg-white py-1.5 text-[10px] font-black text-violet-700 hover:bg-violet-50"
                >
                  记入旁白注记
                </button>
                <button
                  type="button"
                  onClick={() => {
                    onSendRollToChat(formatDiceRollForChat(latest), false);
                    onClose();
                  }}
                  className="rounded-xl bg-violet-600 py-1.5 text-[10px] font-black text-white hover:bg-violet-700"
                >
                  直接发给 AI 判果
                </button>
              </div>
            </div>
          )}

          {history.length > 1 && (
            <div className="space-y-1">
              <div className="text-[9.5px] font-black text-slate-500">本次掷骰历史</div>
              <div className="max-h-28 space-y-1 overflow-y-auto">
                {history.slice(1).map((rec) => (
                  <div key={rec.id} className="rounded-xl border border-slate-100 bg-slate-50 px-2.5 py-1 text-[9.5px] text-slate-600">
                    {formatDiceRollForChat(rec)}
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
  return typeof document !== 'undefined' ? createPortal(content, document.body) : content;
};

// ============================================================
// 28. 精美台词金句海报卡片生成器（纯离线 SVG / PNG 导出）
// ============================================================

export interface TavernQuoteCardModalProps {
  open: boolean;
  charName: string;
  initialQuote: string;
  floor?: number;
  onClose: () => void;
}

export const TavernQuoteCardModal: React.FC<TavernQuoteCardModalProps> = ({
  open,
  charName,
  initialQuote,
  floor,
  onClose,
}) => {
  const [quote, setQuote] = useState(() => extractBestQuoteSnippet(initialQuote));
  const [theme, setTheme] = useState<TavernQuoteCardTheme>('velvet_night');

  useEffect(() => {
    if (open) setQuote(extractBestQuoteSnippet(initialQuote));
  }, [open, initialQuote]);

  if (!open) return null;

  const previewUrl = buildTavernQuoteCardSvgDataUrl({ charName, quote, floor, theme });

  const handleDownloadPng = async () => {
    const svgText = buildTavernQuoteCardSvg({ charName, quote, floor, theme });
    const safeName = `${(charName || 'tavern').replace(/[\\/:*?"<>|\s]+/g, '_')}_quote`;
    try {
      const img = new Image();
      const svgBlob = new Blob([svgText], { type: 'image/svg+xml;charset=utf-8' });
      const svgUrl = URL.createObjectURL(svgBlob);
      try {
        await new Promise<void>((resolve, reject) => {
          img.onload = () => resolve();
          img.onerror = () => reject(new Error('SVG 渲染失败'));
          img.src = svgUrl;
        });
        const canvas = document.createElement('canvas');
        canvas.width = 1080;
        canvas.height = 1350;
        const ctx = canvas.getContext('2d');
        if (ctx) {
          ctx.drawImage(img, 0, 0);
          const pngUrl = canvas.toDataURL('image/png');
          const a = document.createElement('a');
          a.href = pngUrl;
          a.download = `${safeName}.png`;
          document.body.appendChild(a);
          a.click();
          a.remove();
        }
      } finally {
        URL.revokeObjectURL(svgUrl);
      }
    } catch {
      const blob = new Blob([svgText], { type: 'image/svg+xml;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${safeName}.svg`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    }
  };

  const content = (
    <div
      className="fixed inset-0 z-[96] flex items-center justify-center bg-black/60 p-3 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        className="flex max-h-[88vh] w-full max-w-lg flex-col overflow-hidden rounded-3xl border border-pink-200 bg-white shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-pink-100 bg-pink-50/70 px-4 py-3">
          <div>
            <div className="text-xs font-black text-slate-800">🖼️ 剧情金句海报卡片生成器</div>
            <div className="text-[9.5px] text-slate-500">可自由微调台词、切换三套美学主题并导出 1080×1350 高清 PNG 海报</div>
          </div>
          <button type="button" onClick={onClose} aria-label="关闭金句海报" className="rounded-xl p-1.5 text-slate-400 hover:bg-white hover:text-slate-700">
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-4 space-y-3" data-allow-scroll="true">
          <div className="flex flex-wrap gap-1.5">
            {([
              ['velvet_night', '🌹 暗夜丝绒'],
              ['paper_journal', '📜 宣纸手账'],
              ['starlight_glass', '🌌 星穹琉璃'],
            ] as const).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => setTheme(key)}
                className={`rounded-xl border px-2.5 py-1 text-[10px] font-black transition ${
                  theme === key
                    ? 'border-pink-500 bg-pink-500 text-white'
                    : 'border-pink-200 bg-pink-50/50 text-slate-700 hover:bg-pink-100'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          <div className="flex justify-center rounded-2xl bg-slate-100/80 p-3">
            <img src={previewUrl} alt="台词金句海报预览" className="max-h-64 rounded-2xl shadow-lg" />
          </div>

          <textarea
            rows={3}
            maxLength={220}
            value={quote}
            onChange={(e) => setQuote(e.target.value)}
            placeholder="编辑要印在海报上的台词或剧情片段…"
            className="w-full resize-y rounded-xl border border-pink-200 bg-white p-2.5 text-xs leading-relaxed text-slate-800 outline-none focus:border-pink-400"
          />
        </div>

        <div className="flex items-center justify-end gap-2 border-t border-slate-100 bg-slate-50/70 px-4 py-2.5">
          <button type="button" onClick={onClose} className="rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-[10px] font-bold text-slate-600">
            关闭
          </button>
          <button
            type="button"
            disabled={!quote.trim()}
            onClick={() => { void handleDownloadPng(); }}
            className="inline-flex items-center gap-1 rounded-xl bg-gradient-to-r from-pink-500 to-rose-500 px-4 py-1.5 text-[10.5px] font-black text-white shadow-sm disabled:opacity-40"
          >
            <Download className="h-3.5 w-3.5" />
            导出高清 PNG 海报
          </button>
        </div>
      </div>
    </div>
  );
  return typeof document !== 'undefined' ? createPortal(content, document.body) : content;
};

// ============================================================
// 29. ST `BetterSimTracker` / `CharacterStats` 数值化关系与 RPG 属性面板
// ============================================================

export interface TavernCharacterStatsModalProps {
  open: boolean;
  charName: string;
  state: TavernCharacterStatsState;
  syncing?: boolean;
  onChange: (next: TavernCharacterStatsState) => void;
  onAiSync?: () => void | Promise<void>;
  onClose: () => void;
}

const STAT_BAR_COLORS: Record<TavernStatColor, string> = {
  pink: 'bg-pink-500',
  emerald: 'bg-emerald-500',
  sky: 'bg-sky-500',
  amber: 'bg-amber-500',
  violet: 'bg-violet-500',
  rose: 'bg-rose-500',
};

export const TavernCharacterStatsModal: React.FC<TavernCharacterStatsModalProps> = ({
  open,
  charName,
  state,
  syncing = false,
  onChange,
  onAiSync,
  onClose,
}) => {
  const [newStatName, setNewStatName] = useState('');
  const [newStatMax, setNewStatMax] = useState(100);
  const [newStatColor, setNewStatColor] = useState<TavernStatColor>('pink');

  if (!open) return null;

  const handleAddStat = () => {
    const name = newStatName.trim().slice(0, 24);
    if (!name || state.stats.length >= MAX_CHARACTER_STATS_PER_CARD) return;
    const max = Math.max(1, Math.round(newStatMax) || 100);
    onChange({
      ...state,
      enabled: true,
      stats: [
        ...state.stats,
        {
          id: `stat_${Date.now().toString(36)}`,
          name,
          value: Math.round(max * 0.5),
          min: 0,
          max,
          color: newStatColor,
        },
      ],
    });
    setNewStatName('');
  };

  const content = (
    <div
      className="fixed inset-0 z-[96] flex items-center justify-center bg-black/55 p-3 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        className="flex max-h-[88vh] w-full max-w-lg flex-col overflow-hidden rounded-3xl border border-pink-200 bg-white shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-pink-100 bg-pink-50/70 px-4 py-3">
          <div>
            <div className="text-xs font-black text-slate-800">📊 角色关系与属性面板（ST BetterSimTracker）· {charName}</div>
            <div className="text-[9.5px] text-slate-500">
              实时数值进度条 + @D{state.injectDepth} 自动注入上下文 + 变更历史回滚
            </div>
          </div>
          <button type="button" onClick={onClose} aria-label="关闭关系属性面板" className="rounded-xl p-1.5 text-slate-400 hover:bg-white hover:text-slate-700">
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-4 space-y-3" data-allow-scroll="true">
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-pink-200/80 bg-pink-50/40 p-2.5 text-[10px]">
            <label className="inline-flex items-center gap-1.5 font-black text-pink-900 cursor-pointer">
              <input
                type="checkbox"
                checked={state.enabled}
                onChange={(e) => onChange({ ...state, enabled: e.target.checked })}
                className="accent-pink-600"
              />
              <span>启用数值注入</span>
            </label>
            <label className="inline-flex items-center gap-1 font-bold text-slate-600">
              <span>@D</span>
              <input
                type="number"
                min={0}
                max={8}
                value={state.injectDepth}
                onChange={(e) => onChange({ ...state, injectDepth: Math.min(8, Math.max(0, Number(e.target.value) || 0)) })}
                className="w-11 rounded-lg border border-pink-200 bg-white px-1 py-0.5 text-center font-mono text-[10px]"
              />
            </label>
            {onAiSync && state.stats.length > 0 && (
              <button
                type="button"
                disabled={syncing}
                onClick={() => { void onAiSync(); }}
                className="inline-flex items-center gap-1 rounded-xl bg-pink-600 px-2.5 py-1 text-[10px] font-black text-white shadow-xs hover:bg-pink-700 disabled:opacity-50"
              >
                <Sparkles className={`h-3 w-3 ${syncing ? 'animate-spin' : ''}`} />
                {syncing ? '结算中…' : '✨ AI 剧情结算数值'}
              </button>
            )}
          </div>

          <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-3">
            {BUILT_IN_CHARACTER_STATS_TEMPLATES.map((tpl) => (
              <button
                key={tpl.id}
                type="button"
                onClick={() => onChange(applyCharacterStatsTemplate(state, tpl.id))}
                className="rounded-2xl border border-slate-200 bg-slate-50/70 p-2 text-left hover:border-pink-300 hover:bg-pink-50/40"
              >
                <div className="text-[10px] font-black text-slate-800">{tpl.label}</div>
                <p className="mt-0.5 text-[8.5px] leading-snug text-slate-500">{tpl.description}</p>
              </button>
            ))}
          </div>

          {state.stats.length > 0 && (
            <div className="space-y-2">
              {state.stats.map((stat) => {
                const pct = Math.max(0, Math.min(100, Math.round(((stat.value - stat.min) / Math.max(1, stat.max - stat.min)) * 100)));
                return (
                  <div key={stat.id} className="rounded-2xl border border-slate-200 bg-white p-2.5 space-y-1.5">
                    <div className="flex items-center justify-between gap-2 text-[10.5px]">
                      <span className="font-black text-slate-800">{stat.name}</span>
                      <div className="flex items-center gap-1 font-mono text-[10px]">
                        <button type="button" onClick={() => onChange(adjustCharacterStatValue(state, stat.id, -5).state)} className="rounded bg-slate-100 px-1.5 py-0.5 font-bold hover:bg-rose-100">-5</button>
                        <button type="button" onClick={() => onChange(adjustCharacterStatValue(state, stat.id, -1).state)} className="rounded bg-slate-100 px-1.5 py-0.5 font-bold hover:bg-rose-100">-1</button>
                        <span className="min-w-[52px] text-center font-black text-slate-700">{stat.value}/{stat.max}</span>
                        <button type="button" onClick={() => onChange(adjustCharacterStatValue(state, stat.id, 1).state)} className="rounded bg-slate-100 px-1.5 py-0.5 font-bold hover:bg-emerald-100">+1</button>
                        <button type="button" onClick={() => onChange(adjustCharacterStatValue(state, stat.id, 5).state)} className="rounded bg-slate-100 px-1.5 py-0.5 font-bold hover:bg-emerald-100">+5</button>
                        <button
                          type="button"
                          aria-label={`删除属性 ${stat.name}`}
                          onClick={() => onChange({ ...state, stats: state.stats.filter((s) => s.id !== stat.id) })}
                          className="ml-1 text-slate-400 hover:text-rose-500"
                        >
                          <Trash2 className="h-3 w-3" />
                        </button>
                      </div>
                    </div>
                    <div className="h-2 w-full overflow-hidden rounded-full bg-slate-100">
                      <div className={`h-full rounded-full transition-all ${STAT_BAR_COLORS[stat.color]}`} style={{ width: `${pct}%` }} />
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {state.stats.length < MAX_CHARACTER_STATS_PER_CARD && (
            <div className="flex flex-wrap items-center gap-1.5 rounded-2xl border border-dashed border-pink-200 bg-pink-50/25 p-2.5 text-[10px]">
              <input
                type="text"
                value={newStatName}
                maxLength={24}
                onChange={(e) => setNewStatName(e.target.value)}
                placeholder="新增属性名（如：默契度 / 金币）"
                className="min-w-[120px] flex-1 rounded-xl border border-pink-200 bg-white px-2.5 py-1 text-[11px] outline-none"
              />
              <input
                type="number"
                min={1}
                max={9999}
                value={newStatMax}
                onChange={(e) => setNewStatMax(Number(e.target.value) || 100)}
                className="w-16 rounded-xl border border-pink-200 bg-white px-2 py-1 font-mono text-[10.5px]"
                title="最大值"
              />
              <select
                value={newStatColor}
                onChange={(e) => setNewStatColor(e.target.value as TavernStatColor)}
                className="rounded-xl border border-pink-200 bg-white px-2 py-1 text-[10px] font-bold"
              >
                <option value="pink">粉</option>
                <option value="emerald">绿</option>
                <option value="sky">蓝</option>
                <option value="amber">橙</option>
                <option value="violet">紫</option>
                <option value="rose">红</option>
              </select>
              <button
                type="button"
                disabled={!newStatName.trim()}
                onClick={handleAddStat}
                className="rounded-xl bg-pink-600 px-3 py-1 font-black text-white disabled:opacity-40"
              >
                + 添加
              </button>
            </div>
          )}

          {state.history.length > 0 && (
            <section className="space-y-1">
              <div className="text-[9.5px] font-black text-slate-500">近期数值变更日志（支持回滚）</div>
              <div className="max-h-32 space-y-1 overflow-y-auto">
                {state.history.slice(0, 10).map((log) => (
                  <div key={log.id} className="flex items-center justify-between gap-2 rounded-xl border border-slate-100 bg-slate-50 px-2.5 py-1 text-[9.5px]">
                    <span className="min-w-0 truncate text-slate-600">
                      <strong className="text-slate-800">{log.statName}</strong> {log.delta > 0 ? `+${log.delta}` : log.delta}（{log.previousValue}→{log.newValue}）
                      {log.reason ? ` · ${log.reason}` : ''}
                    </span>
                    <button
                      type="button"
                      onClick={() => onChange(rollbackCharacterStatLog(state, log.id))}
                      className="shrink-0 rounded bg-white px-1.5 py-0.5 text-[8.5px] font-bold text-indigo-600 border border-indigo-200 hover:bg-indigo-50"
                    >
                      ↩ 回滚
                    </button>
                  </div>
                ))}
              </div>
            </section>
          )}
        </div>
      </div>
    </div>
  );
  return typeof document !== 'undefined' ? createPortal(content, document.body) : content;
};

// ============================================================
// 30. ST 群聊/多角色人物关系网矩阵 (Group Cast Relationship Matrix)
// ============================================================

export interface TavernGroupRelationsModalProps {
  open: boolean;
  charName: string;
  suggestedNames: string[];
  state: TavernGroupRelationsState;
  onChange: (next: TavernGroupRelationsState) => void;
  onClose: () => void;
}

export const TavernGroupRelationsModal: React.FC<TavernGroupRelationsModalProps> = ({
  open,
  charName,
  suggestedNames,
  state,
  onChange,
  onClose,
}) => {
  const [fromName, setFromName] = useState(suggestedNames[0] || charName);
  const [toName, setToName] = useState(suggestedNames[1] || '玩家');
  const [attitude, setAttitude] = useState<TavernRelationAttitude>('ally');
  const [label, setLabel] = useState('');
  const [note, setNote] = useState('');

  if (!open) return null;

  const handleAdd = () => {
    const a = fromName.trim().slice(0, 32);
    const b = toName.trim().slice(0, 32);
    if (!a || !b || state.links.length >= MAX_RELATIONS_PER_SCENE) return;
    onChange({
      ...state,
      enabled: true,
      links: [
        ...state.links,
        {
          id: `rel_${Date.now().toString(36)}`,
          fromName: a,
          toName: b,
          attitude,
          label: label.trim().slice(0, 40) || TAVERN_RELATION_ATTITUDE_LABELS[attitude],
          ...(note.trim() ? { note: note.trim().slice(0, 160) } : {}),
        },
      ],
    });
    setLabel('');
    setNote('');
  };

  const content = (
    <div
      className="fixed inset-0 z-[96] flex items-center justify-center bg-black/55 p-3 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        className="flex max-h-[86vh] w-full max-w-lg flex-col overflow-hidden rounded-3xl border border-indigo-200 bg-white shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-indigo-100 bg-indigo-50/70 px-4 py-3">
          <div>
            <div className="text-xs font-black text-slate-800">🔗 人物关系网约束（Group Relations）· {charName}</div>
            <div className="text-[9.5px] text-slate-500">
              定义角色与玩家 / NPC / 群聊成员两两关系，自动注入 @D3 防止立场串台
            </div>
          </div>
          <button type="button" onClick={onClose} aria-label="关闭人物关系网" className="rounded-xl p-1.5 text-slate-400 hover:bg-white hover:text-slate-700">
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-4 space-y-3" data-allow-scroll="true">
          <label className="flex items-center justify-between rounded-2xl border border-indigo-200/80 bg-indigo-50/40 px-3 py-2 text-[10px] font-black text-indigo-900 cursor-pointer">
            <span>启用人物关系网 @D3 注入（共 {state.links.length}/{MAX_RELATIONS_PER_SCENE} 条）</span>
            <input
              type="checkbox"
              checked={state.enabled}
              onChange={(e) => onChange({ ...state, enabled: e.target.checked })}
              className="accent-indigo-600"
            />
          </label>

          <div className="space-y-2 rounded-2xl border border-indigo-100 bg-slate-50/70 p-3 text-[10px]">
            <div className="grid grid-cols-2 gap-2">
              <input
                type="text"
                value={fromName}
                onChange={(e) => setFromName(e.target.value)}
                placeholder="主体角色（如：莲）"
                className="rounded-xl border border-indigo-200 bg-white px-2.5 py-1.5 text-[11px] font-bold outline-none"
              />
              <input
                type="text"
                value={toName}
                onChange={(e) => setToName(e.target.value)}
                placeholder="对象角色（如：林克 / 旅人）"
                className="rounded-xl border border-indigo-200 bg-white px-2.5 py-1.5 text-[11px] font-bold outline-none"
              />
            </div>
            <div className="grid grid-cols-2 gap-2">
              <select
                value={attitude}
                onChange={(e) => setAttitude(e.target.value as TavernRelationAttitude)}
                className="rounded-xl border border-indigo-200 bg-white px-2 py-1.5 text-[10.5px] font-bold"
              >
                {Object.entries(TAVERN_RELATION_ATTITUDE_LABELS).map(([k, v]) => (
                  <option key={k} value={k}>{v}</option>
                ))}
              </select>
              <input
                type="text"
                value={label}
                maxLength={40}
                onChange={(e) => setLabel(e.target.value)}
                placeholder="关系标签（如：表面冷淡的秘密盟友）"
                className="rounded-xl border border-indigo-200 bg-white px-2.5 py-1.5 text-[11px] outline-none"
              />
            </div>
            <div className="flex gap-1.5">
              <input
                type="text"
                value={note}
                maxLength={160}
                onChange={(e) => setNote(e.target.value)}
                placeholder="补充隐情/称呼约定（选填）"
                className="min-w-0 flex-1 rounded-xl border border-indigo-200 bg-white px-2.5 py-1.5 text-[11px] outline-none"
              />
              <button
                type="button"
                disabled={!fromName.trim() || !toName.trim()}
                onClick={handleAdd}
                className="shrink-0 rounded-xl bg-indigo-600 px-3 py-1.5 text-[10.5px] font-black text-white disabled:opacity-40"
              >
                + 添加
              </button>
            </div>
          </div>

          {state.links.length === 0 ? (
            <p className="rounded-2xl border border-dashed border-slate-200 p-5 text-center text-[10px] text-slate-500">
              尚未添加人物关系。适合多角色群聊或复杂 NPC 关系网防串台。
            </p>
          ) : (
            <div className="space-y-1.5">
              {state.links.map((link) => (
                <div key={link.id} className="flex items-start justify-between gap-2 rounded-2xl border border-slate-200 bg-white p-2.5 text-[10px]">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="font-black text-slate-800">{link.fromName}</span>
                      <span className="text-indigo-500">→</span>
                      <span className="font-black text-indigo-700">{link.toName}</span>
                      <span className="rounded-full bg-indigo-50 px-2 py-0.5 text-[9px] font-bold text-indigo-700">{link.label}</span>
                    </div>
                    {link.note && <p className="mt-1 text-[9.5px] text-slate-500">{link.note}</p>}
                  </div>
                  <button
                    type="button"
                    aria-label="删除关系"
                    onClick={() => onChange({ ...state, links: state.links.filter((l) => l.id !== link.id) })}
                    className="rounded-lg p-1 text-slate-400 hover:bg-rose-50 hover:text-rose-500"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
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
// 31. 高频 RP 动作与导演短语收藏夹 (/snippet)
// ============================================================

export interface TavernPhraseSnippetsModalProps {
  open: boolean;
  onInsertSnippet: (text: string) => void;
  onClose: () => void;
}

export const TavernPhraseSnippetsModal: React.FC<TavernPhraseSnippetsModalProps> = ({
  open,
  onInsertSnippet,
  onClose,
}) => {
  const [version, setVersion] = useState(0);
  const [label, setLabel] = useState('');
  const [text, setText] = useState('');

  if (!open) return null;

  const allSnippets = listAllPhraseSnippets();

  const content = (
    <div
      className="fixed inset-0 z-[96] flex items-center justify-center bg-black/55 p-3 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        className="flex max-h-[85vh] w-full max-w-lg flex-col overflow-hidden rounded-3xl border border-amber-200 bg-white shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-amber-100 bg-amber-50/70 px-4 py-3">
          <div>
            <div className="text-xs font-black text-slate-800">✍️ 高频 RP 动作与短语收藏夹（Snippets）</div>
            <div className="text-[9.5px] text-slate-500">点击任意短语直接追加到聊天输入框，不覆盖现有草稿</div>
          </div>
          <button type="button" onClick={onClose} aria-label="关闭短语收藏夹" className="rounded-xl p-1.5 text-slate-400 hover:bg-white hover:text-slate-700">
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-4 space-y-3" data-allow-scroll="true">
          <div className="space-y-1.5 rounded-2xl border border-amber-100 bg-amber-50/40 p-2.5 text-[10px]">
            <div className="flex gap-1.5">
              <input
                type="text"
                maxLength={28}
                value={label}
                onChange={(e) => setLabel(e.target.value)}
                placeholder="短语名称（如：冷笑反问）"
                className="w-36 rounded-xl border border-amber-200 bg-white px-2.5 py-1 text-[11px] font-bold outline-none"
              />
              <input
                type="text"
                maxLength={800}
                value={text}
                onChange={(e) => setText(e.target.value)}
                placeholder="要插入的动作描写或 OOC 短语…"
                className="min-w-0 flex-1 rounded-xl border border-amber-200 bg-white px-2.5 py-1 text-[11px] outline-none"
              />
              <button
                type="button"
                disabled={!label.trim() || !text.trim()}
                onClick={() => {
                  saveCustomPhraseSnippet(label, text);
                  setLabel('');
                  setText('');
                  setVersion((v) => v + 1);
                }}
                className="shrink-0 rounded-xl bg-amber-600 px-3 py-1 font-black text-white disabled:opacity-40"
              >
                收藏
              </button>
            </div>
          </div>

          <div key={version} className="space-y-1.5">
            {allSnippets.map((sn) => (
              <div key={sn.id} className="flex items-start justify-between gap-2 rounded-2xl border border-slate-200 bg-white p-2.5 hover:border-amber-300">
                <button
                  type="button"
                  onClick={() => {
                    onInsertSnippet(sn.text);
                    onClose();
                  }}
                  className="min-w-0 flex-1 text-left"
                >
                  <div className="flex items-center gap-1.5 text-[10.5px] font-black text-slate-800">
                    <span>{sn.label}</span>
                    {!sn.builtIn && <span className="rounded bg-amber-100 px-1 text-[8px] text-amber-800">自定义</span>}
                  </div>
                  <p className="mt-0.5 line-clamp-2 text-[9.5px] text-slate-500">{sn.text}</p>
                </button>
                {!sn.builtIn && (
                  <button
                    type="button"
                    aria-label={`删除短语 ${sn.label}`}
                    onClick={() => {
                      deleteCustomPhraseSnippet(sn.id);
                      setVersion((v) => v + 1);
                    }}
                    className="rounded-lg p-1 text-slate-400 hover:bg-rose-50 hover:text-rose-500"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
  return typeof document !== 'undefined' ? createPortal(content, document.body) : content;
};

// ============================================================
// 32. ST `Command Palette` (Ctrl+K / ⌘+K 全局快捷工具与指令速搜面板)
// ============================================================

export interface TavernCommandPaletteAction {
  id: string;
  title: string;
  subtitle: string;
  keywords: string;
  badge?: string;
  run: () => void;
}

export interface TavernCommandPaletteModalProps {
  open: boolean;
  actions: TavernCommandPaletteAction[];
  onClose: () => void;
}

export const TavernCommandPaletteModal: React.FC<TavernCommandPaletteModalProps> = ({
  open,
  actions,
  onClose,
}) => {
  const [query, setQuery] = useState('');

  useEffect(() => {
    if (open) setQuery('');
  }, [open]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return actions;
    return actions.filter((a) => (
      a.title.toLowerCase().includes(q)
      || a.subtitle.toLowerCase().includes(q)
      || a.keywords.toLowerCase().includes(q)
    ));
  }, [actions, query]);

  if (!open) return null;

  const content = (
    <div
      className="fixed inset-0 z-[98] flex items-start justify-center bg-black/55 p-3 pt-[10vh] backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        className="flex max-h-[76vh] w-full max-w-lg flex-col overflow-hidden rounded-3xl border border-pink-200 bg-white shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center gap-2 border-b border-pink-100 bg-pink-50/60 px-4 py-3">
          <span className="rounded-lg bg-pink-500 px-1.5 py-0.5 font-mono text-[9.5px] font-black text-white">⌘K</span>
          <input
            autoFocus
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Escape') onClose();
              if (e.key === 'Enter' && filtered[0]) {
                e.preventDefault();
                onClose();
                filtered[0].run();
              }
            }}
            placeholder="速搜任意酒馆工具（如：骰子、套话、关系、小说、费用、时间轴、世界书…）"
            className="min-w-0 flex-1 bg-transparent text-xs font-bold text-slate-800 outline-none placeholder:font-normal placeholder:text-slate-400"
          />
          <button type="button" onClick={onClose} aria-label="关闭命令面板" className="rounded-xl p-1 text-slate-400 hover:bg-white hover:text-slate-700">
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-2.5 space-y-1" data-allow-scroll="true">
          {filtered.length === 0 ? (
            <p className="py-8 text-center text-[11px] text-slate-400">未找到匹配「{query}」的酒馆工具</p>
          ) : (
            filtered.map((action) => (
              <button
                key={action.id}
                type="button"
                onClick={() => {
                  onClose();
                  action.run();
                }}
                className="flex w-full items-center justify-between gap-2 rounded-2xl border border-transparent px-3 py-2 text-left transition hover:border-pink-200 hover:bg-pink-50/60"
              >
                <div className="min-w-0 flex-1">
                  <div className="text-[11px] font-black text-slate-800">{action.title}</div>
                  <div className="truncate text-[9.5px] text-slate-500">{action.subtitle}</div>
                </div>
                {action.badge && (
                  <span className="shrink-0 rounded-lg bg-slate-100 px-1.5 py-0.5 font-mono text-[8.5px] font-bold text-slate-600">
                    {action.badge}
                  </span>
                )}
              </button>
            ))
          )}
        </div>
      </div>
    </div>
  );
  return typeof document !== 'undefined' ? createPortal(content, document.body) : content;
};

// ============================================================
// 33. ST `Interactive Story Choices` (CYOA 多分支剧情行动选项弹窗)
// ============================================================

export interface TavernStoryChoicesModalProps {
  open: boolean;
  charName: string;
  choices: TavernStoryChoice[];
  loading: boolean;
  onGenerate: () => void | Promise<void>;
  onPickChoice: (text: string, sendNow: boolean) => void;
  onClose: () => void;
}

export const TavernStoryChoicesModal: React.FC<TavernStoryChoicesModalProps> = ({
  open,
  charName,
  choices,
  loading,
  onGenerate,
  onPickChoice,
  onClose,
}) => {
  if (!open) return null;

  const content = (
    <div
      className="fixed inset-0 z-[96] flex items-center justify-center bg-black/55 p-3 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        className="flex max-h-[86vh] w-full max-w-lg flex-col overflow-hidden rounded-3xl border border-violet-200 bg-white shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-violet-100 bg-violet-50/70 px-4 py-3">
          <div>
            <div className="text-xs font-black text-slate-800">🧭 互动剧情分支选项（ST Story Choices）· {charName}</div>
            <div className="text-[9.5px] text-slate-500">AI 按 4 种截然不同的剧情路线构思下一步行动与后果预判</div>
          </div>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              disabled={loading}
              onClick={() => { void onGenerate(); }}
              className="inline-flex items-center gap-1 rounded-xl bg-violet-600 px-2.5 py-1 text-[10px] font-black text-white hover:bg-violet-700 disabled:opacity-50"
            >
              <Sparkles className={`h-3 w-3 ${loading ? 'animate-spin' : ''}`} />
              {loading ? '推演中…' : choices.length > 0 ? '换一批分支' : '生成 4 条分支'}
            </button>
            <button type="button" onClick={onClose} aria-label="关闭分支选项" className="rounded-xl p-1.5 text-slate-400 hover:bg-white hover:text-slate-700">
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto p-4 space-y-2.5" data-allow-scroll="true">
          {choices.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-violet-200 bg-violet-50/30 p-6 text-center text-[10.5px] text-slate-500">
              点击右上角「生成 4 条分支」，AI 将为你构思主动推进、深度试探、暗中观察与意外破局 4 条剧情线。
            </div>
          ) : (
            choices.map((ch) => (
              <div key={ch.id} className="rounded-2xl border border-violet-200/80 bg-white p-3 space-y-1.5 shadow-xs">
                <div className="flex flex-wrap items-center justify-between gap-1.5">
                  <span className="rounded-lg bg-violet-100 px-2 py-0.5 text-[9.5px] font-black text-violet-800">{ch.badge}</span>
                  <span className="text-[11px] font-black text-slate-800">{ch.title}</span>
                </div>
                <p className="text-[10.5px] leading-relaxed text-slate-700">{ch.text}</p>
                {ch.hint && (
                  <p className="text-[9px] font-bold text-slate-400">方向预判：{ch.hint}</p>
                )}
                <div className="flex justify-end gap-1.5 pt-1">
                  <button
                    type="button"
                    onClick={() => {
                      onPickChoice(ch.text, false);
                      onClose();
                    }}
                    className="rounded-xl border border-violet-200 bg-violet-50 px-2.5 py-1 text-[9.5px] font-bold text-violet-700 hover:bg-violet-100"
                  >
                    填入输入框微调
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      onPickChoice(ch.text, true);
                      onClose();
                    }}
                    className="rounded-xl bg-violet-600 px-3 py-1 text-[9.5px] font-black text-white hover:bg-violet-700"
                  >
                    直接走这条线
                  </button>
                </div>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
  return typeof document !== 'undefined' ? createPortal(content, document.body) : content;
};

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
      className="fixed inset-0 z-[101] flex items-center justify-center bg-slate-900/55 p-3 backdrop-blur-xs"
      onClick={onClose}
    >
      <div
        className="flex max-h-[88vh] w-full max-w-lg flex-col overflow-hidden rounded-3xl border border-sky-200/90 bg-white shadow-2xl"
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
// 35. ST Swipe A/B Side-by-Side Comparator Modal (Wave 21)
// ============================================================

export interface TavernSwipeCompareModalProps {
  open: boolean;
  floorNumber: number;
  candidates: string[];
  activeIndex: number;
  swipeInfo?: Array<TavernSwipeMeta | undefined>;
  onAdoptIndex: (index: number) => void;
  onClose: () => void;
}

export const TavernSwipeCompareModal: React.FC<TavernSwipeCompareModalProps> = ({
  open,
  floorNumber,
  candidates,
  activeIndex,
  swipeInfo,
  onAdoptIndex,
  onClose,
}) => {
  const safeCount = candidates.length;
  const [idxA, setIdxA] = useState(() => Math.max(0, Math.min(activeIndex, Math.max(0, safeCount - 1))));
  const [idxB, setIdxB] = useState(() => (activeIndex === 0 && safeCount > 1 ? 1 : 0));
  const [viewMode, setViewMode] = useState<'diff' | 'split'>('diff');

  useEffect(() => {
    if (!open) return;
    const a = Math.max(0, Math.min(activeIndex, Math.max(0, safeCount - 1)));
    const b = safeCount > 1 ? (a === 0 ? 1 : a - 1) : 0;
    setIdxA(a);
    setIdxB(b);
  }, [open, activeIndex, safeCount]);

  if (!open) return null;

  const textA = candidates[idxA] ?? '';
  const textB = candidates[idxB] ?? '';
  const result = compareTavernSwipes(textA, textB, idxA, idxB, swipeInfo?.[idxA], swipeInfo?.[idxB]);

  const content = (
    <div
      className="fixed inset-0 z-[102] flex items-center justify-center bg-slate-900/55 p-3 backdrop-blur-xs"
      onClick={onClose}
    >
      <div
        className="flex max-h-[88vh] w-full max-w-2xl flex-col overflow-hidden rounded-3xl border border-indigo-200/90 bg-white shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-indigo-100 bg-gradient-to-r from-indigo-50 to-violet-50 px-4 py-3">
          <div className="min-w-0">
            <h3 className="text-xs font-black text-slate-800">⚖️ 候选回复 A/B 差异对比 · #{floorNumber} 楼</h3>
            <p className="mt-0.5 text-[9.5px] text-slate-500">
              相似度 <span className="font-black text-indigo-700">{result.similarityPercent}%</span> ·
              字数差 <span className="font-black">{result.charDelta >= 0 ? `+${result.charDelta}` : result.charDelta}</span> ·
              对白句数差 <span className="font-black">{result.dialogueDelta >= 0 ? `+${result.dialogueDelta}` : result.dialogueDelta}</span>
            </p>
          </div>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setViewMode(viewMode === 'diff' ? 'split' : 'diff')}
              className="rounded-xl border border-indigo-200 bg-white px-2.5 py-1 text-[9.5px] font-black text-indigo-700 hover:bg-indigo-50"
            >
              {viewMode === 'diff' ? '切换并排视图' : '切换逐句 Diff'}
            </button>
            <button type="button" onClick={onClose} aria-label="关闭候选对比" className="rounded-xl p-1.5 text-slate-400 hover:bg-white hover:text-slate-700">
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-2 border-b border-slate-100 bg-slate-50/70 px-4 py-2.5 text-[10px]">
          <div className="rounded-2xl border border-rose-200/80 bg-white p-2 space-y-1">
            <div className="flex items-center justify-between gap-1">
              <span className="font-black text-rose-700">版本 A</span>
              <select
                value={idxA}
                onChange={(e) => setIdxA(Number(e.target.value))}
                className="rounded-lg border border-slate-200 px-1.5 py-0.5 text-[9.5px] font-bold text-slate-700"
              >
                {candidates.map((_, i) => (
                  <option key={i} value={i}>候选 #{i + 1}{i === activeIndex ? ' (当前)' : ''}</option>
                ))}
              </select>
            </div>
            <div className="text-[9px] text-slate-500">
              {result.metricsA.charCount} 字 · {result.metricsA.dialogueQuoteCount} 句对白 ({result.metricsA.dialogueRatio}%) · {result.metricsA.paragraphCount} 段
            </div>
            <button
              type="button"
              onClick={() => { onAdoptIndex(idxA); onClose(); }}
              className="w-full rounded-xl bg-rose-500 py-1 text-[9.5px] font-black text-white hover:bg-rose-600"
            >
              ✓ 采纳候选 #{idxA + 1}
            </button>
          </div>

          <div className="rounded-2xl border border-emerald-200/80 bg-white p-2 space-y-1">
            <div className="flex items-center justify-between gap-1">
              <span className="font-black text-emerald-700">版本 B</span>
              <select
                value={idxB}
                onChange={(e) => setIdxB(Number(e.target.value))}
                className="rounded-lg border border-slate-200 px-1.5 py-0.5 text-[9.5px] font-bold text-slate-700"
              >
                {candidates.map((_, i) => (
                  <option key={i} value={i}>候选 #{i + 1}{i === activeIndex ? ' (当前)' : ''}</option>
                ))}
              </select>
            </div>
            <div className="text-[9px] text-slate-500">
              {result.metricsB.charCount} 字 · {result.metricsB.dialogueQuoteCount} 句对白 ({result.metricsB.dialogueRatio}%) · {result.metricsB.paragraphCount} 段
            </div>
            <button
              type="button"
              onClick={() => { onAdoptIndex(idxB); onClose(); }}
              className="w-full rounded-xl bg-emerald-600 py-1 text-[9.5px] font-black text-white hover:bg-emerald-700"
            >
              ✓ 采纳候选 #{idxB + 1}
            </button>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto p-4" data-allow-scroll="true">
          {viewMode === 'diff' ? (
            <div className="space-y-1.5 text-[10.5px] leading-relaxed">
              {result.hunks.map((h, i) => (
                <div
                  key={i}
                  className={`rounded-xl px-2.5 py-1.5 whitespace-pre-wrap break-words ${
                    h.type === 'added'
                      ? 'border border-emerald-200 bg-emerald-50 text-emerald-950'
                      : h.type === 'removed'
                        ? 'border border-rose-200 bg-rose-50 text-rose-900 line-through decoration-rose-400/70'
                        : 'bg-slate-50/70 text-slate-700'
                  }`}
                >
                  <span className="mr-1.5 select-none font-black opacity-70">
                    {h.type === 'added' ? '+B' : h.type === 'removed' ? '-A' : '＝'}
                  </span>
                  {h.text}
                </div>
              ))}
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="rounded-2xl border border-rose-200/70 bg-rose-50/25 p-3 text-[10.5px] leading-relaxed whitespace-pre-wrap text-slate-800">
                <div className="mb-1.5 text-[9.5px] font-black text-rose-700">版本 A · 候选 #{idxA + 1}</div>
                {textA}
              </div>
              <div className="rounded-2xl border border-emerald-200/70 bg-emerald-50/25 p-3 text-[10.5px] leading-relaxed whitespace-pre-wrap text-slate-800">
                <div className="mb-1.5 text-[9.5px] font-black text-emerald-700">版本 B · 候选 #{idxB + 1}</div>
                {textB}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
  return typeof document !== 'undefined' ? createPortal(content, document.body) : content;
};

// ============================================================
// 36. ST Mythic GME Fate Oracle & Plot Twist Deck Modal (Wave 21)
// ============================================================

export interface TavernPlotOracleModalProps {
  open: boolean;
  state: TavernPlotOracleState;
  onChange: (next: TavernPlotOracleState) => void;
  onApplyDirectorCue: (cueText: string) => void;
  onClose: () => void;
}

export const TavernPlotOracleModal: React.FC<TavernPlotOracleModalProps> = ({
  open,
  state,
  onChange,
  onApplyDirectorCue,
  onClose,
}) => {
  const [question, setQuestion] = useState('');
  const [odds, setOdds] = useState<OracleOddsLevel>('fifty_fifty');

  if (!open) return null;

  const handleAskFate = () => {
    const entry = rollFateOracle(question || '事情会朝着预想方向发展吗？', odds, state.chaosFactor, state.genre);
    onChange({ ...state, history: [entry, ...state.history].slice(0, 40) });
    setQuestion('');
  };

  const handleRollSpark = (genre: OracleGenreKey) => {
    const entry = rollSparkTwist(genre, state.chaosFactor);
    onChange({ ...state, genre, history: [entry, ...state.history].slice(0, 40) });
  };

  const content = (
    <div
      className="fixed inset-0 z-[103] flex items-center justify-center bg-slate-900/55 p-3 backdrop-blur-xs"
      onClick={onClose}
    >
      <div
        className="flex max-h-[88vh] w-full max-w-lg flex-col overflow-hidden rounded-3xl border border-purple-200/90 bg-white shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-purple-100 bg-gradient-to-r from-purple-50 to-fuchsia-50 px-4 py-3">
          <div>
            <h3 className="text-xs font-black text-slate-800">🔮 Mythic 命运神谕与反转灵感卡组</h3>
            <p className="mt-0.5 text-[9.5px] text-slate-500">零 Token 跑团神谕：是非判定、对子突发事件与 4 题材灵感火花</p>
          </div>
          <button type="button" onClick={onClose} aria-label="关闭命运神谕" className="rounded-xl p-1.5 text-slate-400 hover:bg-white hover:text-slate-700">
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-4 space-y-3" data-allow-scroll="true">
          <div className="rounded-2xl border border-purple-200/80 bg-purple-50/50 p-3 space-y-2">
            <div className="flex items-center justify-between text-[10px]">
              <span className="font-black text-purple-900">🌀 混乱度 Chaos Factor：{state.chaosFactor} / 9</span>
              <span className="text-[9px] text-purple-700">越高越易「是」且更易触发突发反转</span>
            </div>
            <input
              type="range"
              min={1}
              max={9}
              value={state.chaosFactor}
              onChange={(e) => onChange({ ...state, chaosFactor: Number(e.target.value) || 5 })}
              className="w-full accent-purple-600"
            />
            <div className="flex flex-wrap gap-1">
              {ORACLE_ODDS_OPTIONS.map((o) => (
                <button
                  key={o.key}
                  type="button"
                  onClick={() => setOdds(o.key)}
                  className={`rounded-full px-2.5 py-0.5 text-[9.5px] font-bold transition ${
                    odds === o.key ? 'bg-purple-600 text-white' : 'border border-purple-200 bg-white text-purple-800 hover:bg-purple-100'
                  }`}
                >
                  {o.label}
                </button>
              ))}
            </div>
            <div className="flex gap-1.5 pt-0.5">
              <input
                type="text"
                value={question}
                onChange={(e) => setQuestion(e.target.value.slice(0, 80))}
                onKeyDown={(e) => { if (e.key === 'Enter') handleAskFate(); }}
                placeholder="输入是非问句（如：门外的人是敌是友？/ 她发现了破绽吗？）"
                className="min-w-0 flex-1 rounded-xl border border-purple-200 bg-white px-2.5 py-1.5 text-[10px] outline-none focus:border-purple-400"
              />
              <button
                type="button"
                onClick={handleAskFate}
                className="shrink-0 rounded-xl bg-purple-600 px-3 py-1.5 text-[10px] font-black text-white hover:bg-purple-700"
              >
                🔮 占卜
              </button>
            </div>
          </div>

          <div className="space-y-1.5">
            <div className="text-[10px] font-black text-slate-700">🎴 一键抽取「动作 × 主题」剧情反转火花</div>
            <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-4">
              {ORACLE_GENRE_OPTIONS.map((g) => (
                <button
                  key={g.key}
                  type="button"
                  onClick={() => handleRollSpark(g.key)}
                  className={`rounded-xl border px-2 py-1.5 text-[10px] font-black transition ${
                    state.genre === g.key
                      ? 'border-fuchsia-400 bg-fuchsia-50 text-fuchsia-900'
                      : 'border-slate-200 bg-white text-slate-700 hover:bg-purple-50'
                  }`}
                >
                  {g.emoji} {g.label}
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-[10px] font-black text-slate-700">📜 神谕记录（{state.history.length}）</span>
              {state.history.length > 0 && (
                <button
                  type="button"
                  onClick={() => onChange({ ...state, history: [] })}
                  className="text-[9px] font-bold text-slate-400 hover:text-rose-600"
                >
                  清空记录
                </button>
              )}
            </div>
            {state.history.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-purple-200 bg-purple-50/30 p-5 text-center text-[10px] text-slate-500">
                提问或点击上方题材抽取火花，结果可一键写入下一轮导演指令！
              </div>
            ) : (
              state.history.map((item: OracleHistoryEntry) => (
                <div key={item.id} className="rounded-2xl border border-slate-200/90 bg-white p-2.5 space-y-1.5 shadow-xs">
                  <div className="text-[10.5px] font-bold leading-relaxed text-slate-800">{item.summary}</div>
                  {item.verdict && (
                    <div className="text-[9px] font-bold text-purple-700">
                      裁定：{VERDICT_LABELS[item.verdict]}
                    </div>
                  )}
                  <div className="flex justify-end">
                    <button
                      type="button"
                      onClick={() => {
                        onApplyDirectorCue(buildDirectorCueFromOracleEntry(item));
                        onClose();
                      }}
                      className="rounded-xl bg-amber-500 px-2.5 py-1 text-[9.5px] font-black text-white hover:bg-amber-600"
                    >
                      🎬 注入下一轮导演指令
                    </button>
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
// 37. ST RP Writing Analytics & Session Wrapped Modal (Wave 21)
// ============================================================

export interface TavernWritingAnalyticsModalProps {
  open: boolean;
  charName: string;
  messages: readonly TavernAnalyticsMessageInput[];
  onJumpToFloor?: (floorOneBased: number) => void;
  onCopyReport?: (markdown: string) => void;
  onClose: () => void;
}

export const TavernWritingAnalyticsModal: React.FC<TavernWritingAnalyticsModalProps> = ({
  open,
  charName,
  messages,
  onJumpToFloor,
  onCopyReport,
  onClose,
}) => {
  const report = useMemo(() => computeTavernWritingAnalytics(messages), [messages]);
  const [copied, setCopied] = useState(false);

  if (!open) return null;

  const handleCopy = () => {
    const md = formatWritingAnalyticsMarkdown(report, charName);
    onCopyReport?.(md);
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1800);
  };

  const content = (
    <div
      className="fixed inset-0 z-[104] flex items-center justify-center bg-slate-900/55 p-3 backdrop-blur-xs"
      onClick={onClose}
    >
      <div
        className="flex max-h-[88vh] w-full max-w-lg flex-col overflow-hidden rounded-3xl border border-teal-200/90 bg-white shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-teal-100 bg-gradient-to-r from-teal-50 to-emerald-50 px-4 py-3">
          <div>
            <h3 className="flex items-center gap-1.5 text-xs font-black text-slate-800">
              <BarChart3 className="h-4 w-4 text-teal-600" />
              <span>📊 剧情创作统计复盘 · {charName}</span>
            </h3>
            <p className="mt-0.5 text-[9.5px] text-slate-500">对白率、玩家/AI 篇幅分布、高频剧情意象与阅读时长分析</p>
          </div>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={handleCopy}
              className="inline-flex items-center gap-1 rounded-xl bg-teal-600 px-2.5 py-1 text-[9.5px] font-black text-white hover:bg-teal-700"
            >
              {copied ? <Check className="h-3 w-3" /> : <Copy className="h-3 w-3" />}
              {copied ? '已复制 MD' : '复制复盘'}
            </button>
            <button type="button" onClick={onClose} aria-label="关闭创作统计" className="rounded-xl p-1.5 text-slate-400 hover:bg-white hover:text-slate-700">
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto p-4 space-y-3" data-allow-scroll="true">
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            <div className="rounded-2xl border border-teal-100 bg-teal-50/50 p-2.5 text-center">
              <div className="text-[9px] font-bold text-slate-500">总楼层</div>
              <div className="text-base font-black text-teal-800">{report.totalFloors}</div>
            </div>
            <div className="rounded-2xl border border-emerald-100 bg-emerald-50/50 p-2.5 text-center">
              <div className="text-[9px] font-bold text-slate-500">总字数</div>
              <div className="text-base font-black text-emerald-800">{report.totalChars.toLocaleString()}</div>
            </div>
            <div className="rounded-2xl border border-sky-100 bg-sky-50/50 p-2.5 text-center">
              <div className="text-[9px] font-bold text-slate-500">预计阅读</div>
              <div className="text-base font-black text-sky-800">{report.estimatedReadMinutes} 分钟</div>
            </div>
            <div className="rounded-2xl border border-amber-100 bg-amber-50/50 p-2.5 text-center">
              <div className="text-[9px] font-bold text-slate-500">对白句数</div>
              <div className="text-base font-black text-amber-800">{report.dialogueQuoteCount} 句</div>
            </div>
          </div>

          <div className="rounded-2xl border border-slate-200/80 bg-white p-3 space-y-2.5">
            <div className="space-y-1">
              <div className="flex justify-between text-[10px] font-bold">
                <span className="text-pink-700">玩家篇幅 {report.userCharPercent}%（均 {report.avgUserChars} 字）</span>
                <span className="text-indigo-700">AI 篇幅 {report.assistantCharPercent}%（均 {report.avgAssistantChars} 字）</span>
              </div>
              <div className="flex h-2.5 overflow-hidden rounded-full bg-slate-100">
                <div className="bg-pink-400 transition-all" style={{ width: `${report.userCharPercent}%` }} />
                <div className="bg-indigo-500 transition-all" style={{ width: `${report.assistantCharPercent}%` }} />
              </div>
            </div>

            <div className="space-y-1">
              <div className="flex justify-between text-[10px] font-bold">
                <span className="text-amber-700">对白描写 {report.dialoguePercent}%</span>
                <span className="text-teal-700">旁白/动作/心理 {100 - report.dialoguePercent}%</span>
              </div>
              <div className="flex h-2.5 overflow-hidden rounded-full bg-slate-100">
                <div className="bg-amber-400 transition-all" style={{ width: `${report.dialoguePercent}%` }} />
                <div className="bg-teal-500 transition-all" style={{ width: `${100 - report.dialoguePercent}%` }} />
              </div>
            </div>

            <div className="flex flex-wrap gap-2 pt-0.5 text-[9.5px] font-bold text-slate-600">
              <span>📌 钉选上下文 {report.pinnedCount} 楼</span>
              <span>🔀 多候选重绘 {report.multiSwipeFloors} 楼 ({report.totalSwipesGenerated} 版)</span>
              <span>📝 私人批注 {report.privateNotesCount} 条</span>
              <span>🗓️ 跨度 {report.spanDays} 天</span>
            </div>
          </div>

          {report.longestFloor && (
            <div className="rounded-2xl border border-amber-200/80 bg-amber-50/50 p-3 space-y-1">
              <div className="flex items-center justify-between">
                <span className="text-[10px] font-black text-amber-900">🏆 最长高光楼层 · #{report.longestFloor.floor}（{report.longestFloor.chars} 字）</span>
                {onJumpToFloor && (
                  <button
                    type="button"
                    onClick={() => { onJumpToFloor(report.longestFloor!.floor); onClose(); }}
                    className="rounded-lg bg-amber-600 px-2 py-0.5 text-[9px] font-black text-white hover:bg-amber-700"
                  >
                    跳转定位
                  </button>
                )}
              </div>
              <p className="text-[10px] leading-relaxed text-slate-700">「{report.longestFloor.preview}…」</p>
            </div>
          )}

          <div className="rounded-2xl border border-slate-200/80 bg-white p-3 space-y-1.5">
            <div className="text-[10px] font-black text-slate-800">🔖 高频剧情意象词（Top {report.topMotifs.length}）</div>
            {report.topMotifs.length === 0 ? (
              <p className="text-[9.5px] text-slate-400">对话内容较少，继续互动后将自动归纳核心意象词</p>
            ) : (
              <div className="flex flex-wrap gap-1.5">
                {report.topMotifs.map((m) => (
                  <span
                    key={m.word}
                    className="inline-flex items-center gap-1 rounded-full border border-teal-200 bg-teal-50 px-2.5 py-0.5 text-[9.5px] font-black text-teal-800"
                  >
                    <span>{m.word}</span>
                    <span className="rounded-full bg-teal-600 px-1.5 text-[8px] text-white">×{m.count}</span>
                  </span>
                ))}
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
    <div className="fixed inset-0 z-[105] flex items-center justify-center bg-slate-900/55 p-3 backdrop-blur-xs" onClick={onClose}>
      <div className="flex max-h-[88vh] w-full max-w-lg flex-col overflow-hidden rounded-3xl border border-amber-200/90 bg-white shadow-2xl" onClick={(e) => e.stopPropagation()}>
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
                onKeyDown={(e) => { if (e.key === 'Enter') handleAdd(); }}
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
// 39. ST Mystery Clue Board & Epistemic Ledger Modal (Wave 22)
// ============================================================

export interface TavernClueBoardModalProps {
  open: boolean;
  charName: string;
  currentFloorCount: number;
  state: TavernClueBoardState;
  onChange: (next: TavernClueBoardState) => void;
  onClose: () => void;
}

export const TavernClueBoardModal: React.FC<TavernClueBoardModalProps> = ({
  open,
  charName,
  currentFloorCount,
  state,
  onChange,
  onClose,
}) => {
  const [title, setTitle] = useState('');
  const [detail, setDetail] = useState('');
  const [status, setStatus] = useState<ClueStatus>('secret_hidden_from_char');
  const [entityTag, setEntityTag] = useState('');

  if (!open) return null;

  const handleAdd = () => {
    if (!title.trim()) return;
    onChange(addClueBoardItem(state, title, detail, status, entityTag, currentFloorCount > 0 ? currentFloorCount : undefined));
    setTitle('');
    setDetail('');
    setEntityTag('');
  };

  const content = (
    <div className="fixed inset-0 z-[106] flex items-center justify-center bg-slate-900/55 p-3 backdrop-blur-xs" onClick={onClose}>
      <div className="flex max-h-[88vh] w-full max-w-lg flex-col overflow-hidden rounded-3xl border border-rose-200/90 bg-white shadow-2xl" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between border-b border-rose-100 bg-gradient-to-r from-rose-50 to-amber-50 px-4 py-3">
          <div>
            <h3 className="text-xs font-black text-slate-800">🕵️ 伏笔线索与信息差防读心白板 · {charName}</h3>
            <p className="mt-0.5 text-[9.5px] text-slate-500">明确区分「待回收伏笔」与「{charName}尚不知情秘密」，防止 AI 全知穿帮</p>
          </div>
          <div className="flex items-center gap-2">
            <label className="flex cursor-pointer items-center gap-1 rounded-full border border-rose-200 bg-white px-2.5 py-1 text-[9.5px] font-black text-rose-800">
              <input type="checkbox" checked={state.enabled} onChange={(e) => onChange({ ...state, enabled: e.target.checked })} className="h-3.5 w-3.5 accent-rose-600" />
              启用约束
            </label>
            <button type="button" onClick={onClose} aria-label="关闭线索白板" className="rounded-xl p-1.5 text-slate-400 hover:bg-white hover:text-slate-700"><X className="h-4 w-4" /></button>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto p-4 space-y-3" data-allow-scroll="true">
          <div className="rounded-2xl border border-rose-200/80 bg-rose-50/40 p-3 space-y-2">
            <div className="flex flex-wrap gap-1.5">
              {(['secret_hidden_from_char', 'unresolved', 'resolved'] as ClueStatus[]).map((st) => (
                <button
                  key={st}
                  type="button"
                  onClick={() => setStatus(st)}
                  className={`rounded-full border px-2.5 py-0.5 text-[9.5px] font-black transition ${
                    status === st ? 'border-rose-500 bg-rose-600 text-white' : 'border-slate-200 bg-white text-slate-600 hover:bg-rose-50'
                  }`}
                >
                  {CLUE_STATUS_META[st].emoji} {CLUE_STATUS_META[st].label}
                </button>
              ))}
            </div>
            <div className="flex gap-1.5">
              <input
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value.slice(0, 60))}
                placeholder="线索/秘密标题（如：玩家的卧底身份 / 失踪怀表藏在书柜夹层）"
                className="min-w-0 flex-1 rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-[10px] outline-none focus:border-rose-400"
              />
              <input
                type="text"
                value={entityTag}
                onChange={(e) => setEntityTag(e.target.value.slice(0, 20))}
                placeholder="关联人物"
                className="w-24 rounded-xl border border-slate-200 bg-white px-2 py-1.5 text-[10px] outline-none focus:border-rose-400"
              />
            </div>
            <div className="flex gap-1.5">
              <input
                type="text"
                value={detail}
                onChange={(e) => setDetail(e.target.value.slice(0, 200))}
                onKeyDown={(e) => { if (e.key === 'Enter') handleAdd(); }}
                placeholder="补充细节或回收条件（如：除非角色亲眼看到暗号，否则绝不可提前怀疑）"
                className="min-w-0 flex-1 rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-[9.5px] outline-none focus:border-rose-400"
              />
              <button type="button" onClick={handleAdd} className="shrink-0 rounded-xl bg-rose-600 px-3 py-1.5 text-[10px] font-black text-white hover:bg-rose-700">+ 钉上白板</button>
            </div>
          </div>

          <div className="space-y-2">
            {state.clues.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-rose-200 bg-rose-50/20 p-5 text-center text-[10px] text-slate-500">
                还没有记录线索或秘密——添加「角色未知密情」可强力阻止 AI 读心！
              </div>
            ) : (
              state.clues.map((c) => {
                const meta = CLUE_STATUS_META[c.status];
                return (
                  <div key={c.id} className="rounded-2xl border border-slate-200 bg-white p-2.5 space-y-1.5">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className={`rounded-full border px-2 py-0.5 text-[8.5px] font-black ${meta.badgeClass}`}>{meta.emoji} {meta.label}</span>
                          <span className="text-[10.5px] font-black text-slate-800">{c.title}</span>
                          {c.entityTag && <span className="text-[9px] font-bold text-indigo-600">@{c.entityTag}</span>}
                          {c.floorRef && <span className="text-[9px] text-slate-400">#{c.floorRef}楼</span>}
                        </div>
                        {c.detail && <p className="mt-1 text-[9.5px] leading-relaxed text-slate-600">{c.detail}</p>}
                      </div>
                      <button
                        type="button"
                        onClick={() => onChange({ ...state, clues: state.clues.filter((x) => x.id !== c.id) })}
                        className="rounded-lg p-1 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                        title="删除线索"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                    <div className="flex flex-wrap gap-1">
                      {(['secret_hidden_from_char', 'unresolved', 'resolved'] as ClueStatus[]).map((st) => (
                        <button
                          key={st}
                          type="button"
                          onClick={() => onChange(updateClueStatus(state, c.id, st))}
                          className={`rounded-lg px-2 py-0.5 text-[8.5px] font-bold ${c.status === st ? 'bg-slate-800 text-white' : 'bg-slate-100 text-slate-500 hover:bg-slate-200'}`}
                        >
                          设为{CLUE_STATUS_META[st].label}
                        </button>
                      ))}
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>
      </div>
    </div>
  );
  return typeof document !== 'undefined' ? createPortal(content, document.body) : content;
};

// ============================================================
// 40. ST Dynamic Word-Ban & Cliché Guardrail Modal (Wave 22)
// ============================================================

export interface TavernWordBanModalProps {
  open: boolean;
  latestAssistantText: string;
  state: TavernWordBanState;
  onChange: (next: TavernWordBanState) => void;
  onClose: () => void;
}

export const TavernWordBanModal: React.FC<TavernWordBanModalProps> = ({
  open,
  latestAssistantText,
  state,
  onChange,
  onClose,
}) => {
  const [phrase, setPhrase] = useState('');
  const [hint, setHint] = useState('');

  if (!open) return null;

  const activeCount = collectActiveBannedPhrases(state).length;
  const latestHits = auditTextAgainstWordBan(latestAssistantText, state);

  const togglePack = (packId: string) => {
    const exists = state.enabledPackIds.includes(packId);
    const nextIds = exists ? state.enabledPackIds.filter((x) => x !== packId) : [...state.enabledPackIds, packId];
    onChange({ ...state, enabled: true, enabledPackIds: nextIds });
  };

  const handleAdd = () => {
    if (!phrase.trim()) return;
    onChange(addCustomWordBan(state, phrase, hint));
    setPhrase('');
    setHint('');
  };

  const content = (
    <div className="fixed inset-0 z-[107] flex items-center justify-center bg-slate-900/55 p-3 backdrop-blur-xs" onClick={onClose}>
      <div className="flex max-h-[88vh] w-full max-w-lg flex-col overflow-hidden rounded-3xl border border-red-200/90 bg-white shadow-2xl" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between border-b border-red-100 bg-gradient-to-r from-red-50 to-orange-50 px-4 py-3">
          <div>
            <h3 className="text-xs font-black text-slate-800">🚫 全模型动态套话禁词护栏（{activeCount} 词生效）</h3>
            <p className="mt-0.5 text-[9.5px] text-slate-500">无需 API logit_bias，Claude / Gemini / DeepSeek 通用 @D1 词法护栏</p>
          </div>
          <div className="flex items-center gap-2">
            <label className="flex cursor-pointer items-center gap-1 rounded-full border border-red-200 bg-white px-2.5 py-1 text-[9.5px] font-black text-red-800">
              <input type="checkbox" checked={state.enabled} onChange={(e) => onChange({ ...state, enabled: e.target.checked })} className="h-3.5 w-3.5 accent-red-600" />
              启用护栏
            </label>
            <button type="button" onClick={onClose} aria-label="关闭禁词护栏" className="rounded-xl p-1.5 text-slate-400 hover:bg-white hover:text-slate-700"><X className="h-4 w-4" /></button>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto p-4 space-y-3" data-allow-scroll="true">
          {latestAssistantText.trim() && (
            <div className={`rounded-2xl border p-2.5 text-[10px] ${latestHits.length > 0 ? 'border-amber-300 bg-amber-50 text-amber-950' : 'border-emerald-200 bg-emerald-50 text-emerald-900'}`}>
              {latestHits.length === 0 ? (
                <span className="font-black">✅ 最新一条 AI 回复 0 命中禁词表，文风干净！</span>
              ) : (
                <div className="space-y-1">
                  <div className="font-black">⚠️ 最新一条 AI 回复命中 {latestHits.length} 个禁词：</div>
                  <div className="flex flex-wrap gap-1">
                    {latestHits.map((h) => (
                      <span key={h.phrase} className="rounded-full bg-amber-200/80 px-2 py-0.5 text-[9px] font-black">「{h.phrase}」×{h.count}</span>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}

          <div className="space-y-1.5">
            <div className="text-[10px] font-black text-slate-700">📦 内置高频去油/防八股文禁词包</div>
            <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
              {BUILT_IN_WORD_BAN_PACKS.map((pack) => {
                const active = state.enabledPackIds.includes(pack.id);
                return (
                  <button
                    key={pack.id}
                    type="button"
                    onClick={() => togglePack(pack.id)}
                    className={`rounded-2xl border p-2.5 text-left transition ${active ? 'border-red-400 bg-red-50/80 text-red-950' : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'}`}
                  >
                    <div className="flex items-center justify-between text-[10px] font-black">
                      <span>{pack.name}</span>
                      <span className={`rounded-full px-1.5 py-0.5 text-[8px] ${active ? 'bg-red-600 text-white' : 'bg-slate-100 text-slate-500'}`}>{active ? '已开' : '关闭'}</span>
                    </div>
                    <p className="mt-0.5 text-[9px] text-slate-500">{pack.description}</p>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="rounded-2xl border border-slate-200 bg-slate-50/70 p-3 space-y-1.5">
            <div className="text-[10px] font-black text-slate-700">✍️ 自定义禁词与替代建议</div>
            <div className="flex gap-1.5">
              <input
                type="text"
                value={phrase}
                onChange={(e) => setPhrase(e.target.value.slice(0, 40))}
                placeholder="要禁止的词/句式（如：微微一笑）"
                className="min-w-0 flex-1 rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-[10px] outline-none focus:border-red-400"
              />
              <button type="button" onClick={handleAdd} className="shrink-0 rounded-xl bg-red-600 px-3 py-1.5 text-[10px] font-black text-white hover:bg-red-700">+ 封禁</button>
            </div>
            <input
              type="text"
              value={hint}
              onChange={(e) => setHint(e.target.value.slice(0, 60))}
              onKeyDown={(e) => { if (e.key === 'Enter') handleAdd(); }}
              placeholder="可选替代引导（如：改写具体眼神或嘴角抽动细节）"
              className="w-full rounded-xl border border-slate-200 bg-white px-2.5 py-1 text-[9.5px] outline-none focus:border-red-400"
            />
            {state.customEntries.length > 0 && (
              <div className="flex flex-wrap gap-1.5 pt-1">
                {state.customEntries.map((entry) => (
                  <span key={entry.id} className="inline-flex items-center gap-1 rounded-full border border-red-200 bg-white px-2.5 py-0.5 text-[9.5px] font-bold text-red-900">
                    <span>禁「{entry.phrase}」{entry.replacementHint ? `→${entry.replacementHint}` : ''}</span>
                    <button type="button" onClick={() => onChange(removeCustomWordBan(state, entry.id))} className="text-red-400 hover:text-red-700">×</button>
                  </span>
                ))}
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
// 41. ST Narrator POV & Prose Style Lock Modal (Wave 22)
// ============================================================

export interface TavernNarrativeStyleModalProps {
  open: boolean;
  charName: string;
  state: TavernNarrativeStyleState;
  onChange: (next: TavernNarrativeStyleState) => void;
  onClose: () => void;
}

export const TavernNarrativeStyleModal: React.FC<TavernNarrativeStyleModalProps> = ({
  open,
  charName,
  state,
  onChange,
  onClose,
}) => {
  if (!open) return null;

  const patch = (partial: Partial<TavernNarrativeStyleState>) => onChange({ ...state, enabled: true, ...partial });

  const content = (
    <div className="fixed inset-0 z-[108] flex items-center justify-center bg-slate-900/55 p-3 backdrop-blur-xs" onClick={onClose}>
      <div className="flex max-h-[88vh] w-full max-w-lg flex-col overflow-hidden rounded-3xl border border-indigo-200/90 bg-white shadow-2xl" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between border-b border-indigo-100 bg-gradient-to-r from-indigo-50 to-sky-50 px-4 py-3">
          <div>
            <h3 className="text-xs font-black text-slate-800">🎭 叙事视角与文风锁定契约 · {charName}</h3>
            <p className="mt-0.5 text-[9.5px] text-slate-500">按 @D1 稳定锚定人称视角、目标字数、对白密度与防越俎代庖</p>
          </div>
          <div className="flex items-center gap-2">
            <label className="flex cursor-pointer items-center gap-1 rounded-full border border-indigo-200 bg-white px-2.5 py-1 text-[9.5px] font-black text-indigo-800">
              <input type="checkbox" checked={state.enabled} onChange={(e) => onChange({ ...state, enabled: e.target.checked })} className="h-3.5 w-3.5 accent-indigo-600" />
              启用锁定
            </label>
            <button type="button" onClick={onClose} aria-label="关闭文风锁定" className="rounded-xl p-1.5 text-slate-400 hover:bg-white hover:text-slate-700"><X className="h-4 w-4" /></button>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto p-4 space-y-3" data-allow-scroll="true">
          <div className="space-y-1.5">
            <div className="text-[10px] font-black text-slate-700">👁️ 叙事视角 (POV)</div>
            <div className="flex flex-wrap gap-1.5">
              {NARRATIVE_POV_OPTIONS.map((p) => (
                <button
                  key={p.key}
                  type="button"
                  onClick={() => patch({ pov: p.key })}
                  className={`rounded-full border px-2.5 py-1 text-[9.5px] font-black transition ${state.pov === p.key ? 'border-indigo-500 bg-indigo-600 text-white' : 'border-slate-200 bg-white text-slate-700 hover:bg-indigo-50'}`}
                >
                  {p.label}
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-1.5">
            <div className="text-[10px] font-black text-slate-700">📏 目标回复篇幅</div>
            <div className="grid grid-cols-2 gap-1.5">
              {NARRATIVE_LENGTH_OPTIONS.map((l) => (
                <button
                  key={l.key}
                  type="button"
                  onClick={() => patch({ lengthMode: l.key })}
                  className={`rounded-xl border px-2.5 py-1.5 text-left text-[9.5px] font-black transition ${state.lengthMode === l.key ? 'border-indigo-500 bg-indigo-600 text-white' : 'border-slate-200 bg-white text-slate-700 hover:bg-indigo-50'}`}
                >
                  {l.label}
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-1.5">
            <div className="text-[10px] font-black text-slate-700">⚖️ 对白与描写比例</div>
            <div className="grid grid-cols-3 gap-1.5">
              {([
                { key: 'balanced', label: '均衡自然' },
                { key: 'dialogue_heavy', label: '重对白互动' },
                { key: 'descriptive_heavy', label: '重环境心理' },
              ] as const).map((b) => (
                <button
                  key={b.key}
                  type="button"
                  onClick={() => patch({ balanceMode: b.key })}
                  className={`rounded-xl border px-2 py-1.5 text-center text-[9.5px] font-black transition ${state.balanceMode === b.key ? 'border-indigo-500 bg-indigo-600 text-white' : 'border-slate-200 bg-white text-slate-700 hover:bg-indigo-50'}`}
                >
                  {b.label}
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-1.5">
            <div className="text-[10px] font-black text-slate-700">🖋️ 文风基调预设</div>
            <div className="flex flex-wrap gap-1.5">
              {NARRATIVE_TONE_OPTIONS.map((t) => (
                <button
                  key={t.key}
                  type="button"
                  onClick={() => patch({ tonePreset: t.key })}
                  className={`rounded-full border px-2.5 py-1 text-[9.5px] font-bold transition ${state.tonePreset === t.key ? 'border-sky-500 bg-sky-600 text-white' : 'border-slate-200 bg-white text-slate-700 hover:bg-sky-50'}`}
                >
                  {t.label}
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-1.5 rounded-2xl border border-slate-200 bg-slate-50/70 p-3 text-[10px]">
            <label className="flex cursor-pointer items-center justify-between">
              <span className="font-black text-slate-800">🛡️ 禁止替玩家发言/行动（Anti-Godmoding）</span>
              <input type="checkbox" checked={state.antiGodmoding} onChange={(e) => patch({ antiGodmoding: e.target.checked })} className="h-4 w-4 accent-indigo-600" />
            </label>
            <label className="flex cursor-pointer items-center justify-between">
              <span className="font-bold text-slate-700">「」强制口语对白使用中文直角引号</span>
              <input type="checkbox" checked={state.useCornerQuotes} onChange={(e) => patch({ useCornerQuotes: e.target.checked })} className="h-4 w-4 accent-indigo-600" />
            </label>
            <label className="flex cursor-pointer items-center justify-between">
              <span className="font-bold text-slate-700">📖 纯小说段落排版（禁星号 *动作* 与剧本冒号）</span>
              <input type="checkbox" checked={state.pureNovelProse} onChange={(e) => patch({ pureNovelProse: e.target.checked })} className="h-4 w-4 accent-indigo-600" />
            </label>
          </div>
        </div>
      </div>
    </div>
  );
  return typeof document !== 'undefined' ? createPortal(content, document.body) : content;
};

// ============================================================
// 42. ST Scene Pacing & Story Arc Beat Sheet Modal (Wave 22)
// ============================================================

export interface TavernArcBeatsModalProps {
  open: boolean;
  charName: string;
  state: TavernArcBeatsState;
  onChange: (next: TavernArcBeatsState) => void;
  onClose: () => void;
}

export const TavernArcBeatsModal: React.FC<TavernArcBeatsModalProps> = ({
  open,
  charName,
  state,
  onChange,
  onClose,
}) => {
  const [newTitle, setNewTitle] = useState('');
  const [newGuidance, setNewGuidance] = useState('');

  if (!open) return null;

  const handleAddBeat = () => {
    if (!newTitle.trim()) return;
    onChange({
      ...state,
      enabled: true,
      beats: [
        ...state.beats,
        { id: `beat_${Date.now()}`, title: newTitle.trim().slice(0, 30), guidance: newGuidance.trim().slice(0, 140) || '推进本节拍核心冲突与情绪转折。', completed: false },
      ],
    });
    setNewTitle('');
    setNewGuidance('');
  };

  const content = (
    <div className="fixed inset-0 z-[109] flex items-center justify-center bg-slate-900/55 p-3 backdrop-blur-xs" onClick={onClose}>
      <div className="flex max-h-[88vh] w-full max-w-lg flex-col overflow-hidden rounded-3xl border border-emerald-200/90 bg-white shadow-2xl" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between border-b border-emerald-100 bg-gradient-to-r from-emerald-50 to-teal-50 px-4 py-3">
          <div>
            <h3 className="text-xs font-black text-slate-800">🎬 章节剧情节拍表导演（Arc Beat Sheet）· {charName}</h3>
            <p className="mt-0.5 text-[9.5px] text-slate-500">仅按 @D{state.injectDepth} 注入当前激活节拍，精准控场防 AI 跳步直奔结局</p>
          </div>
          <div className="flex items-center gap-2">
            <label className="flex cursor-pointer items-center gap-1 rounded-full border border-emerald-200 bg-white px-2.5 py-1 text-[9.5px] font-black text-emerald-800">
              <input type="checkbox" checked={state.enabled} onChange={(e) => onChange({ ...state, enabled: e.target.checked })} className="h-3.5 w-3.5 accent-emerald-600" />
              启用导演
            </label>
            <button type="button" onClick={onClose} aria-label="关闭节拍表" className="rounded-xl p-1.5 text-slate-400 hover:bg-white hover:text-slate-700"><X className="h-4 w-4" /></button>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto p-4 space-y-3" data-allow-scroll="true">
          <div className="flex flex-wrap gap-1.5">
            {BUILT_IN_ARC_TEMPLATES.map((tpl) => (
              <button
                key={tpl.id}
                type="button"
                onClick={() => onChange(applyArcTemplate(state, tpl.id))}
                className="rounded-full border border-emerald-200 bg-emerald-50/70 px-2.5 py-1 text-[9.5px] font-black text-emerald-900 hover:bg-emerald-100"
              >
                载入 {tpl.label}
              </button>
            ))}
          </div>

          {state.beats.length > 0 && (
            <div className="flex items-center justify-between rounded-2xl border border-emerald-200 bg-emerald-50/60 px-3 py-2 text-[10px]">
              <span className="font-black text-emerald-900">
                当前激活：第 {Math.min(state.currentBeatIndex + 1, state.beats.length)} / {state.beats.length} 节拍 ·【{state.beats[Math.min(state.currentBeatIndex, state.beats.length - 1)]?.title}】
              </span>
              <button
                type="button"
                onClick={() => onChange(advanceToNextArcBeat(state))}
                className="rounded-xl bg-emerald-600 px-2.5 py-1 text-[9.5px] font-black text-white hover:bg-emerald-700"
              >
                推进下一节拍 →
              </button>
            </div>
          )}

          <div className="space-y-1.5">
            {state.beats.map((beat, idx) => {
              const isCurrent = idx === state.currentBeatIndex;
              return (
                <div
                  key={beat.id}
                  onClick={() => onChange({ ...state, currentBeatIndex: idx })}
                  className={`cursor-pointer rounded-2xl border p-2.5 transition ${
                    isCurrent
                      ? 'border-emerald-400 bg-emerald-50/80 shadow-xs'
                      : beat.completed
                        ? 'border-slate-200 bg-slate-50/80 opacity-75'
                        : 'border-slate-200 bg-white hover:bg-slate-50'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5 text-[10.5px] font-black text-slate-800">
                      <span className={`inline-flex h-5 w-5 items-center justify-center rounded-full text-[9px] ${isCurrent ? 'bg-emerald-600 text-white' : beat.completed ? 'bg-slate-400 text-white' : 'bg-slate-200 text-slate-700'}`}>
                        {beat.completed ? '✓' : idx + 1}
                      </span>
                      <span>{beat.title}</span>
                      {isCurrent && <span className="rounded-full bg-emerald-600 px-1.5 py-0.5 text-[8px] text-white">进行中</span>}
                    </div>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        const nextBeats = state.beats.filter((b) => b.id !== beat.id);
                        const nextIndex = idx < state.currentBeatIndex
                          ? Math.max(0, state.currentBeatIndex - 1)
                          : Math.min(state.currentBeatIndex, Math.max(0, nextBeats.length - 1));
                        onChange({ ...state, beats: nextBeats, currentBeatIndex: nextIndex });
                      }}
                      className="rounded-lg p-1 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                  <p className="mt-1 text-[9.5px] leading-relaxed text-slate-600">{beat.guidance}</p>
                </div>
              );
            })}
          </div>

          <div className="rounded-2xl border border-slate-200 bg-slate-50/70 p-3 space-y-1.5">
            <div className="flex gap-1.5">
              <input
                type="text"
                value={newTitle}
                onChange={(e) => setNewTitle(e.target.value.slice(0, 30))}
                placeholder="自定义追加节拍标题（如：雨夜摊牌）"
                className="min-w-0 flex-1 rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-[10px] outline-none focus:border-emerald-400"
              />
              <button type="button" onClick={handleAddBeat} className="shrink-0 rounded-xl bg-emerald-600 px-3 py-1.5 text-[10px] font-black text-white hover:bg-emerald-700">+ 追加</button>
            </div>
            <input
              type="text"
              value={newGuidance}
              onChange={(e) => setNewGuidance(e.target.value.slice(0, 140))}
              onKeyDown={(e) => { if (e.key === 'Enter') handleAddBeat(); }}
              placeholder="本节拍导演重点描述（告诉 AI 这一阶段应着重展开什么）"
              className="w-full rounded-xl border border-slate-200 bg-white px-2.5 py-1 text-[9.5px] outline-none focus:border-emerald-400"
            />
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
    <div className="fixed inset-0 z-[110] flex items-center justify-center bg-slate-900/55 p-3 backdrop-blur-xs" onClick={onClose}>
      <div className="flex max-h-[88vh] w-full max-w-lg flex-col overflow-hidden rounded-3xl border border-cyan-200/90 bg-white shadow-2xl" onClick={(e) => e.stopPropagation()}>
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
            <input type="text" value={locAtmos} onChange={(e) => setLocAtmos(e.target.value.slice(0, 120))} onKeyDown={(e) => { if (e.key === 'Enter') handleAdd(); }} placeholder="环境氛围描述（自动与当前位置建立双向通道）" className="w-full rounded-xl border border-slate-200 bg-white px-2.5 py-1 text-[9.5px] outline-none focus:border-cyan-400" />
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
    <div className="fixed inset-0 z-[111] flex items-center justify-center bg-slate-900/55 p-3 backdrop-blur-xs" onClick={onClose}>
      <div className="flex max-h-[88vh] w-full max-w-lg flex-col overflow-hidden rounded-3xl border border-pink-200/90 bg-white shadow-2xl" onClick={(e) => e.stopPropagation()}>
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
// 45. ST Character Speech Fingerprint Modal (Wave 23)
// ============================================================

export interface TavernSpeechStyleModalProps {
  open: boolean;
  charName: string;
  state: TavernSpeechStyleState;
  onChange: (next: TavernSpeechStyleState) => void;
  onClose: () => void;
}

export const TavernSpeechStyleModal: React.FC<TavernSpeechStyleModalProps> = ({
  open,
  charName,
  state,
  onChange,
  onClose,
}) => {
  const [newCatch, setNewCatch] = useState('');

  if (!open) return null;

  const patch = (partial: Partial<TavernSpeechStyleState>) => onChange({ ...state, enabled: true, ...partial });

  const handleAddCatch = () => {
    const clean = newCatch.trim().slice(0, 32);
    if (!clean) return;
    patch({ catchphrases: [...state.catchphrases, clean].slice(0, 12) });
    setNewCatch('');
  };

  const content = (
    <div className="fixed inset-0 z-[112] flex items-center justify-center bg-slate-900/55 p-3 backdrop-blur-xs" onClick={onClose}>
      <div className="flex max-h-[88vh] w-full max-w-lg flex-col overflow-hidden rounded-3xl border border-violet-200/90 bg-white shadow-2xl" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between border-b border-violet-100 bg-gradient-to-r from-violet-50 to-purple-50 px-4 py-3">
          <div>
            <h3 className="text-xs font-black text-slate-800">🗣️ 角色语言指纹与口癖锁 · {charName}</h3>
            <p className="mt-0.5 text-[9.5px] text-slate-500">按 @D1 锚定自称、称呼、句式与口癖，杜绝长对话滑向通用 AI 礼貌腔</p>
          </div>
          <div className="flex items-center gap-2">
            <label className="flex cursor-pointer items-center gap-1 rounded-full border border-violet-200 bg-white px-2.5 py-1 text-[9.5px] font-black text-violet-800">
              <input type="checkbox" checked={state.enabled} onChange={(e) => onChange({ ...state, enabled: e.target.checked })} className="h-3.5 w-3.5 accent-violet-600" />
              启用锚定
            </label>
            <button type="button" onClick={onClose} aria-label="关闭语言指纹" className="rounded-xl p-1.5 text-slate-400 hover:bg-white hover:text-slate-700"><X className="h-4 w-4" /></button>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto p-4 space-y-3" data-allow-scroll="true">
          <div className="flex flex-wrap gap-1.5">
            {SPEECH_STYLE_STARTERS.map((s) => (
              <button
                key={s.id}
                type="button"
                onClick={() => onChange(applySpeechStyleStarter(state, s.id))}
                className="rounded-full border border-violet-200 bg-violet-50/70 px-2.5 py-1 text-[9.5px] font-black text-violet-900 hover:bg-violet-100"
              >
                套用 {s.label}
              </button>
            ))}
          </div>

          <div className="grid grid-cols-2 gap-2 text-[10px]">
            <label className="space-y-0.5">
              <span className="font-bold text-slate-600">角色自称</span>
              <input type="text" value={state.selfPronoun} onChange={(e) => patch({ selfPronoun: e.target.value.slice(0, 24) })} placeholder="如：本小姐 / 在下 / 咱" className="w-full rounded-xl border border-slate-200 px-2.5 py-1.5 outline-none focus:border-violet-400" />
            </label>
            <label className="space-y-0.5">
              <span className="font-bold text-slate-600">称呼玩家</span>
              <input type="text" value={state.addressUserAs} onChange={(e) => patch({ addressUserAs: e.target.value.slice(0, 24) })} placeholder="如：前辈 / 阁下 / 笨蛋" className="w-full rounded-xl border border-slate-200 px-2.5 py-1.5 outline-none focus:border-violet-400" />
            </label>
          </div>

          <div className="space-y-2 text-[10px]">
            <label className="block space-y-0.5">
              <span className="font-bold text-slate-600">句式节奏与表达习惯</span>
              <input type="text" value={state.sentenceCadence} onChange={(e) => patch({ sentenceCadence: e.target.value.slice(0, 80) })} placeholder="如：短促冷淡、多反问、善留白停顿" className="w-full rounded-xl border border-slate-200 px-2.5 py-1.5 outline-none focus:border-violet-400" />
            </label>
            <label className="block space-y-0.5">
              <span className="font-bold text-slate-600">语气与方言特色</span>
              <input type="text" value={state.dialectOrTone} onChange={(e) => patch({ dialectOrTone: e.target.value.slice(0, 80) })} placeholder="如：语带微刺却藏不住关切 / 带些京味或关西腔" className="w-full rounded-xl border border-slate-200 px-2.5 py-1.5 outline-none focus:border-violet-400" />
            </label>
            <label className="block space-y-0.5">
              <span className="font-bold text-slate-600">语气禁区（绝对不说的话）</span>
              <input type="text" value={state.speechTaboos} onChange={(e) => patch({ speechTaboos: e.target.value.slice(0, 100) })} placeholder="如：绝不肉麻撒娇、绝不出现现代网络梗" className="w-full rounded-xl border border-slate-200 px-2.5 py-1.5 outline-none focus:border-violet-400" />
            </label>
          </div>

          <div className="rounded-2xl border border-slate-200 bg-slate-50/70 p-3 space-y-1.5">
            <div className="text-[10px] font-black text-slate-700">💬 标志性口癖列表</div>
            <div className="flex gap-1.5">
              <input type="text" value={newCatch} onChange={(e) => setNewCatch(e.target.value.slice(0, 32))} onKeyDown={(e) => { if (e.key === 'Enter') handleAddCatch(); }} placeholder="新增口癖（如：真是拿你没办法）" className="min-w-0 flex-1 rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-[10px] outline-none focus:border-violet-400" />
              <button type="button" onClick={handleAddCatch} className="shrink-0 rounded-xl bg-violet-600 px-3 py-1.5 text-[10px] font-black text-white hover:bg-violet-700">+ 添加</button>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {state.catchphrases.map((c, idx) => (
                <span key={`${c}_${idx}`} className="inline-flex items-center gap-1 rounded-full border border-violet-200 bg-white px-2.5 py-0.5 text-[9.5px] font-bold text-violet-900">
                  <span>「{c}」</span>
                  <button type="button" onClick={() => patch({ catchphrases: state.catchphrases.filter((_, i) => i !== idx) })} className="text-violet-400 hover:text-rose-600">×</button>
                </span>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
  return typeof document !== 'undefined' ? createPortal(content, document.body) : content;
};

// ============================================================
// 46. ST Faction Reputation & World Tension Modal (Wave 23)
// ============================================================

export interface TavernFactionsModalProps {
  open: boolean;
  state: TavernFactionsState;
  onChange: (next: TavernFactionsState) => void;
  onClose: () => void;
}

export const TavernFactionsModal: React.FC<TavernFactionsModalProps> = ({
  open,
  state,
  onChange,
  onClose,
}) => {
  const [facName, setFacName] = useState('');
  const [facNote, setFacNote] = useState('');

  if (!open) return null;

  const handleAdd = () => {
    if (!facName.trim()) return;
    onChange({
      ...state,
      enabled: true,
      factions: [...state.factions, { id: `fac_${Date.now()}`, name: facName.trim().slice(0, 28), reputation: 0, stanceNote: facNote.trim().slice(0, 80) || undefined }],
    });
    setFacName('');
    setFacNote('');
  };

  const content = (
    <div className="fixed inset-0 z-[113] flex items-center justify-center bg-slate-900/55 p-3 backdrop-blur-xs" onClick={onClose}>
      <div className="flex max-h-[88vh] w-full max-w-lg flex-col overflow-hidden rounded-3xl border border-amber-200/90 bg-white shadow-2xl" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between border-b border-amber-100 bg-gradient-to-r from-amber-50 to-yellow-50 px-4 py-3">
          <div>
            <h3 className="text-xs font-black text-slate-800">🏛️ 世界势力声望与全局紧张度</h3>
            <p className="mt-0.5 text-[9.5px] text-slate-500">管理阵营声望（-100~+100）与局势警戒度，按 @D{state.injectDepth} 注入世界格局</p>
          </div>
          <div className="flex items-center gap-2">
            <label className="flex cursor-pointer items-center gap-1 rounded-full border border-amber-200 bg-white px-2.5 py-1 text-[9.5px] font-black text-amber-800">
              <input type="checkbox" checked={state.enabled} onChange={(e) => onChange({ ...state, enabled: e.target.checked })} className="h-3.5 w-3.5 accent-amber-600" />
              启用注入
            </label>
            <button type="button" onClick={onClose} aria-label="关闭势力声望" className="rounded-xl p-1.5 text-slate-400 hover:bg-white hover:text-slate-700"><X className="h-4 w-4" /></button>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto p-4 space-y-3" data-allow-scroll="true">
          <div className="flex flex-wrap gap-1.5">
            {FACTION_STARTER_PACKS.map((p) => (
              <button key={p.id} type="button" onClick={() => onChange(applyFactionStarterPack(state, p.id))} className="rounded-full border border-amber-200 bg-amber-50/70 px-2.5 py-1 text-[9.5px] font-black text-amber-900 hover:bg-amber-100">
                载入 {p.label}
              </button>
            ))}
          </div>

          <div className="rounded-2xl border border-amber-200 bg-amber-50/50 p-3 space-y-1.5">
            <div className="flex items-center justify-between text-[10px] font-black text-amber-950">
              <span>🔥 {state.tensionLabel || '局势紧张度'}</span>
              <span>{state.worldTension} / 100</span>
            </div>
            <input type="range" min={0} max={100} value={state.worldTension} onChange={(e) => onChange({ ...state, enabled: true, worldTension: Number(e.target.value) || 0 })} className="w-full accent-amber-600" />
          </div>

          <div className="space-y-2">
            {state.factions.map((fac) => {
              const tier = deriveFactionStandingTier(fac.reputation);
              return (
                <div key={fac.id} className="rounded-2xl border border-slate-200 bg-white p-2.5 space-y-1.5 text-[10px]">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5">
                      <span className="font-black text-slate-800">{fac.name}</span>
                      <span className={`rounded-full px-2 py-0.5 text-[8.5px] font-black ${tier.colorClass}`}>{tier.label} ({fac.reputation > 0 ? `+${fac.reputation}` : fac.reputation})</span>
                    </div>
                    <div className="flex items-center gap-1">
                      <button type="button" onClick={() => onChange(adjustFactionReputation(state, fac.id, -10).next)} className="rounded-lg border border-slate-200 px-1.5 py-0.5 text-[9px] font-black text-rose-600 hover:bg-rose-50">-10</button>
                      <button type="button" onClick={() => onChange(adjustFactionReputation(state, fac.id, 10).next)} className="rounded-lg border border-slate-200 px-1.5 py-0.5 text-[9px] font-black text-emerald-700 hover:bg-emerald-50">+10</button>
                      <button type="button" onClick={() => onChange({ ...state, factions: state.factions.filter((x) => x.id !== fac.id) })} className="rounded-lg p-1 text-slate-400 hover:text-rose-600"><Trash2 className="h-3.5 w-3.5" /></button>
                    </div>
                  </div>
                  {fac.stanceNote && <p className="text-[9px] text-slate-500">{fac.stanceNote}</p>}
                </div>
              );
            })}
          </div>

          <div className="rounded-2xl border border-slate-200 bg-slate-50/70 p-3 space-y-1.5">
            <div className="flex gap-1.5">
              <input type="text" value={facName} onChange={(e) => setFacName(e.target.value.slice(0, 28))} placeholder="新增势力/组织名" className="min-w-0 flex-1 rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-[10px] outline-none focus:border-amber-400" />
              <button type="button" onClick={handleAdd} className="shrink-0 rounded-xl bg-amber-600 px-3 py-1.5 text-[10px] font-black text-white hover:bg-amber-700">+ 添加</button>
            </div>
            <input type="text" value={facNote} onChange={(e) => setFacNote(e.target.value.slice(0, 80))} onKeyDown={(e) => { if (e.key === 'Enter') handleAdd(); }} placeholder="势力立场/特征说明（可选）" className="w-full rounded-xl border border-slate-200 bg-white px-2.5 py-1 text-[9.5px] outline-none focus:border-amber-400" />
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
    <div className="fixed inset-0 z-[114] flex items-center justify-center bg-slate-900/55 p-3 backdrop-blur-xs" onClick={onClose}>
      <div className="flex max-h-[88vh] w-full max-w-lg flex-col overflow-hidden rounded-3xl border border-fuchsia-200/90 bg-white shadow-2xl" onClick={(e) => e.stopPropagation()}>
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
              <input type="text" value={note} onChange={(e) => setNote(e.target.value.slice(0, 100))} onKeyDown={(e) => { if (e.key === 'Enter') handleAdd(); }} placeholder="状态表现与剧情影响说明" className="min-w-0 flex-1 rounded-xl border border-slate-200 bg-white px-2.5 py-1 text-[9.5px] outline-none focus:border-fuchsia-400" />
              <button type="button" onClick={handleAdd} className="shrink-0 rounded-xl bg-fuchsia-600 px-3 py-1 text-[10px] font-black text-white hover:bg-fuchsia-700">+ 施加</button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
  return typeof document !== 'undefined' ? createPortal(content, document.body) : content;
};

// ============================================================
// 48. ST In-Universe Phone / Letters Inbox Modal (Wave 24)
// ============================================================

export interface TavernInWorldMessagesModalProps {
  open: boolean;
  charName: string;
  state: TavernInWorldMessagesState;
  onChange: (next: TavernInWorldMessagesState) => void;
  onClose: () => void;
}

export const TavernInWorldMessagesModal: React.FC<TavernInWorldMessagesModalProps> = ({
  open,
  charName,
  state,
  onChange,
  onClose,
}) => {
  const [sender, setSender] = useState('');
  const [channel, setChannel] = useState<InWorldMessageChannel>('sms');
  const [body, setBody] = useState('');

  if (!open) return null;

  const handleDeliver = () => {
    if (!body.trim()) return;
    onChange(deliverInWorldMessage(state, sender || charName, body, channel));
    setSender('');
    setBody('');
  };

  const content = (
    <div className="fixed inset-0 z-[115] flex items-center justify-center bg-slate-900/55 p-3 backdrop-blur-xs" onClick={onClose}>
      <div className="flex max-h-[88vh] w-full max-w-lg flex-col overflow-hidden rounded-3xl border border-blue-200/90 bg-white shadow-2xl" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between border-b border-blue-100 bg-gradient-to-r from-blue-50 to-sky-50 px-4 py-3">
          <div>
            <h3 className="text-xs font-black text-slate-800">📡 世界内通讯收件箱（短信 / 密信 / 快讯）</h3>
            <p className="mt-0.5 text-[9.5px] text-slate-500">投递外部来讯并按 @D{state.injectDepth} 注入剧情，触发角色即时反应</p>
          </div>
          <div className="flex items-center gap-2">
            <label className="flex cursor-pointer items-center gap-1 rounded-full border border-blue-200 bg-white px-2.5 py-1 text-[9.5px] font-black text-blue-800">
              <input type="checkbox" checked={state.enabled} onChange={(e) => onChange({ ...state, enabled: e.target.checked })} className="h-3.5 w-3.5 accent-blue-600" />
              启用联动
            </label>
            <button type="button" onClick={onClose} aria-label="关闭收件箱" className="rounded-xl p-1.5 text-slate-400 hover:bg-white hover:text-slate-700"><X className="h-4 w-4" /></button>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto p-4 space-y-3" data-allow-scroll="true">
          <div className="rounded-2xl border border-blue-200/80 bg-blue-50/40 p-3 space-y-1.5">
            <div className="flex flex-wrap gap-1.5">
              {(Object.keys(INWORLD_CHANNEL_META) as InWorldMessageChannel[]).map((ch) => (
                <button
                  key={ch}
                  type="button"
                  onClick={() => setChannel(ch)}
                  className={`rounded-full border px-2.5 py-0.5 text-[9px] font-black transition ${channel === ch ? 'border-blue-500 bg-blue-600 text-white' : 'border-slate-200 bg-white text-slate-600 hover:bg-blue-50'}`}
                >
                  {INWORLD_CHANNEL_META[ch].emoji} {INWORLD_CHANNEL_META[ch].label}
                </button>
              ))}
            </div>
            <div className="flex gap-1.5 text-[10px]">
              <input type="text" value={sender} onChange={(e) => setSender(e.target.value.slice(0, 28))} placeholder={`发件人（默认 ${charName} 或神秘人）`} className="w-40 rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 outline-none focus:border-blue-400" />
              <input type="text" value={body} onChange={(e) => setBody(e.target.value.slice(0, 300))} onKeyDown={(e) => { if (e.key === 'Enter') handleDeliver(); }} placeholder="输入短信/密信/新闻快讯内容…" className="min-w-0 flex-1 rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 outline-none focus:border-blue-400" />
              <button type="button" onClick={handleDeliver} className="shrink-0 rounded-xl bg-blue-600 px-3 py-1.5 font-black text-white hover:bg-blue-700">投递</button>
            </div>
          </div>

          <div className="space-y-2">
            {state.messages.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-blue-200 bg-blue-50/20 p-5 text-center text-[10px] text-slate-500">
                暂无世界内来讯，投递一条匿名短信或突发快讯打破剧情平静吧
              </div>
            ) : (
              state.messages.map((m) => {
                const ch = INWORLD_CHANNEL_META[m.channel] || INWORLD_CHANNEL_META.sms;
                return (
                  <div key={m.id} className={`rounded-2xl border p-2.5 text-[10px] ${m.unread ? 'border-blue-300 bg-blue-50/60' : 'border-slate-200 bg-white opacity-80'}`}>
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-1.5 font-black text-slate-800">
                        <span>{ch.emoji} {m.sender}</span>
                        {m.unread && <span className="rounded-full bg-blue-600 px-1.5 py-0.5 text-[8px] text-white">未读</span>}
                      </div>
                      <div className="flex items-center gap-1">
                        <button type="button" onClick={() => onChange(toggleInWorldMessageRead(state, m.id))} className="rounded-lg border border-slate-200 bg-white px-2 py-0.5 text-[8.5px] font-bold text-slate-600 hover:bg-slate-50">
                          {m.unread ? '标为已读' : '标为未读'}
                        </button>
                        <button type="button" onClick={() => onChange({ ...state, messages: state.messages.filter((x) => x.id !== m.id) })} className="rounded-lg p-1 text-slate-400 hover:text-rose-600"><Trash2 className="h-3.5 w-3.5" /></button>
                      </div>
                    </div>
                    <p className="mt-1 whitespace-pre-wrap leading-relaxed text-slate-700">{m.body}</p>
                  </div>
                );
              })
            )}
          </div>
        </div>
      </div>
    </div>
  );
  return typeof document !== 'undefined' ? createPortal(content, document.body) : content;
};

// ============================================================
// 49. ST Oaths, Promises & Deals Ledger Modal (Wave 24)
// ============================================================

export interface TavernContractsLedgerModalProps {
  open: boolean;
  charName: string;
  state: TavernContractsLedgerState;
  onChange: (next: TavernContractsLedgerState) => void;
  onClose: () => void;
}

export const TavernContractsLedgerModal: React.FC<TavernContractsLedgerModalProps> = ({
  open,
  charName,
  state,
  onChange,
  onClose,
}) => {
  const [kind, setKind] = useState<OathKind>('promise');
  const [parties, setParties] = useState(`${charName} × 玩家`);
  const [terms, setTerms] = useState('');
  const [penalty, setPenalty] = useState('');

  if (!open) return null;

  const handleAdd = () => {
    if (!terms.trim()) return;
    onChange(addOathEntry(state, terms, parties, kind, penalty));
    setTerms('');
    setPenalty('');
  };

  const content = (
    <div className="fixed inset-0 z-[116] flex items-center justify-center bg-slate-900/55 p-3 backdrop-blur-xs" onClick={onClose}>
      <div className="flex max-h-[88vh] w-full max-w-lg flex-col overflow-hidden rounded-3xl border border-indigo-200/90 bg-white shadow-2xl" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between border-b border-indigo-100 bg-gradient-to-r from-indigo-50 to-purple-50 px-4 py-3">
          <div>
            <h3 className="text-xs font-black text-slate-800">🤝 契约与誓约账本（Oaths & Promises）</h3>
            <p className="mt-0.5 text-[9.5px] text-slate-500">按 @D{state.injectDepth} 注入生效约定与违约余波，跨百轮绝不失信健忘</p>
          </div>
          <div className="flex items-center gap-2">
            <label className="flex cursor-pointer items-center gap-1 rounded-full border border-indigo-200 bg-white px-2.5 py-1 text-[9.5px] font-black text-indigo-800">
              <input type="checkbox" checked={state.enabled} onChange={(e) => onChange({ ...state, enabled: e.target.checked })} className="h-3.5 w-3.5 accent-indigo-600" />
              启用约束
            </label>
            <button type="button" onClick={onClose} aria-label="关闭誓约账本" className="rounded-xl p-1.5 text-slate-400 hover:bg-white hover:text-slate-700"><X className="h-4 w-4" /></button>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto p-4 space-y-3" data-allow-scroll="true">
          <div className="rounded-2xl border border-indigo-200/80 bg-indigo-50/40 p-3 space-y-1.5">
            <div className="flex flex-wrap gap-1.5">
              {(Object.keys(OATH_KIND_META) as OathKind[]).map((k) => (
                <button key={k} type="button" onClick={() => setKind(k)} className={`rounded-full border px-2.5 py-0.5 text-[9px] font-black ${kind === k ? 'border-indigo-500 bg-indigo-600 text-white' : 'border-slate-200 bg-white text-slate-600'}`}>
                  {OATH_KIND_META[k].emoji} {OATH_KIND_META[k].label}
                </button>
              ))}
            </div>
            <div className="flex gap-1.5 text-[10px]">
              <input type="text" value={parties} onChange={(e) => setParties(e.target.value.slice(0, 40))} placeholder="缔约双方" className="w-32 rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 outline-none" />
              <input type="text" value={terms} onChange={(e) => setTerms(e.target.value.slice(0, 180))} placeholder="约定/交易核心条款…" className="min-w-0 flex-1 rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 outline-none focus:border-indigo-400" />
            </div>
            <div className="flex gap-1.5 text-[10px]">
              <input type="text" value={penalty} onChange={(e) => setPenalty(e.target.value.slice(0, 100))} onKeyDown={(e) => { if (e.key === 'Enter') handleAdd(); }} placeholder="可选违约后果/代价（如：彻底决裂 / 丧失信任）" className="min-w-0 flex-1 rounded-xl border border-slate-200 bg-white px-2.5 py-1 outline-none" />
              <button type="button" onClick={handleAdd} className="shrink-0 rounded-xl bg-indigo-600 px-3 py-1 font-black text-white hover:bg-indigo-700">+ 立誓</button>
            </div>
          </div>

          <div className="space-y-2">
            {state.oaths.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-indigo-200 bg-indigo-50/20 p-5 text-center text-[10px] text-slate-500">
                暂无记录的誓约或交易条款
              </div>
            ) : (
              state.oaths.map((o) => {
                const kMeta = OATH_KIND_META[o.kind] || OATH_KIND_META.promise;
                const sMeta = OATH_STATUS_META[o.status];
                return (
                  <div key={o.id} className="rounded-2xl border border-slate-200 bg-white p-2.5 space-y-1.5 text-[10px]">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className={`rounded-full px-2 py-0.5 text-[8.5px] font-black ${sMeta.badgeClass}`}>{sMeta.label}</span>
                          <span className="font-black text-slate-800">{kMeta.emoji} {o.parties}</span>
                        </div>
                        <p className="mt-1 font-bold text-slate-700">{o.terms}</p>
                        {o.penalty && <p className="text-[9px] text-rose-600">违约代价：{o.penalty}</p>}
                      </div>
                      <button type="button" onClick={() => onChange({ ...state, oaths: state.oaths.filter((x) => x.id !== o.id) })} className="rounded-lg p-1 text-slate-400 hover:text-rose-600"><Trash2 className="h-3.5 w-3.5" /></button>
                    </div>
                    <div className="flex gap-1">
                      {(['active', 'fulfilled', 'broken'] as OathStatus[]).map((st) => (
                        <button key={st} type="button" onClick={() => onChange(setOathStatus(state, o.id, st))} className={`rounded-lg px-2 py-0.5 text-[8.5px] font-bold ${o.status === st ? 'bg-slate-800 text-white' : 'bg-slate-100 text-slate-500 hover:bg-slate-200'}`}>
                          {OATH_STATUS_META[st].label}
                        </button>
                      ))}
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>
      </div>
    </div>
  );
  return typeof document !== 'undefined' ? createPortal(content, document.body) : content;
};

// ============================================================
// 50. ST Character Psychological Profile Modal (Wave 24)
// ============================================================

export interface TavernPsychProfileModalProps {
  open: boolean;
  charName: string;
  state: TavernPsychProfileState;
  onChange: (next: TavernPsychProfileState) => void;
  onClose: () => void;
}

export const TavernPsychProfileModal: React.FC<TavernPsychProfileModalProps> = ({
  open,
  charName,
  state,
  onChange,
  onClose,
}) => {
  const [newTrig, setNewTrig] = useState('');
  const [newSoft, setNewSoft] = useState('');

  if (!open) return null;

  const patch = (p: Partial<TavernPsychProfileState>) => onChange({ ...state, enabled: true, ...p });

  const content = (
    <div className="fixed inset-0 z-[117] flex items-center justify-center bg-slate-900/55 p-3 backdrop-blur-xs" onClick={onClose}>
      <div className="flex max-h-[88vh] w-full max-w-lg flex-col overflow-hidden rounded-3xl border border-rose-200/90 bg-white shadow-2xl" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between border-b border-rose-100 bg-gradient-to-r from-rose-50 to-pink-50 px-4 py-3">
          <div>
            <h3 className="text-xs font-black text-slate-800">🧠 角色心理侧写、雷区与软肋 · {charName}</h3>
            <p className="mt-0.5 text-[9.5px] text-slate-500">按 @D2 注入执念、恐惧、防御机制、情绪雷区与心软软肋</p>
          </div>
          <div className="flex items-center gap-2">
            <label className="flex cursor-pointer items-center gap-1 rounded-full border border-rose-200 bg-white px-2.5 py-1 text-[9.5px] font-black text-rose-800">
              <input type="checkbox" checked={state.enabled} onChange={(e) => onChange({ ...state, enabled: e.target.checked })} className="h-3.5 w-3.5 accent-rose-600" />
              启用侧写
            </label>
            <button type="button" onClick={onClose} aria-label="关闭心理侧写" className="rounded-xl p-1.5 text-slate-400 hover:bg-white hover:text-slate-700"><X className="h-4 w-4" /></button>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto p-4 space-y-3 text-[10px]" data-allow-scroll="true">
          <div className="flex flex-wrap gap-1.5">
            {PSYCH_ARCHETYPE_STARTERS.map((a) => (
              <button key={a.id} type="button" onClick={() => onChange(applyPsychArchetype(state, a.id))} className="rounded-full border border-rose-200 bg-rose-50/70 px-2.5 py-1 text-[9.5px] font-black text-rose-900 hover:bg-rose-100">
                套用 {a.label}
              </button>
            ))}
          </div>

          <label className="block space-y-0.5">
            <span className="font-bold text-slate-600">🔥 内心核心执念/渴望</span>
            <input type="text" value={state.coreDesire} onChange={(e) => patch({ coreDesire: e.target.value.slice(0, 120) })} className="w-full rounded-xl border border-slate-200 px-2.5 py-1.5 outline-none focus:border-rose-400" />
          </label>
          <label className="block space-y-0.5">
            <span className="font-bold text-slate-600">🌑 最深层恐惧/忌讳</span>
            <input type="text" value={state.coreFear} onChange={(e) => patch({ coreFear: e.target.value.slice(0, 120) })} className="w-full rounded-xl border border-slate-200 px-2.5 py-1.5 outline-none focus:border-rose-400" />
          </label>
          <label className="block space-y-0.5">
            <span className="font-bold text-slate-600">🛡️ 心理防御机制</span>
            <input type="text" value={state.defenseMechanism} onChange={(e) => patch({ defenseMechanism: e.target.value.slice(0, 140) })} className="w-full rounded-xl border border-slate-200 px-2.5 py-1.5 outline-none focus:border-rose-400" />
          </label>

          <div className="rounded-2xl border border-rose-200/70 bg-rose-50/30 p-3 space-y-1.5">
            <div className="font-black text-rose-900">⚡ 情绪雷区（踩中即戒备/动怒）</div>
            <div className="flex gap-1.5">
              <input type="text" value={newTrig} onChange={(e) => setNewTrig(e.target.value.slice(0, 40))} onKeyDown={(e) => { if (e.key === 'Enter' && newTrig.trim()) { patch({ emotionalTriggers: [...state.emotionalTriggers, newTrig.trim()] }); setNewTrig(''); } }} placeholder="输入情绪雷区…" className="min-w-0 flex-1 rounded-xl border border-slate-200 bg-white px-2.5 py-1 outline-none" />
              <button type="button" onClick={() => { if (newTrig.trim()) { patch({ emotionalTriggers: [...state.emotionalTriggers, newTrig.trim()] }); setNewTrig(''); } }} className="rounded-xl bg-rose-600 px-2.5 py-1 font-black text-white">+</button>
            </div>
            <div className="flex flex-wrap gap-1">
              {state.emotionalTriggers.map((t, i) => (
                <span key={`${t}_${i}`} className="inline-flex items-center gap-1 rounded-full border border-rose-200 bg-white px-2 py-0.5 font-bold text-rose-800">
                  {t}
                  <button type="button" onClick={() => patch({ emotionalTriggers: state.emotionalTriggers.filter((_, idx) => idx !== i) })}>×</button>
                </span>
              ))}
            </div>
          </div>

          <div className="rounded-2xl border border-emerald-200/70 bg-emerald-50/30 p-3 space-y-1.5">
            <div className="font-black text-emerald-900">🌸 隐秘软肋（触及即心软动摇）</div>
            <div className="flex gap-1.5">
              <input type="text" value={newSoft} onChange={(e) => setNewSoft(e.target.value.slice(0, 40))} onKeyDown={(e) => { if (e.key === 'Enter' && newSoft.trim()) { patch({ softSpots: [...state.softSpots, newSoft.trim()] }); setNewSoft(''); } }} placeholder="输入软肋/心软点…" className="min-w-0 flex-1 rounded-xl border border-slate-200 bg-white px-2.5 py-1 outline-none" />
              <button type="button" onClick={() => { if (newSoft.trim()) { patch({ softSpots: [...state.softSpots, newSoft.trim()] }); setNewSoft(''); } }} className="rounded-xl bg-emerald-600 px-2.5 py-1 font-black text-white">+</button>
            </div>
            <div className="flex flex-wrap gap-1">
              {state.softSpots.map((s, i) => (
                <span key={`${s}_${i}`} className="inline-flex items-center gap-1 rounded-full border border-emerald-200 bg-white px-2 py-0.5 font-bold text-emerald-800">
                  {s}
                  <button type="button" onClick={() => patch({ softSpots: state.softSpots.filter((_, idx) => idx !== i) })}>×</button>
                </span>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
  return typeof document !== 'undefined' ? createPortal(content, document.body) : content;
};

// ============================================================
// 51. ST Story Milestones Polaroid Album Modal (Wave 24)
// ============================================================

export interface TavernMilestonesModalProps {
  open: boolean;
  charName: string;
  latestFloorNumber: number;
  latestExcerpt: string;
  state: TavernMilestonesState;
  onChange: (next: TavernMilestonesState) => void;
  onJumpToFloor?: (floorOneBased: number) => void;
  onClose: () => void;
}

export const TavernMilestonesModal: React.FC<TavernMilestonesModalProps> = ({
  open,
  charName,
  latestFloorNumber,
  latestExcerpt,
  state,
  onChange,
  onJumpToFloor,
  onClose,
}) => {
  const [title, setTitle] = useState('');
  const [summary, setSummary] = useState('');
  const [quote, setQuote] = useState('');

  if (!open) return null;

  const handleCapture = () => {
    if (!title.trim()) return;
    onChange(addStoryMilestone(state, title, summary || latestExcerpt, {
      quoteExcerpt: quote || undefined,
      floorRef: latestFloorNumber > 0 ? latestFloorNumber : undefined,
    }));
    setTitle('');
    setSummary('');
    setQuote('');
  };

  const content = (
    <div className="fixed inset-0 z-[118] flex items-center justify-center bg-slate-900/55 p-3 backdrop-blur-xs" onClick={onClose}>
      <div className="flex max-h-[88vh] w-full max-w-lg flex-col overflow-hidden rounded-3xl border border-amber-200/90 bg-white shadow-2xl" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between border-b border-amber-100 bg-gradient-to-r from-amber-50 to-orange-50 px-4 py-3">
          <div>
            <h3 className="text-xs font-black text-slate-800">📸 核心共同记忆与名场面纪念册 · {charName}</h3>
            <p className="mt-0.5 text-[9.5px] text-slate-500">按 @D{state.injectDepth} 注入永不遗忘的转折瞬间，百楼后依旧念念不忘</p>
          </div>
          <div className="flex items-center gap-2">
            <label className="flex cursor-pointer items-center gap-1 rounded-full border border-amber-200 bg-white px-2.5 py-1 text-[9.5px] font-black text-amber-800">
              <input type="checkbox" checked={state.enabled} onChange={(e) => onChange({ ...state, enabled: e.target.checked })} className="h-3.5 w-3.5 accent-amber-600" />
              启用铭记
            </label>
            <button type="button" onClick={onClose} aria-label="关闭纪念册" className="rounded-xl p-1.5 text-slate-400 hover:bg-white hover:text-slate-700"><X className="h-4 w-4" /></button>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto p-4 space-y-3" data-allow-scroll="true">
          <div className="rounded-2xl border border-amber-200/80 bg-amber-50/50 p-3 space-y-1.5 text-[10px]">
            <div className="flex gap-1.5">
              <input type="text" value={title} onChange={(e) => setTitle(e.target.value.slice(0, 40))} placeholder="名场面标题（如：雨夜钟楼共披风衣）" className="min-w-0 flex-1 rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 outline-none focus:border-amber-400" />
              <button type="button" onClick={handleCapture} className="shrink-0 rounded-xl bg-amber-600 px-3 py-1.5 font-black text-white hover:bg-amber-700">📸 定格 #{latestFloorNumber || 1}</button>
            </div>
            <input type="text" value={summary} onChange={(e) => setSummary(e.target.value.slice(0, 200))} placeholder="事件经过简述（留空自动摘录当前最新楼层）" className="w-full rounded-xl border border-slate-200 bg-white px-2.5 py-1 outline-none" />
            <input type="text" value={quote} onChange={(e) => setQuote(e.target.value.slice(0, 120))} onKeyDown={(e) => { if (e.key === 'Enter') handleCapture(); }} placeholder="可选铭记台词金句" className="w-full rounded-xl border border-slate-200 bg-white px-2.5 py-1 outline-none" />
          </div>

          <div className="space-y-2">
            {state.milestones.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-amber-200 bg-amber-50/20 p-5 text-center text-[10px] text-slate-500">
                还没有定格记忆瞬间，输入标题即可把当前高光楼层永久铭刻
              </div>
            ) : (
              state.milestones.map((ms) => (
                <div key={ms.id} className="rounded-2xl border border-amber-200/70 bg-white p-3 space-y-1 shadow-xs text-[10px]">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-black text-amber-950">📸 {ms.title}{ms.floorRef ? ` · #${ms.floorRef}楼` : ''}</span>
                    <div className="flex items-center gap-1">
                      {ms.floorRef && onJumpToFloor && (
                        <button type="button" onClick={() => { onJumpToFloor(ms.floorRef!); onClose(); }} className="rounded-lg bg-amber-100 px-2 py-0.5 text-[8.5px] font-black text-amber-800 hover:bg-amber-200">跳转</button>
                      )}
                      <button type="button" onClick={() => onChange({ ...state, milestones: state.milestones.filter((x) => x.id !== ms.id) })} className="rounded-lg p-1 text-slate-400 hover:text-rose-600"><Trash2 className="h-3.5 w-3.5" /></button>
                    </div>
                  </div>
                  <p className="leading-relaxed text-slate-700">{ms.summary}</p>
                  {ms.quoteExcerpt && <p className="italic text-amber-800">「{ms.quoteExcerpt}」</p>}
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
// 52. ST Response Structure Blueprint Modal (Wave 24)
// ============================================================

export interface TavernOutputBlueprintModalProps {
  open: boolean;
  state: TavernOutputBlueprintState;
  onChange: (next: TavernOutputBlueprintState) => void;
  onClose: () => void;
}

export const TavernOutputBlueprintModal: React.FC<TavernOutputBlueprintModalProps> = ({
  open,
  state,
  onChange,
  onClose,
}) => {
  if (!open) return null;

  const selectPreset = (presetId: OutputBlueprintPresetId) => {
    onChange({ ...state, enabled: presetId !== 'none', presetId });
  };

  const content = (
    <div className="fixed inset-0 z-[119] flex items-center justify-center bg-slate-900/55 p-3 backdrop-blur-xs" onClick={onClose}>
      <div className="flex max-h-[88vh] w-full max-w-lg flex-col overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-2xl" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between border-b border-slate-100 bg-gradient-to-r from-slate-50 to-indigo-50 px-4 py-3">
          <div>
            <h3 className="text-xs font-black text-slate-800">🎛️ 每轮回复结构蓝图（Output Blueprint）</h3>
            <p className="mt-0.5 text-[9.5px] text-slate-500">一键切换纯小说正文、正文+隐藏心声、电影分镜体、悬念钩子或私密手记</p>
          </div>
          <button type="button" onClick={onClose} aria-label="关闭结构蓝图" className="rounded-xl p-1.5 text-slate-400 hover:bg-white hover:text-slate-700"><X className="h-4 w-4" /></button>
        </div>

        <div className="flex-1 overflow-y-auto p-4 space-y-2.5" data-allow-scroll="true">
          <button
            type="button"
            onClick={() => selectPreset('none')}
            className={`w-full rounded-2xl border p-2.5 text-left transition ${!state.enabled || state.presetId === 'none' ? 'border-slate-500 bg-slate-100 text-slate-900' : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'}`}
          >
            <div className="text-[10.5px] font-black">⬜ 不施加额外结构蓝图（默认自由发挥）</div>
          </button>

          {OUTPUT_BLUEPRINT_PRESETS.map((p) => {
            const active = state.enabled && state.presetId === p.id;
            return (
              <button
                key={p.id}
                type="button"
                onClick={() => selectPreset(p.id)}
                className={`w-full rounded-2xl border p-3 text-left transition ${active ? 'border-indigo-500 bg-indigo-50/80 text-indigo-950 shadow-xs' : 'border-slate-200 bg-white text-slate-700 hover:bg-indigo-50/30'}`}
              >
                <div className="flex items-center justify-between text-[10.5px] font-black">
                  <span>{p.label}</span>
                  {active && <span className="rounded-full bg-indigo-600 px-2 py-0.5 text-[8px] text-white">生效中</span>}
                </div>
                <p className="mt-0.5 text-[9.5px] text-slate-500">{p.description}</p>
              </button>
            );
          })}

          <div className="rounded-2xl border border-slate-200 bg-slate-50/70 p-3 space-y-1.5">
            <div className="flex items-center justify-between">
              <span className="text-[10px] font-black text-slate-800">✍️ 自定义结构蓝图规则</span>
              <button
                type="button"
                onClick={() => selectPreset('custom')}
                className={`rounded-full px-2.5 py-0.5 text-[9px] font-black ${state.enabled && state.presetId === 'custom' ? 'bg-indigo-600 text-white' : 'border border-indigo-200 bg-white text-indigo-700'}`}
              >
                使用自定义
              </button>
            </div>
            <textarea
              rows={3}
              value={state.customInstruction}
              onChange={(e) => onChange({ ...state, enabled: true, presetId: 'custom', customInstruction: e.target.value.slice(0, 400) })}
              placeholder="例如：正文结尾附一行【环境声景：...】与一行【角色此刻真实心跳：...】"
              className="w-full rounded-xl border border-slate-200 bg-white p-2 text-[10px] outline-none focus:border-indigo-400"
            />
          </div>
        </div>
      </div>
    </div>
  );
  return typeof document !== 'undefined' ? createPortal(content, document.body) : content;
};

// ============================================================
// 25. 角色级独立主题配色 / 气泡样式覆盖弹窗
// ============================================================

export interface TavernCardThemeModalProps {
  open: boolean;
  cardName: string;
  value: TavernCardThemeOverride | null;
  onSave: (next: TavernCardThemeOverride | null) => void;
  onClose: () => void;
}

export const TavernCardThemeModal: React.FC<TavernCardThemeModalProps> = ({
  open,
  cardName,
  value,
  onSave,
  onClose,
}) => {
  const [draft, setDraft] = useState<TavernCardThemeOverride>(() => value || {});

  useEffect(() => {
    if (open) setDraft(value ? { ...value } : {});
  }, [open, value]);

  if (!open) return null;

  const updateField = <K extends keyof TavernCardThemeOverride>(key: K, nextVal: TavernCardThemeOverride[K]) => {
    setDraft((prev) => ({ ...prev, presetId: key === 'presetId' ? (nextVal as string) : prev.presetId, [key]: nextVal }));
  };

  const colorFields: Array<{ key: keyof TavernCardThemeOverride; label: string; fallback: string }> = [
    { key: 'accentColor', label: '主题强调色', fallback: '#ec4899' },
    { key: 'aiBubbleBg', label: 'AI 气泡底色', fallback: '#ffffff' },
    { key: 'aiBubbleText', label: 'AI 气泡字色', fallback: '#1e293b' },
    { key: 'userBubbleBg', label: '玩家气泡底色', fallback: '#fce7f3' },
    { key: 'userBubbleText', label: '玩家气泡字色', fallback: '#1e293b' },
    { key: 'dialogueColor', label: '台词引号色', fallback: '#db2777' },
    { key: 'italicsColor', label: '旁白斜体色', fallback: '#64748b' },
  ];

  const content = (
    <div
      className="fixed inset-0 z-[96] flex items-center justify-center bg-black/55 p-3 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        className="flex max-h-[86vh] w-full max-w-lg flex-col overflow-hidden rounded-3xl border border-pink-100 bg-white shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-pink-100 bg-gradient-to-r from-pink-50/80 to-violet-50/70 px-4 py-3">
          <div className="flex items-center gap-2">
            <Palette className="h-4 w-4 text-pink-500" />
            <span className="text-xs font-black text-slate-800">角色专属主题与气泡样式 · {cardName}</span>
          </div>
          <button type="button" onClick={onClose} aria-label="关闭" className="rounded-xl p-1.5 text-slate-400 hover:bg-white hover:text-slate-700">
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="overflow-y-auto p-4 space-y-4">
          <div className="space-y-1.5">
            <div className="text-[10.5px] font-black text-slate-700">一键精选皮肤预设（仅对当前角色生效）</div>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
              {TAVERN_CARD_THEME_PRESETS.map((preset) => {
                const active = draft.presetId === preset.id;
                return (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => setDraft({ ...preset.override, customCss: draft.customCss })}
                    className={`rounded-2xl border p-2.5 text-left transition ${
                      active
                        ? 'border-pink-400 bg-pink-50/70 shadow-xs'
                        : 'border-slate-200 bg-white hover:border-pink-200 hover:bg-slate-50'
                    }`}
                  >
                    <div className="flex items-center gap-2">
                      <span
                        className="h-3.5 w-3.5 shrink-0 rounded-full border border-black/10 shadow-xs"
                        style={{ backgroundColor: preset.swatch }}
                      />
                      <span className="text-[11px] font-black text-slate-800">{preset.name}</span>
                    </div>
                    <div className="mt-1 text-[9.5px] text-slate-500">{preset.badge}</div>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            <label className="space-y-1 text-[10px] font-bold text-slate-700">
              <span>对话排版模式</span>
              <select
                value={draft.chatDisplayMode || 'inherit'}
                onChange={(e) => updateField('chatDisplayMode', e.target.value as TavernCardThemeOverride['chatDisplayMode'])}
                className="w-full rounded-xl border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-[11px] text-slate-800 outline-none focus:border-pink-400 focus:bg-white"
              >
                <option value="inherit">继承全局设置</option>
                <option value="bubbles">气泡对话模式</option>
                <option value="document">轻小说文档模式</option>
                <option value="single">单屏视觉小说模式</option>
              </select>
            </label>
            <label className="space-y-1 text-[10px] font-bold text-slate-700">
              <span>头像外观形状</span>
              <select
                value={draft.avatarShape || 'inherit'}
                onChange={(e) => updateField('avatarShape', e.target.value as TavernCardThemeOverride['avatarShape'])}
                className="w-full rounded-xl border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-[11px] text-slate-800 outline-none focus:border-pink-400 focus:bg-white"
              >
                <option value="inherit">继承全局设置</option>
                <option value="circle">经典圆形头像</option>
                <option value="rounded">圆角方形头像</option>
                <option value="portrait">竖幅立绘卡</option>
              </select>
            </label>
          </div>

          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-[10px] font-bold text-slate-700">
              <span>气泡圆角弧度</span>
              <span className="font-mono text-pink-600">{draft.bubbleRadius ?? 18}px</span>
            </div>
            <input
              type="range"
              min={6}
              max={28}
              step={1}
              value={draft.bubbleRadius ?? 18}
              onChange={(e) => updateField('bubbleRadius', Number(e.target.value))}
              className="w-full accent-pink-500"
            />
          </div>

          <div className="space-y-1.5">
            <div className="text-[10.5px] font-black text-slate-700">精细调色盘（可选）</div>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
              {colorFields.map((field) => {
                const current = (draft[field.key] as string | undefined) || '';
                return (
                  <label key={field.key} className="flex items-center justify-between gap-1.5 rounded-xl border border-slate-200 bg-slate-50/70 px-2.5 py-1.5 text-[10px] font-bold text-slate-700">
                    <span className="truncate">{field.label}</span>
                    <div className="flex items-center gap-1">
                      <input
                        type="color"
                        value={current || field.fallback}
                        onChange={(e) => updateField(field.key, e.target.value as never)}
                        className="h-5 w-6 cursor-pointer rounded border-0 bg-transparent p-0"
                      />
                      {current && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.preventDefault();
                            updateField(field.key, undefined as never);
                          }}
                          className="text-[9px] text-slate-400 hover:text-rose-500"
                          title="清除该项配色"
                        >
                          ×
                        </button>
                      )}
                    </div>
                  </label>
                );
              })}
            </div>
          </div>

          <div className="space-y-1">
            <label className="text-[10px] font-black text-slate-700">角色专属补充 CSS（自动安全净化，禁用外部资源）</label>
            <textarea
              rows={3}
              value={draft.customCss || ''}
              onChange={(e) => updateField('customCss', e.target.value)}
              placeholder=".tavern-chat-root .liquid-bubble-ai { box-shadow: 0 8px 24px rgba(236,72,153,0.14); }"
              className="w-full rounded-2xl border border-slate-200 bg-slate-50/70 p-2.5 font-mono text-[10.5px] text-slate-800 outline-none focus:border-pink-400 focus:bg-white"
            />
          </div>
        </div>

        <div className="flex items-center justify-between gap-2 border-t border-pink-100 bg-slate-50/80 px-4 py-3">
          <button
            type="button"
            onClick={() => {
              onSave(null);
              onClose();
            }}
            className="flex items-center gap-1 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-[10.5px] font-bold text-slate-600 hover:bg-rose-50 hover:text-rose-600"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            恢复全局默认
          </button>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-[10.5px] font-bold text-slate-600"
            >
              取消
            </button>
            <button
              type="button"
              onClick={() => {
                onSave(draft);
                onClose();
              }}
              className="flex items-center gap-1 rounded-xl bg-gradient-to-r from-pink-500 to-violet-500 px-4 py-1.5 text-[10.5px] font-black text-white shadow-sm active:scale-95"
            >
              <Check className="h-3.5 w-3.5" />
              保存此角色皮肤
            </button>
          </div>
        </div>
      </div>
    </div>
  );
  return typeof document !== 'undefined' ? createPortal(content, document.body) : content;
};

// ============================================================
// Wave 27: AI 伴聊多模式画图引擎 & 画风预设弹窗 (ST SD Imagine)
// ============================================================

export interface TavernImagineModalProps {
  open: boolean;
  cardId?: string;
  charName: string;
  charDescription?: string;
  scenario?: string;
  lastMessage?: string;
  userPersona?: string;
  generating: boolean;
  onGenerate: (params: {
    mode: TavernImagineMode;
    prompt: string;
    negativePrompt: string;
    styleName: string;
    setAsWallpaper?: boolean;
  }) => Promise<void> | void;
  onClose: () => void;
}

export const TavernImagineModal: React.FC<TavernImagineModalProps> = ({
  open,
  cardId,
  charName,
  charDescription,
  scenario,
  lastMessage,
  userPersona,
  generating,
  onGenerate,
  onClose,
}) => {
  const [styleSettings, setStyleSettings] = useState(() => loadTavernImageStyleSettings());
  const [mode, setMode] = useState<TavernImagineMode>('last');
  const [freeSubject, setFreeSubject] = useState('');
  const [cardAppearance, setCardAppearance] = useState(() => getCardImagePrompt(cardId));
  const [showAppearanceEditor, setShowAppearanceEditor] = useState(false);
  const [appearanceSaveFailed, setAppearanceSaveFailed] = useState(false);
  const [promptOverride, setEditedPrompt] = useState<string | null>(null);
  const [negativeOverride, setEditedNegative] = useState<string | null>(null);
  const [showNewStyleForm, setShowNewStyleForm] = useState(false);
  const [newStyleName, setNewStyleName] = useState('');
  const [newStylePrefix, setNewStylePrefix] = useState('');
  const [newStyleNeg, setNewStyleNeg] = useState('');

  useEffect(() => {
    if (!open) return;
    setCardAppearance(getCardImagePrompt(cardId));
    setAppearanceSaveFailed(false);
    setEditedPrompt(null);
    setEditedNegative(null);
  }, [open, cardId]);

  const allStyles = useMemo(() => listAllTavernImageStylePresets(styleSettings), [styleSettings]);
  const activeStyle: TavernImageStylePreset = useMemo(
    () => allStyles.find((s) => s.id === styleSettings.activeStyleId) || allStyles[0],
    [allStyles, styleSettings.activeStyleId],
  );

  const composed = useMemo(() => composeImaginePrompt({
    mode,
    cardId,
    cardAppearancePrompt: cardAppearance,
    charName,
    charDescription,
    scenario,
    lastMessage,
    userPersona,
    freeSubject,
    stylePreset: activeStyle,
  }), [mode, cardId, cardAppearance, charName, charDescription, scenario, lastMessage, userPersona, freeSubject, activeStyle]);

  const editedPrompt = promptOverride ?? composed.prompt;
  const editedNegative = negativeOverride ?? composed.negativePrompt;
  const updateAppearance = (field: 'positive' | 'negative', value: string, normalizeDraft = false) => {
    if (!cardId) return;
    const next = { ...cardAppearance, [field]: value.slice(0, MAX_CARD_IMAGE_PROMPT_LENGTH) };
    const result = saveCardImagePromptChecked(cardId, next);
    setCardAppearance(normalizeDraft ? result.prompt : next);
    setAppearanceSaveFailed(!result.saved);
  };

  if (!open) return null;

  const updateSettings = (patch: Partial<typeof styleSettings>) => {
    const saved = saveTavernImageStyleSettings({ ...styleSettings, ...patch });
    setStyleSettings(saved);
  };

  const handleAddCustomStyle = () => {
    const name = newStyleName.trim();
    if (!name || !newStylePrefix.trim()) return;
    const nextPreset: TavernImageStylePreset = {
      id: `custom_style_${Date.now()}`,
      name: name.slice(0, 40),
      badge: '自定义',
      prefix: newStylePrefix.trim().slice(0, 600),
      negative: newStyleNeg.trim().slice(0, 600),
    };
    const saved = saveTavernImageStyleSettings({
      ...styleSettings,
      activeStyleId: nextPreset.id,
      customStyles: [nextPreset, ...styleSettings.customStyles].slice(0, 20),
    });
    setStyleSettings(saved);
    setNewStyleName('');
    setNewStylePrefix('');
    setNewStyleNeg('');
    setShowNewStyleForm(false);
  };

  const handleRemoveCustomStyle = (id: string) => {
    const remaining = styleSettings.customStyles.filter((s) => s.id !== id);
    const saved = saveTavernImageStyleSettings({
      ...styleSettings,
      activeStyleId: styleSettings.activeStyleId === id ? 'anime_rich' : styleSettings.activeStyleId,
      customStyles: remaining,
    });
    setStyleSettings(saved);
  };

  const effectivePrompt = (styleSettings.interactiveMode ? editedPrompt : composed.prompt).trim();
  const effectiveNeg = (styleSettings.interactiveMode ? editedNegative : composed.negativePrompt).trim();

  const content = (
    <div
      className="fixed inset-0 z-[120] flex items-end sm:items-center justify-center bg-slate-900/55 p-2 sm:p-4 backdrop-blur-xs"
      onClick={onClose}
    >
      <div
        className="flex max-h-[88vh] w-full max-w-lg flex-col overflow-hidden rounded-3xl border border-pink-200 bg-white shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-pink-100 bg-gradient-to-r from-pink-50 via-violet-50 to-sky-50 px-4 py-3">
          <div className="flex items-center gap-2">
            <ImageIcon className="h-4 w-4 text-pink-600" />
            <div>
              <h3 className="text-xs font-black text-slate-800">AI 伴聊多模式画图引擎（/imagine）</h3>
              <p className="text-[9.5px] text-slate-500">支持 6 种取景模式、画风预设库、生图前精修与一键设聊天壁纸</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="关闭画图弹窗"
            className="rounded-xl p-1 text-slate-400 hover:bg-white/80 hover:text-slate-700"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex-1 space-y-3 overflow-y-auto p-4 text-slate-700">
          {/* 1. 6 种取景模式 */}
          <div className="space-y-1.5">
            <div className="text-[10.5px] font-black text-slate-700">1. 选择取景模式</div>
            <div className="grid grid-cols-3 gap-1.5">
              {TAVERN_IMAGINE_MODES.map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => setMode(m.id)}
                  className={`rounded-2xl border p-2 text-left transition ${
                    mode === m.id
                      ? 'border-pink-400 bg-pink-50 text-pink-800 shadow-xs'
                      : 'border-slate-200 bg-white text-slate-700 hover:border-pink-200 hover:bg-pink-50/40'
                  }`}
                >
                  <div className="flex items-center gap-1 text-[10.5px] font-black">
                    <span>{m.icon}</span>
                    <span className="truncate">{m.shortLabel}</span>
                  </div>
                  <p className="mt-0.5 line-clamp-2 text-[8.5px] leading-snug text-slate-500">{m.description}</p>
                </button>
              ))}
            </div>
          </div>

          {/* 自由词输入 */}
          {mode === 'free_extend' && (
            <div className="space-y-1">
              <label className="text-[10px] font-black text-slate-700">自由画面描述词（中文或英文均可）</label>
              <input
                value={freeSubject}
                onChange={(e) => setFreeSubject(e.target.value)}
                placeholder="例如：雨夜霓虹街角打着透明雨伞回眸微笑"
                className="w-full rounded-xl border border-pink-200 bg-white px-3 py-2 text-xs text-slate-800 outline-none focus:border-pink-400"
              />
            </div>
          )}

          {/* 2. 画风预设库 */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <span className="text-[10.5px] font-black text-slate-700">2. 画风预设库</span>
              <button
                type="button"
                onClick={() => setShowNewStyleForm((v) => !v)}
                className="flex items-center gap-1 rounded-lg border border-violet-200 bg-violet-50 px-2 py-0.5 text-[9.5px] font-bold text-violet-700 hover:bg-violet-100"
              >
                <Plus className="h-3 w-3" />
                {showNewStyleForm ? '收起' : '新增画风'}
              </button>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {allStyles.map((style) => {
                const selected = activeStyle.id === style.id;
                return (
                  <div
                    key={style.id}
                    className={`inline-flex items-center rounded-xl border text-[10px] font-bold transition ${
                      selected
                        ? 'border-violet-400 bg-violet-600 text-white shadow-xs'
                        : 'border-slate-200 bg-white text-slate-700 hover:border-violet-300'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => updateSettings({ activeStyleId: style.id })}
                      className="px-2.5 py-1 text-left"
                    >
                      <span>{style.name}</span>
                      <span className={`ml-1 text-[8.5px] ${selected ? 'text-violet-100' : 'text-slate-400'}`}>
                        {style.badge}
                      </span>
                    </button>
                    {!style.builtIn && (
                      <button
                        type="button"
                        onClick={() => handleRemoveCustomStyle(style.id)}
                        aria-label={`删除画风 ${style.name}`}
                        className={`pr-2 text-[10px] ${selected ? 'text-violet-100 hover:text-white' : 'text-slate-400 hover:text-rose-500'}`}
                      >
                        ×
                      </button>
                    )}
                  </div>
                );
              })}
            </div>

            {showNewStyleForm && (
              <div className="space-y-1.5 rounded-2xl border border-violet-200 bg-violet-50/50 p-2.5">
                <input
                  value={newStyleName}
                  onChange={(e) => setNewStyleName(e.target.value)}
                  placeholder="画风名称（如：赛博霓虹厚涂）"
                  className="w-full rounded-xl border border-violet-200 bg-white px-2.5 py-1.5 text-[11px] outline-none"
                />
                <input
                  value={newStylePrefix}
                  onChange={(e) => setNewStylePrefix(e.target.value)}
                  placeholder="正面画风起手词（英文 tag，逗号分隔）"
                  className="w-full rounded-xl border border-violet-200 bg-white px-2.5 py-1.5 font-mono text-[10.5px] outline-none"
                />
                <input
                  value={newStyleNeg}
                  onChange={(e) => setNewStyleNeg(e.target.value)}
                  placeholder="负向提示词（可选）"
                  className="w-full rounded-xl border border-violet-200 bg-white px-2.5 py-1.5 font-mono text-[10.5px] outline-none"
                />
                <button
                  type="button"
                  disabled={!newStyleName.trim() || !newStylePrefix.trim()}
                  onClick={handleAddCustomStyle}
                  className="w-full rounded-xl bg-violet-600 py-1.5 text-[10.5px] font-black text-white disabled:opacity-40"
                >
                  保存并应用自定义画风
                </button>
              </div>
            )}
          </div>

          {/* 2.5 角色专属固定外貌词（跨轮防换头） + 对话自然语言触发生图 */}
          {cardId && (
            <div className="space-y-1.5 rounded-2xl border border-pink-200/80 bg-pink-50/40 p-2.5">
              <div className="flex items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={() => setShowAppearanceEditor((v) => !v)}
                  className="flex items-center gap-1.5 text-left text-[10.5px] font-black text-pink-800"
                >
                  <span>🎨 角色固定外貌词（防跨轮换头）</span>
                  {!appearanceSaveFailed && (cardAppearance.positive || cardAppearance.negative) && (
                    <span className="rounded-full bg-pink-500 px-1.5 py-0.5 text-[8.5px] font-bold text-white">已锁定</span>
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => setShowAppearanceEditor((v) => !v)}
                  className="rounded-lg border border-pink-200 bg-white px-2 py-0.5 text-[9.5px] font-bold text-pink-700 hover:bg-pink-50"
                >
                  {showAppearanceEditor ? '收起' : '编辑外貌锁'}
                </button>
              </div>
              {appearanceSaveFailed && <p role="alert" className="text-[10px] text-rose-700">外貌锁未保存，当前只在此弹窗生效。</p>}
              {showAppearanceEditor ? (
                <div className="space-y-1.5 pt-1">
                  <textarea
                    rows={2}
                    value={cardAppearance.positive}
                    maxLength={MAX_CARD_IMAGE_PROMPT_LENGTH}
                    onChange={(e) => updateAppearance('positive', e.target.value)}
                    onBlur={(e) => updateAppearance('positive', e.target.value, true)}
                    placeholder="角色固定外貌/发色/瞳色/服饰提示词（如：silver long hair, crimson eyes, gothic black lace dress）"
                    className="w-full rounded-xl border border-pink-200 bg-white p-2 font-mono text-[10px] text-slate-800 outline-none focus:border-pink-400"
                  />
                  <input
                    value={cardAppearance.negative}
                    maxLength={MAX_CARD_IMAGE_PROMPT_LENGTH}
                    onChange={(e) => updateAppearance('negative', e.target.value)}
                    onBlur={(e) => updateAppearance('negative', e.target.value, true)}
                    placeholder="角色专属负向词（可选，如：short hair, glasses, modern clothes）"
                    className="w-full rounded-xl border border-pink-200 bg-white px-2.5 py-1.5 font-mono text-[10px] text-slate-700 outline-none focus:border-pink-400"
                  />
                  <p className="text-[9px] text-slate-500">自动保存于「{charName}」名下，每次人物出图自动注入（场景空镜自动跳过）。</p>
                </div>
              ) : (
                <p className="truncate font-mono text-[9px] text-slate-500">
                  {cardAppearance.positive ? `正面锁：${cardAppearance.positive}` : '未设置固定外貌词，点右侧「编辑外貌锁」锁定角色发色/瞳色/穿搭'}
                </p>
              )}
            </div>
          )}

          <label className="flex items-center justify-between gap-2 rounded-2xl border border-sky-200/80 bg-sky-50/50 px-3 py-2 text-[10.5px] font-bold text-sky-900 cursor-pointer">
            <span>
              💬 对话自然语言触发生图（说「发张自拍」「画一张…」自动伴聊出图）
            </span>
            <input
              type="checkbox"
              checked={styleSettings.naturalChatTrigger === true}
              onChange={(e) => updateSettings({ naturalChatTrigger: e.target.checked })}
              className="h-3.5 w-3.5 shrink-0 accent-sky-600"
            />
          </label>

          {/* 3. 交互式 Prompt 精修模式 */}
          <div className="space-y-1.5 rounded-2xl border border-slate-200 bg-slate-50/75 p-3">
            <label className="flex items-center justify-between text-[10.5px] font-black text-slate-700">
              <span>3. 生图前手动精修 Prompt（Interactive Mode）</span>
              <input
                type="checkbox"
                checked={styleSettings.interactiveMode}
                onChange={(e) => updateSettings({ interactiveMode: e.target.checked })}
                className="accent-pink-500"
              />
            </label>
            {styleSettings.interactiveMode ? (
              <div className="space-y-1.5">
                <textarea
                  rows={3}
                  value={editedPrompt}
                  onChange={(e) => setEditedPrompt(e.target.value)}
                  className="w-full rounded-xl border border-pink-200 bg-white p-2 font-mono text-[10px] leading-relaxed text-slate-800 outline-none focus:border-pink-400"
                />
                <input
                  value={editedNegative}
                  onChange={(e) => setEditedNegative(e.target.value)}
                  placeholder="负向词（Negative Prompt）"
                  className="w-full rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 font-mono text-[10px] text-slate-600 outline-none"
                />
                {(promptOverride !== null || negativeOverride !== null) && (
                  <button type="button" onClick={() => { setEditedPrompt(null); setEditedNegative(null); }}
                    className="text-[10px] font-bold text-pink-700">恢复推荐提示词</button>
                )}
              </div>
            ) : (
              <p className="line-clamp-3 rounded-xl bg-white/90 px-2.5 py-1.5 font-mono text-[9.5px] leading-relaxed text-slate-500">
                {composed.prompt}
              </p>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-pink-100 bg-slate-50/90 px-4 py-3">
          {mode === 'background' ? (
            <button
              type="button"
              disabled={generating || !effectivePrompt}
              onClick={() => void onGenerate({
                mode,
                prompt: effectivePrompt,
                negativePrompt: effectiveNeg,
                styleName: activeStyle.name,
                setAsWallpaper: true,
              })}
              className="flex flex-1 items-center justify-center gap-1 rounded-xl border border-sky-300 bg-sky-50 px-3 py-2 text-[10.5px] font-black text-sky-700 hover:bg-sky-100 disabled:opacity-40 active:scale-95"
            >
              <Sparkles className="h-3.5 w-3.5" />
              {generating ? '绘制中…' : '🖼️ 生成并设为聊天壁纸'}
            </button>
          ) : (
            <span className="text-[9.5px] text-slate-400">命令快捷：/imagine face / bg / free ...</span>
          )}
          <button
            type="button"
            disabled={generating || !effectivePrompt}
            onClick={() => void onGenerate({
              mode,
              prompt: effectivePrompt,
              negativePrompt: effectiveNeg,
              styleName: activeStyle.name,
              setAsWallpaper: false,
            })}
            className="flex flex-1 items-center justify-center gap-1 rounded-xl bg-gradient-to-r from-pink-500 via-rose-500 to-violet-500 px-4 py-2 text-[10.5px] font-black text-white shadow-sm disabled:opacity-40 active:scale-95"
          >
            <ImageIcon className="h-3.5 w-3.5" />
            {generating ? '正在生成画面…' : '🎨 立即生成并插入对话'}
          </button>
        </div>
      </div>
    </div>
  );
  return typeof document !== 'undefined' ? createPortal(content, document.body) : content;
};


// ============================================================
// ST 1.19 可视化「宏指令浏览器 & 实时沙盒预览 (MacroBrowser)」
// ============================================================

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
