import React, { Suspense, lazy, useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { BookOpen, Code2, Download, Eye, Image as ImageIcon, Pencil, Plus, Save, Sparkles, Upload, Volume2, WandSparkles, X } from 'lucide-react';
import { DelimitedListInput } from './DelimitedListInput';
import type { TavernStore } from '../../core/tavern/tavernData';
import type { TavernCharacterCard, TavernEmotionKey } from '../../core/tavern/tavernTypes';
import {
  SUGGESTED_DESCRIPTION_STAGES,
  buildCardPatchFromDescriptionVariant,
  deleteCardDescriptionVariant,
  diffCardAgainstVariant,
  loadCardDescriptionVariants,
  saveCardDescriptionVariant,
  snapshotCardAsDescriptionVariant,
  type TavernDescriptionVariant,
} from '../../core/tavern/tavernAlternateDescriptions';
import { type TavernCardCustomExpressionsMap } from '../../core/tavern/tavernEmotions';
import {
  buildAlternateGreetingPrompt,
  forkTavernCardVariant,
  parseAlternateGreetingReply,
} from '../../core/tavern/tavernCardWriter';
import { auditTavernCharacterCard } from '../../core/tavern/tavernCardLinter';
import { buildTavernAuxiliaryLlmGenerationOptions } from '../../core/tavern/tavernConnectionProfiles';
import { getTavernCardOverride, saveTavernCardOverride } from '../../core/tavern/tavernCardOverrides';
import { isNonComposingEnter } from '../../utils/ime';

const TavernCardStudioAdvancedSteps = lazy(() => import('./TavernCardStudioAdvancedSteps').then((m) => ({ default: m.TavernCardStudioAdvancedSteps })));

export interface TavernCardStudioModalProps {
  editingCard: TavernCharacterCard;
  setEditingCard: React.Dispatch<React.SetStateAction<TavernCharacterCard | null>>;
  store: TavernStore;
  cards: TavernCharacterCard[];
  setCards: React.Dispatch<React.SetStateAction<TavernCharacterCard[]>>;
  llmConfig: any;
  safetyConfig: any;
  studioStep: any;
  setStudioStep: React.Dispatch<React.SetStateAction<any>>;
  isStudioDirty: boolean;
  studioTokenBreakdown: any;
  studioLockOptions: any;
  studioKeywordDrafts: Record<string, string>;
  setStudioKeywordDrafts: React.Dispatch<React.SetStateAction<Record<string, string>>>;
  studioGalleryDraft: string;
  setStudioGalleryDraft: React.Dispatch<React.SetStateAction<string>>;
  studioSuggestedRepliesDraft: string;
  setStudioSuggestedRepliesDraft: React.Dispatch<React.SetStateAction<string>>;
  studioWbSearch: string;
  setStudioWbSearch: React.Dispatch<React.SetStateAction<string>>;
  expandedStudioWbIds: Record<string, boolean>;
  setExpandedStudioWbIds: React.Dispatch<React.SetStateAction<Record<string, boolean>>>;
  altDescNameDraft: string;
  setAltDescNameDraft: React.Dispatch<React.SetStateAction<string>>;
  altDescVersion: number;
  setAltDescVersion: React.Dispatch<React.SetStateAction<number>>;
  altGreetingHint: string;
  setAltGreetingHint: React.Dispatch<React.SetStateAction<string>>;
  generatingAltGreeting: boolean;
  setGeneratingAltGreeting: React.Dispatch<React.SetStateAction<boolean>>;
  altGreetingRequestRef: React.MutableRefObject<AbortController | null>;
  generatingFieldKey: string | null;
  avatarUploadError: string | null;
  setAvatarUploadError: React.Dispatch<React.SetStateAction<string | null>>;
  visualUploadError: string | null;
  setVisualUploadError: React.Dispatch<React.SetStateAction<string | null>>;
  avatarFileInputRef: React.RefObject<HTMLInputElement>;
  wallpaperFileInputRef: React.RefObject<HTMLInputElement>;
  spriteFileInputRef: React.RefObject<HTMLInputElement>;
  customExprFileInputRef: React.RefObject<HTMLInputElement>;
  customExpressions: TavernCardCustomExpressionsMap;
  setCustomExpressions: React.Dispatch<React.SetStateAction<TavernCardCustomExpressionsMap>>;
  newCustomExprTag: string;
  setNewCustomExprTag: React.Dispatch<React.SetStateAction<string>>;
  exprPackProgress: any;
  exprPackAbortRef: React.MutableRefObject<AbortController | null>;
  currentTtsLabel: string;
  currentTtsVoiceOptions: any[];
  currentTtsVoiceProfiles: any[];
  setShowV3AssetsModal: React.Dispatch<React.SetStateAction<boolean>>;
  closeStudioEditor: (force?: boolean) => void;
  saveStudioCard: () => void;
  updateEditingCard: <K extends keyof TavernCharacterCard>(field: K, value: TavernCharacterCard[K]) => void;
  handleAiFillNextField: () => void | Promise<void>;
  handleGenerateSingleField: (field: any) => Promise<void>;
  handleExportCard: (event: React.MouseEvent, card: TavernCharacterCard) => Promise<void>;
  handleAvatarUpload: (event: React.ChangeEvent<HTMLInputElement>) => Promise<void>;
  handleWallpaperUpload: (event: React.ChangeEvent<HTMLInputElement>) => Promise<void>;
  handleSpriteUpload: (event: React.ChangeEvent<HTMLInputElement>) => Promise<void>;
  handleCustomExprFileUpload: (event: React.ChangeEvent<HTMLInputElement>) => Promise<void>;
  handleBatchGenerateMissingExpressions: () => Promise<void>;
  triggerUploadSprite: (emotion: TavernEmotionKey) => void;
  triggerUploadCustomExpr: (tag: string) => void;
  removeSprite: (emotion: TavernEmotionKey) => void;
  removeWallpaper: () => void;
  renderFieldHeader: (label: string, fieldKey: any, customAiLabel?: string) => React.ReactNode;
  showNotice: (msg: string) => void;
  onForkStudioCard?: (forked: TavernCharacterCard) => void;
  onOverrideDirtyChange?: (dirty: boolean) => void;
  flushOverrideDraftsRef?: React.MutableRefObject<(() => void) | null>;
}

export const TavernCardStudioModal: React.FC<TavernCardStudioModalProps> = ({
  editingCard,
  setEditingCard,
  store,
  cards,
  setCards,
  llmConfig,
  safetyConfig,
  studioStep,
  setStudioStep,
  isStudioDirty,
  studioTokenBreakdown,
  studioLockOptions,
  studioKeywordDrafts,
  setStudioKeywordDrafts,
  studioGalleryDraft,
  setStudioGalleryDraft,
  studioSuggestedRepliesDraft,
  setStudioSuggestedRepliesDraft,
  studioWbSearch,
  setStudioWbSearch,
  expandedStudioWbIds,
  setExpandedStudioWbIds,
  altDescNameDraft,
  setAltDescNameDraft,
  altDescVersion,
  setAltDescVersion,
  altGreetingHint,
  setAltGreetingHint,
  generatingAltGreeting,
  setGeneratingAltGreeting,
  altGreetingRequestRef,
  generatingFieldKey,
  avatarUploadError,
  setAvatarUploadError,
  visualUploadError,
  setVisualUploadError,
  avatarFileInputRef,
  wallpaperFileInputRef,
  spriteFileInputRef,
  customExprFileInputRef,
  customExpressions,
  setCustomExpressions,
  newCustomExprTag,
  setNewCustomExprTag,
  exprPackProgress,
  exprPackAbortRef,
  currentTtsLabel,
  currentTtsVoiceOptions,
  currentTtsVoiceProfiles,
  setShowV3AssetsModal,
  closeStudioEditor,
  saveStudioCard,
  updateEditingCard,
  handleAiFillNextField,
  handleGenerateSingleField,
  handleExportCard,
  handleAvatarUpload,
  handleWallpaperUpload,
  handleSpriteUpload,
  handleCustomExprFileUpload,
  handleBatchGenerateMissingExpressions,
  triggerUploadSprite,
  triggerUploadCustomExpr,
  removeSprite,
  removeWallpaper,
  renderFieldHeader,
  showNotice,
  onForkStudioCard,
  onOverrideDirtyChange,
  flushOverrideDraftsRef,
}) => {
  const [overrideTick, setOverrideTick] = useState(0);
  const [showForkSuffixBar, setShowForkSuffixBar] = useState(false);
  const [forkSuffixDraft, setForkSuffixDraft] = useState('平行线变体');
  const currentOverride = getTavernCardOverride(editingCard.id) || {};
  const [ttsVoiceIdDraft, setTtsVoiceIdDraft] = useState(currentOverride.customTtsVoiceId || '');
  const [negPromptDraft, setNegPromptDraft] = useState(currentOverride.negativePrompt || '');
  const [refAudioDraft, setRefAudioDraft] = useState(currentOverride.customTtsRefAudioPath || '');
  const [refPromptDraft, setRefPromptDraft] = useState(currentOverride.customTtsPromptText || '');

  useEffect(() => {
    const ov = getTavernCardOverride(editingCard.id) || {};
    setTtsVoiceIdDraft(ov.customTtsVoiceId || '');
    setNegPromptDraft(ov.negativePrompt || '');
    setRefAudioDraft(ov.customTtsRefAudioPath || '');
    setRefPromptDraft(ov.customTtsPromptText || '');
  }, [editingCard.id, overrideTick]);

  const isOverrideDraftDirty = Boolean(
    (ttsVoiceIdDraft.trim() || '') !== (currentOverride.customTtsVoiceId || '')
    || (negPromptDraft.trim() || '') !== (currentOverride.negativePrompt || '')
    || (refAudioDraft.trim() || '') !== (currentOverride.customTtsRefAudioPath || '')
    || (refPromptDraft.trim() || '') !== (currentOverride.customTtsPromptText || ''),
  );

  useEffect(() => {
    onOverrideDirtyChange?.(isOverrideDraftDirty);
  }, [isOverrideDraftDirty, onOverrideDirtyChange]);

  useEffect(() => {
    if (!flushOverrideDraftsRef) return;
    flushOverrideDraftsRef.current = () => {
      const ov = getTavernCardOverride(editingCard.id) || {};
      const nextVoice = ttsVoiceIdDraft.trim() || undefined;
      const nextNeg = negPromptDraft.trim() || undefined;
      const nextRefAudio = refAudioDraft.trim() || undefined;
      const nextRefPrompt = refPromptDraft.trim() || undefined;
      if (
        nextVoice !== (ov.customTtsVoiceId || undefined)
        || nextNeg !== (ov.negativePrompt || undefined)
        || nextRefAudio !== (ov.customTtsRefAudioPath || undefined)
        || nextRefPrompt !== (ov.customTtsPromptText || undefined)
      ) {
        saveTavernCardOverride(editingCard.id, {
          ...ov,
          customTtsVoiceId: nextVoice,
          negativePrompt: nextNeg,
          customTtsRefAudioPath: nextRefAudio,
          customTtsPromptText: nextRefPrompt,
        });
        setOverrideTick((v) => v + 1);
      }
    };
    return () => {
      flushOverrideDraftsRef.current = null;
    };
  }, [flushOverrideDraftsRef, editingCard.id, ttsVoiceIdDraft, negPromptDraft, refAudioDraft, refPromptDraft]);

  if (typeof document === 'undefined') return null;
  return createPortal(
        <div className="fixed inset-0 z-[120] flex items-end justify-center bg-black/50 sm:items-center sm:p-4" onClick={() => closeStudioEditor(false)}>
        <section
          role="dialog"
          aria-modal="true"
          aria-label={editingCard.name ? `编辑角色：${editingCard.name}` : '手动新建角色卡'}
          onClick={(event) => event.stopPropagation()}
          data-allow-scroll="true"
          className="tavern-card-studio max-h-[92vh] supports-[height:100dvh]:max-h-[92dvh] w-full max-w-lg overflow-y-auto rounded-t-3xl border border-pink-200/90 bg-white p-5 shadow-2xl sm:rounded-3xl"
        >
          <div className="flex items-start justify-between gap-3">
            <div>
              <h3 className="flex items-center gap-1.5 text-sm font-black text-slate-800">
                <Pencil className="h-4 w-4 text-pink-500" />
                {editingCard.name ? `编辑角色：${editingCard.name}` : '手动新建角色卡'}
              </h3>
              <p className="mt-1 text-[9px] leading-relaxed text-slate-500">
                支持纯手打输入，也可配合右侧 AI 助手逐行构思润色。保存仅写入本机，安全可控。
              </p>
            </div>
            <div className="flex shrink-0 items-center gap-1.5">
              {cards.some((c) => c.id === editingCard.id) && (
                <button
                  type="button"
                  onClick={() => {
                    setForkSuffixDraft('平行线变体');
                    setShowForkSuffixBar((prev) => !prev);
                  }}
                  title="克隆并派生平行线变体卡（保留立绘、表情与内置世界书，不影响原卡）"
                  className="rounded-lg border border-violet-200 bg-violet-50 px-2 py-1 text-[9.5px] font-black text-violet-700 hover:bg-violet-100"
                >
                  🎭 派生变体卡
                </button>
              )}
              <button
                type="button"
                onClick={() => closeStudioEditor(false)}
                aria-label="关闭角色编辑"
                className="rounded-lg border border-pink-100 bg-white p-1.5 text-slate-400 hover:text-slate-600"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          </div>

          {showForkSuffixBar && (
            <div className="mt-2.5 flex flex-wrap items-center gap-1.5 rounded-2xl border border-violet-200 bg-violet-50/80 p-2.5">
              <input
                type="text"
                value={forkSuffixDraft}
                onChange={(e) => setForkSuffixDraft(e.target.value)}
                onKeyDown={async (e) => {
                  if (e.key === 'Escape') { setShowForkSuffixBar(false); return; }
                  if (!isNonComposingEnter(e)) return;
                  e.preventDefault();
                  const forked = forkTavernCardVariant(editingCard, forkSuffixDraft.trim() || '平行线变体');
                  const ok = await store.addCardAsync(forked);
                  if (!ok) {
                    showNotice('派生变体卡失败：本地存储空间可能不足');
                    return;
                  }
                  setCards(store.getCards());
                  setShowForkSuffixBar(false);
                  if (onForkStudioCard) onForkStudioCard(forked);
                  else setEditingCard(forked);
                  showNotice(`🎭 已派生新变体卡「${forked.name}」，可独立修改且不影响原卡`);
                }}
                maxLength={40}
                placeholder="输入变体后缀（如：现代AU / 番外篇 / 黑化线）"
                className="min-w-[160px] flex-1 rounded-xl border border-violet-200 bg-white px-2.5 py-1.5 text-[11px] text-slate-800 outline-none focus:border-violet-400"
              />
              <button
                type="button"
                onClick={async () => {
                  const forked = forkTavernCardVariant(editingCard, forkSuffixDraft.trim() || '平行线变体');
                  const ok = await store.addCardAsync(forked);
                  if (!ok) {
                    showNotice('派生变体卡失败：本地存储空间可能不足');
                    return;
                  }
                  setCards(store.getCards());
                  setShowForkSuffixBar(false);
                  if (onForkStudioCard) onForkStudioCard(forked);
                  else setEditingCard(forked);
                  showNotice(`🎭 已派生新变体卡「${forked.name}」，可独立修改且不影响原卡`);
                }}
                className="rounded-xl bg-violet-600 px-3 py-1.5 text-[10px] font-black text-white hover:bg-violet-700"
              >
                确认派生
              </button>
              <button
                type="button"
                onClick={() => setShowForkSuffixBar(false)}
                className="rounded-xl border border-violet-200 bg-white px-2.5 py-1.5 text-[10px] font-bold text-slate-500 hover:bg-violet-50"
              >
                取消
              </button>
            </div>
          )}

          {/* AI 协同创作助手快捷横幅 */}
          <div className="mt-3 flex items-center justify-between gap-2 rounded-2xl border border-pink-200/80 bg-gradient-to-r from-pink-50/90 via-white to-pink-50/50 p-3 shadow-xs">
            <div className="flex items-center gap-2">
              <div className="flex h-7 w-7 items-center justify-center rounded-xl bg-pink-100 text-pink-600 shrink-0">
                <WandSparkles className="h-3.5 w-3.5" />
              </div>
              <div>
                <p className="text-[10px] font-black text-pink-800">AI 逐行构思与手打协同</p>
                <p className="text-[8.5px] text-slate-500">可全手打输入，亦可点击每行右侧【AI 生成/润色】单项构思</p>
              </div>
            </div>
            <button
              type="button"
              onClick={handleAiFillNextField}
              disabled={Boolean(generatingFieldKey)}
              className="flex items-center gap-1 rounded-xl bg-gradient-to-r from-pink-500 to-rose-500 hover:from-pink-600 hover:to-rose-600 disabled:opacity-50 text-white px-2.5 py-1.5 text-[9.5px] font-black shadow-xs active:scale-95 transition shrink-0"
            >
              <Sparkles className={`h-3 w-3 ${generatingFieldKey ? 'animate-spin' : ''}`} />
              <span>{generatingFieldKey ? '正在构思...' : '顺次构思下一项'}</span>
            </button>
          </div>

          {/* Wave 32 / 53: Memoized 逐字段实时 Token 细分仪 */}
          {studioTokenBreakdown && (
            <div
              data-card-token-breakdown="true"
              className={`mt-2.5 rounded-2xl border px-3 py-2 text-[9.5px] ${
                studioTokenBreakdown.isHeavy
                  ? 'border-amber-200 bg-amber-50/80 text-amber-900'
                  : 'border-slate-200/80 bg-slate-50/80 text-slate-700'
              }`}
            >
              <div className="flex flex-wrap items-center justify-between gap-1.5">
                <span className="font-black">
                  📊 实时 Token 细分：常驻 <span className="font-mono text-pink-600">{studioTokenBreakdown.permanentTok}</span> · 首轮/范例 <span className="font-mono text-sky-600">{studioTokenBreakdown.temporaryTok}</span> · 总计 <span className="font-mono">{studioTokenBreakdown.totalTok}</span>
                </span>
                <span className={`rounded-full px-1.5 py-0.5 font-mono text-[8.5px] font-bold ${studioTokenBreakdown.isHeavy ? 'bg-amber-200/80 text-amber-900' : 'bg-white text-slate-500 border border-slate-200'}`}>
                  占上下文 {studioTokenBreakdown.permPct}% / {Math.round(studioTokenBreakdown.ctxCap / 1024)}K
                </span>
              </div>
              <div className="mt-1.5 flex flex-wrap gap-1 text-[8.5px] font-mono text-slate-500">
                <span className="rounded bg-white/90 px-1.5 py-0.5 border border-slate-200/70">描述 {studioTokenBreakdown.descTok}</span>
                <span className="rounded bg-white/90 px-1.5 py-0.5 border border-slate-200/70">性格 {studioTokenBreakdown.persTok}</span>
                <span className="rounded bg-white/90 px-1.5 py-0.5 border border-slate-200/70">场景 {studioTokenBreakdown.scenTok}</span>
                {studioTokenBreakdown.sysTok > 0 && <span className="rounded bg-white/90 px-1.5 py-0.5 border border-slate-200/70">指令 {studioTokenBreakdown.sysTok}</span>}
                <span className="rounded bg-white/90 px-1.5 py-0.5 border border-sky-200/70 text-sky-700">开场白 {studioTokenBreakdown.greetTok}</span>
                {studioTokenBreakdown.exTok > 0 && <span className="rounded bg-white/90 px-1.5 py-0.5 border border-sky-200/70 text-sky-700">范例 {studioTokenBreakdown.exTok}</span>}
              </div>
            </div>
          )}

          <div className="sticky top-0 z-10 -mx-1 mt-3 flex gap-1 overflow-x-auto rounded-2xl border border-pink-100/90 bg-white/95 p-1 backdrop-blur-md scrollbar-none shadow-xs">
            {([
              ['basic', '核心身份', Pencil],
              ['greeting', '开场对话', Plus],
              ['lorebook', '世界书', BookOpen],
              ['regex', '卡内正则', Code2],
              ['voice', 'TTS语音', Volume2],
              ['visuals', '壁纸与差分', ImageIcon],
              ['preview', '预览发布', Eye],
            ] as const).map(([id, label, Icon]) => <button key={id} type="button" onClick={() => setStudioStep(id)} className={`flex shrink-0 items-center gap-1 rounded-xl px-2.5 py-2 text-[9px] font-bold transition ${studioStep === id ? 'bg-gradient-to-r from-pink-500 to-rose-500 text-white shadow-sm shadow-pink-500/20' : 'text-slate-500 hover:text-slate-800 hover:bg-pink-50/50'}`}><Icon className="h-3.5 w-3.5" />{label}</button>)}
          </div>

          {studioStep === 'basic' && (
            <div className="mt-4 space-y-3">
              <div className="grid grid-cols-[88px_1fr] gap-2">
                <div className="text-[9px] font-bold text-slate-500">
                  头像
                  <div className="mt-1 flex h-[72px] w-[72px] items-center justify-center overflow-hidden rounded-2xl border border-pink-200 bg-pink-50 text-2xl text-slate-700 shadow-xs">
                    {/^(?:https:|data:image\/)/i.test(editingCard.avatar) ? (
                      <img src={editingCard.avatar} alt="角色头像预览" referrerPolicy="no-referrer" className="h-full w-full object-cover" />
                    ) : (
                      editingCard.avatar || '🎴'
                    )}
                  </div>
                  <input ref={avatarFileInputRef} type="file" accept="image/png,image/jpeg,image/webp,image/gif" onChange={(event) => void handleAvatarUpload(event)} className="hidden" />
                  <button type="button" onClick={() => avatarFileInputRef.current?.click()} className="mt-1.5 flex w-[72px] items-center justify-center gap-1 rounded-lg border border-pink-200 bg-pink-50/80 px-1 py-1.5 text-[9px] font-bold text-pink-700 hover:bg-pink-100 transition active:scale-95"><Upload className="h-3 w-3" />上传</button>
                </div>
                <div className="space-y-2">
                  <div>
                    {renderFieldHeader('角色名', 'name', 'AI 取名')}
                    <input
                      value={editingCard.name}
                      onChange={(event) => updateEditingCard('name', event.target.value)}
                      maxLength={100}
                      placeholder="例如：蕾拉 / Layla"
                      className="w-full rounded-xl border border-pink-100 bg-slate-50/60 p-2.5 text-xs font-bold text-slate-800 outline-none focus:border-pink-300 focus:bg-white placeholder:text-slate-400/80"
                    />
                  </div>
                  <div>
                    <span className="block text-[9px] font-bold text-slate-500 mb-1">对话昵称（CCv3 nickname · 可选，设置后覆盖 &#123;&#123;char&#125;&#125;，原名保留于 &#123;&#123;original_char&#125;&#125;）</span>
                    <input
                      value={editingCard.nickname || ''}
                      onChange={(event) => updateEditingCard('nickname', event.target.value || undefined)}
                      maxLength={80}
                      placeholder="留空则直接使用角色名"
                      className="w-full rounded-xl border border-pink-100 bg-slate-50/60 p-2 text-xs text-slate-800 outline-none placeholder:text-slate-400 focus:border-pink-300 focus:bg-white"
                    />
                  </div>
                  <div>
                    <span className="block text-[9px] font-bold text-slate-500 mb-1">图片网址或 Emoji</span>
                    <input
                      value={editingCard.avatar}
                      onChange={(event) => { setAvatarUploadError(null); updateEditingCard('avatar', event.target.value); }}
                      placeholder="https://example.com/avatar.webp 或 😈"
                      maxLength={300000}
                      className="w-full rounded-xl border border-pink-100 bg-slate-50/60 p-2 text-xs text-slate-800 outline-none placeholder:text-slate-400 focus:border-pink-300 focus:bg-white"
                    />
                    <button type="button" onClick={() => { setAvatarUploadError(null); updateEditingCard('avatar', '🎴'); }} className="mt-1 text-[9px] font-bold text-pink-500 hover:text-pink-600">恢复默认头像</button>
                  </div>
                </div>
              </div>
              {avatarUploadError && <p className="rounded-xl border border-rose-200 bg-rose-50/80 px-3 py-2 text-[10px] text-rose-700">{avatarUploadError}</p>}

              <div>
                {renderFieldHeader('角色卡介绍（展示给用户，不等于提示词）', 'description', 'AI 扩写简介')}
                <textarea
                  value={editingCard.introduction ?? editingCard.description}
                  onChange={(event) => { updateEditingCard('introduction', event.target.value); updateEditingCard('description', event.target.value); }}
                  maxLength={12000}
                  rows={3}
                  placeholder="概括角色的身份、外表与吸引力，展示在名录列表中（可自己手打，也可点击右上角 AI 扩写）"
                  className="w-full resize-y rounded-xl border border-pink-100 bg-slate-50/60 p-2.5 text-xs leading-relaxed text-slate-800 outline-none focus:border-pink-300 focus:bg-white placeholder:text-slate-400/80"
                />
              </div>

              <div>
                <label className="block text-[9px] font-bold text-slate-500 mb-1">图库（每行一个 HTTPS 图片地址；本地只保存链接）</label>
                <textarea
                  value={studioGalleryDraft}
                  onChange={(event) => {
                    const raw = event.target.value;
                    setStudioGalleryDraft(raw);
                    updateEditingCard('galleryImages', raw.split(/\n+/).map((item) => item.trim()).filter(Boolean).slice(0, 8));
                  }}
                  onBlur={() => setStudioGalleryDraft((editingCard.galleryImages || []).join('\n'))}
                  rows={2}
                  placeholder="https://example.com/character-cover.webp"
                  className="w-full resize-y rounded-xl border border-pink-100 bg-slate-50/60 p-2.5 text-xs leading-relaxed text-slate-800 outline-none placeholder:text-slate-400 focus:border-pink-300 focus:bg-white"
                />
              </div>

              <div>
                {renderFieldHeader('标签（用 / 分隔）', 'tag', 'AI 提取标签')}
                <input
                  value={editingCard.tag}
                  onChange={(event) => updateEditingCard('tag', event.target.value)}
                  maxLength={120}
                  placeholder="例如：冷面机师 / 傲娇 / 战友"
                  className="w-full rounded-xl border border-pink-100 bg-slate-50/60 p-2.5 text-xs text-slate-800 outline-none focus:border-pink-300 focus:bg-white placeholder:text-slate-400/80"
                />
              </div>

              <div>
                {renderFieldHeader('性格特点', 'personality', 'AI 构思性格')}
                <textarea
                  value={editingCard.personality}
                  onChange={(event) => updateEditingCard('personality', event.target.value)}
                  maxLength={8000}
                  rows={3}
                  placeholder="描述角色性格、心理弱点、待人态度与语言习惯风格（可自己手打，也可点击右上角 AI 构思）"
                  className="w-full resize-y rounded-xl border border-pink-100 bg-slate-50/60 p-2.5 text-xs leading-relaxed text-slate-800 outline-none focus:border-pink-300 focus:bg-white placeholder:text-slate-400/80"
                />
              </div>

              <div>
                {renderFieldHeader('初始场景', 'scenario', 'AI 构思场景')}
                <textarea
                  value={editingCard.scenario}
                  onChange={(event) => updateEditingCard('scenario', event.target.value)}
                  maxLength={8000}
                  rows={3}
                  placeholder="初遇或开篇时的环境场所、双方所处状况及互动动机（可手打，或由 AI 构思）"
                  className="w-full resize-y rounded-xl border border-pink-100 bg-slate-50/60 p-2.5 text-xs leading-relaxed text-slate-800 outline-none focus:border-pink-300 focus:bg-white placeholder:text-slate-400/80"
                />
              </div>

              <div>
                {renderFieldHeader('系统指令', 'systemPromptAddon', 'AI 补充指令')}
                <textarea
                  value={editingCard.systemPromptAddon || ''}
                  onChange={(event) => updateEditingCard('systemPromptAddon', event.target.value)}
                  maxLength={12000}
                  rows={4}
                  placeholder="设定专属系统提示词补丁，如说话语气约束、沉浸规则等（可选，可由 AI 补充）"
                  className="w-full resize-y rounded-xl border border-pink-100 bg-slate-50/60 p-2.5 text-xs leading-relaxed text-slate-800 outline-none focus:border-pink-300 focus:bg-white placeholder:text-slate-400/80"
                />
              </div>

              <div>
                {renderFieldHeader('建议回复（每行一条，最多 12 条）', 'suggestedReplies', 'AI 生成预设')}
                <textarea
                  value={studioSuggestedRepliesDraft}
                  onChange={(event) => {
                    const raw = event.target.value;
                    setStudioSuggestedRepliesDraft(raw);
                    updateEditingCard('suggestedReplies', raw.split(/\n+/).map((item) => item.trim()).filter(Boolean).slice(0, 12));
                  }}
                  onBlur={() => setStudioSuggestedRepliesDraft((editingCard.suggestedReplies || []).join('\n'))}
                  maxLength={6000}
                  rows={3}
                  placeholder="开局给玩家的快捷回复气泡选项，每行一条（可选，可点击 AI 自动构思）"
                  className="w-full resize-y rounded-xl border border-pink-100 bg-slate-50/60 p-2.5 text-xs leading-relaxed text-slate-800 outline-none focus:border-pink-300 focus:bg-white placeholder:text-slate-400/80"
                />
              </div>

              <div>
                {renderFieldHeader('详细描述', 'detailedDescription', 'AI 详细扩写')}
                <textarea
                  value={editingCard.detailedDescription || ''}
                  onChange={(event) => updateEditingCard('detailedDescription', event.target.value)}
                  maxLength={20000}
                  rows={5}
                  placeholder="角色的深度外貌特征、生活习惯、过往生平与隐秘秘密（可选，可由 AI 丰富扩写）"
                  className="w-full resize-y rounded-xl border border-pink-100 bg-slate-50/60 p-2.5 text-xs leading-relaxed text-slate-800 outline-none focus:border-pink-300 focus:bg-white placeholder:text-slate-400/80"
                />
              </div>

              <div>
                <div className="mb-1 flex items-center justify-between">
                  <span className="text-[10.5px] font-black text-slate-700">作者说明 / 使用指南（Creator Notes，不发给 AI）</span>
                  <span className="text-[9px] text-slate-400">{(editingCard.creatorNotes || '').length}/16000</span>
                </div>
                <textarea
                  value={editingCard.creatorNotes || ''}
                  onChange={(event) => updateEditingCard('creatorNotes', event.target.value)}
                  maxLength={16000}
                  rows={4}
                  placeholder="记录推荐模型、破甲预设、触发词、状态栏用法或防雷提示（支持 Markdown，导入 ST V2/V3 角色卡会自动读取）"
                  className="w-full resize-y rounded-xl border border-amber-100 bg-amber-50/30 p-2.5 text-xs leading-relaxed text-slate-800 outline-none focus:border-amber-300 focus:bg-white placeholder:text-slate-400/80"
                />
              </div>
              <div className="grid grid-cols-2 gap-2.5 pt-1">
                <div>
                  <span className="block text-[9px] font-bold text-slate-600 mb-1">角色卡版本号（character_version）</span>
                  <input
                    type="text"
                    value={editingCard.characterVersion || ''}
                    onChange={(event) => updateEditingCard('characterVersion', event.target.value)}
                    maxLength={60}
                    placeholder="如 v1.2（供 {{char_version}} 宏读取）"
                    className="w-full rounded-xl border border-pink-100 bg-slate-50/60 px-2.5 py-1.5 text-xs text-slate-800 outline-none focus:border-pink-300 focus:bg-white"
                  />
                </div>
                <div>
                  <span className="block text-[9px] font-bold text-slate-600 mb-1">
                    群聊默认健谈度（{Math.round((editingCard.talkativeness ?? 0.5) * 100)}%）
                  </span>
                  <input
                    type="range"
                    min={0}
                    max={1}
                    step={0.05}
                    value={editingCard.talkativeness ?? 0.5}
                    onChange={(event) => updateEditingCard('talkativeness', Number(event.target.value))}
                    className="mt-2 w-full accent-pink-500"
                  />
                </div>
              </div>
              {(() => {
                const audit = auditTavernCharacterCard(editingCard);
                const badgeCls = audit.score >= 85
                  ? 'bg-emerald-100 text-emerald-700'
                  : audit.score >= 65
                    ? 'bg-amber-100 text-amber-800'
                    : 'bg-rose-100 text-rose-700';
                return (
                  <details className="rounded-2xl border border-indigo-200/80 bg-indigo-50/40 p-2.5 text-[10px]">
                    <summary className="flex cursor-pointer items-center justify-between gap-2 font-black text-indigo-900">
                      <span>🩺 角色卡体检与常驻 Token 诊断（ST CardRefinery）</span>
                      <span className="flex items-center gap-1.5">
                        <span className="font-mono text-[9.5px] text-indigo-700">常驻 ~{audit.permanentTokens} tok</span>
                        <span className={`rounded-full px-2 py-0.5 text-[9px] font-black ${badgeCls}`}>{audit.score} 分</span>
                      </span>
                    </summary>
                    <div className="mt-2 space-y-2 border-t border-indigo-100 pt-2">
                      <div className="grid grid-cols-2 gap-1 text-[9.5px]">
                        {audit.breakdown.map((row) => (
                          <div key={row.label} className="flex items-center justify-between rounded-lg bg-white/90 px-2 py-1">
                            <span className="truncate text-slate-600">{row.label}</span>
                            <span className={`font-mono font-bold ${row.permanent ? 'text-indigo-700' : 'text-slate-400'}`}>
                              {row.tokens}t
                            </span>
                          </div>
                        ))}
                      </div>
                      {audit.issues.length === 0 ? (
                        <p className="text-[9.5px] font-bold text-emerald-700">✓ 结构完整、常驻 Token 占比健康！</p>
                      ) : (
                        <ul className="space-y-1">
                          {audit.issues.map((issue) => (
                            <li
                              key={issue.code}
                              className={`rounded-lg px-2 py-1 text-[9.5px] font-medium ${
                                issue.level === 'error'
                                  ? 'bg-rose-50 text-rose-700'
                                  : issue.level === 'warn'
                                    ? 'bg-amber-50 text-amber-800'
                                    : 'bg-white text-slate-600'
                              }`}
                            >
                              {issue.level === 'error' ? '❌ ' : issue.level === 'warn' ? '⚠️ ' : '💡 '}
                              {issue.message}
                            </li>
                          ))}
                        </ul>
                      )}
                    </div>
                  </details>
                );
              })()}

              {/* ST AlternateDescriptions：同角色多阶段备选人设快照 */}
              {(() => {
                const variants: TavernDescriptionVariant[] = loadCardDescriptionVariants(editingCard.id);
                void altDescVersion;
                return (
                  <details className="rounded-2xl border border-violet-200/80 bg-violet-50/40 p-2.5">
                    <summary className="cursor-pointer select-none text-[10.5px] font-black text-violet-800">
                      🎭 多阶段备选人设（AlternateDescriptions · {variants.length} 套）
                    </summary>
                    <div className="mt-2 space-y-2 text-[10px]">
                      <p className="text-[9.5px] text-slate-500">
                        将当前「描述 / 性格 / 场景 / 附加指令」保存为阶段快照（如初遇 / 破防 / 热恋 / 黑化），支持 1 秒热切或在聊天中用 <code className="rounded bg-white px-1 font-mono">/desc-switch 阶段名</code> 推进角色演变。
                      </p>
                      <div className="flex flex-wrap gap-1">
                        {SUGGESTED_DESCRIPTION_STAGES.map((stage) => (
                          <button
                            key={stage}
                            type="button"
                            onClick={() => setAltDescNameDraft(stage)}
                            className="rounded-full border border-violet-200 bg-white px-2 py-0.5 text-[9px] font-bold text-violet-700 hover:bg-violet-100"
                          >
                            {stage}
                          </button>
                        ))}
                      </div>
                      <div className="flex items-center gap-1.5">
                        <input
                          type="text"
                          maxLength={40}
                          value={altDescNameDraft}
                          onChange={(e) => setAltDescNameDraft(e.target.value)}
                          placeholder="输入阶段名称，将当前编辑设定另存为快照…"
                          className="min-w-0 flex-1 rounded-lg border border-violet-200 bg-white px-2 py-1 text-[10.5px] text-slate-800 outline-none focus:border-violet-400"
                        />
                        <button
                          type="button"
                          disabled={!altDescNameDraft.trim()}
                          onClick={() => {
                            const snap = snapshotCardAsDescriptionVariant(editingCard, altDescNameDraft.trim(), altDescNameDraft.trim());
                            saveCardDescriptionVariant(editingCard.id, snap);
                            setAltDescVersion((v) => v + 1);
                            showNotice(`🎭 已保存阶段人设快照「${snap.name}」`);
                            setAltDescNameDraft('');
                          }}
                          className="shrink-0 rounded-lg bg-violet-600 px-2.5 py-1 text-[10px] font-black text-white hover:bg-violet-700 disabled:opacity-40"
                        >
                          保存快照
                        </button>
                      </div>
                      {variants.length > 0 && (
                        <div className="space-y-1.5">
                          {variants.map((variant) => {
                            const diffs = diffCardAgainstVariant(editingCard, variant).filter((d) => d.changed);
                            return (
                              <div key={variant.id} className="flex items-center justify-between gap-2 rounded-xl border border-violet-200/80 bg-white px-2.5 py-1.5">
                                <div className="min-w-0 flex-1">
                                  <div className="flex items-center gap-1.5">
                                    <span className="truncate font-black text-slate-800">{variant.name}</span>
                                    <span className="shrink-0 text-[8.5px] text-slate-400">
                                      {diffs.length === 0 ? '与当前一致' : `差异: ${diffs.map((d) => d.field).join('、')}`}
                                    </span>
                                  </div>
                                  <p className="truncate text-[9px] text-slate-500">
                                    {variant.personality || variant.description || variant.scenario || '空设定'}
                                  </p>
                                </div>
                                <div className="flex shrink-0 items-center gap-1">
                                  <button
                                    type="button"
                                    onClick={() => {
                                      const patch = buildCardPatchFromDescriptionVariant(variant);
                                      setEditingCard((prev) => (prev ? { ...prev, ...patch } : prev));
                                      showNotice(`⚡ 已载入阶段人设「${variant.name}」（记得点击底部保存角色卡）`);
                                    }}
                                    className="rounded-lg border border-violet-300 bg-violet-50 px-2 py-0.5 text-[9.5px] font-bold text-violet-700 hover:bg-violet-100"
                                  >
                                    载入
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => {
                                      deleteCardDescriptionVariant(editingCard.id, variant.id);
                                      setAltDescVersion((v) => v + 1);
                                    }}
                                    className="rounded-lg border border-rose-200 bg-rose-50 px-1.5 py-0.5 text-[9.5px] font-bold text-rose-600"
                                  >
                                    删
                                  </button>
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  </details>
                );
              })()}
            </div>
          )}

          {studioStep === 'greeting' && (
            <div className="mt-4 space-y-3">
              <div>
                {renderFieldHeader('首条开场白', 'firstMessage', 'AI 写开场白')}
                <textarea
                  value={editingCard.firstMessage}
                  onChange={(event) => updateEditingCard('firstMessage', event.target.value)}
                  maxLength={12000}
                  rows={5}
                  placeholder="角色的第一句话，用 *包裹动作心理*，用 “双引号包裹台词”（可自己输入，也可点击右上角 AI 写开场白）"
                  className="w-full resize-y rounded-xl border border-pink-100 bg-slate-50/60 p-2.5 text-xs leading-relaxed text-slate-800 outline-none focus:border-pink-300 focus:bg-white placeholder:text-slate-400/80"
                />
              </div>

              <div className="space-y-2 rounded-2xl border border-pink-100 bg-pink-50/30 p-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-[10px] font-black text-slate-700">
                    备用开场白（共 {(editingCard.alternateGreetings || []).length} 条 · 支持多段落）
                  </span>
                  <button
                    type="button"
                    onClick={() => updateEditingCard('alternateGreetings', [...(editingCard.alternateGreetings || []), ''].slice(0, 24))}
                    className="rounded-lg border border-pink-200 bg-white px-2 py-0.5 text-[9.5px] font-bold text-pink-600 hover:bg-pink-50"
                  >
                    + 新增一条
                  </button>
                </div>
                <div className="flex items-center gap-1.5">
                  <input
                    type="text"
                    value={altGreetingHint}
                    onChange={(e) => setAltGreetingHint(e.target.value)}
                    placeholder="AI 灵感情境（可留空，如：雨夜咖啡馆重逢 / 学院祭天台）"
                    maxLength={200}
                    className="min-w-0 flex-1 rounded-xl border border-violet-200 bg-white px-2.5 py-1 text-[10px] text-slate-800 outline-none focus:border-violet-400"
                  />
                  <button
                    type="button"
                    disabled={generatingAltGreeting || (editingCard.alternateGreetings || []).length >= 24}
                    onClick={async () => {
                      if (generatingAltGreeting) return;
                      altGreetingRequestRef.current?.abort();
                      const controller = new AbortController();
                      altGreetingRequestRef.current = controller;
                      const targetCardSnapshot = editingCard;
                      const targetCardId = editingCard.id;
                      setGeneratingAltGreeting(true);
                      try {
                        const { systemPrompt, userPrompt } = buildAlternateGreetingPrompt(targetCardSnapshot, altGreetingHint);
                        const tavernConfig = store.getTavernModelConfig();
                        let reply = '';
                        if (tavernConfig.provider === 'dzmm') {
                          const { DZMMApiClient } = await import('../../core/tavern/dzmmApiClient');
                          reply = await DZMMApiClient.chatWithCard({
                            apiToken: tavernConfig.apiKey,
                            model: tavernConfig.model,
                            userName: tavernConfig.userName,
                            card: targetCardSnapshot,
                            messages: [{ role: 'user', content: userPrompt }],
                            systemPrompt,
                            signal: controller.signal,
                          });
                        } else {
                          const { LLMClient } = await import('../../core/ai/llmClient');
                          const useCustom = tavernConfig.provider === 'custom';
                          const client = new LLMClient({
                            ...llmConfig,
                            apiKey: useCustom ? tavernConfig.apiKey : llmConfig.apiKey,
                            baseUrl: useCustom ? tavernConfig.baseUrl : llmConfig.baseUrl,
                            model: useCustom ? tavernConfig.model : llmConfig.model,
                            selectedPersonaId: 'custom',
                          }, {
                            hardwareToolsEnabled: false,
                            generation: buildTavernAuxiliaryLlmGenerationOptions(tavernConfig),
                          });
                          const res = await client.sendMessage(
                            [{ id: `alt_greet_${Date.now()}`, role: 'user', content: userPrompt, timestamp: Date.now() }],
                            [],
                            systemPrompt,
                            controller.signal,
                          );
                          reply = res.reply;
                        }
                        if (controller.signal.aborted) return;
                        const cleaned = parseAlternateGreetingReply(reply);
                        if (!cleaned) throw new Error('模型未返回有效开场白，请重试');
                        let applied = false;
                        setEditingCard((prev) => {
                          if (!prev || prev.id !== targetCardId) return prev;
                          applied = true;
                          return {
                            ...prev,
                            alternateGreetings: [...(prev.alternateGreetings || []), cleaned].slice(0, 24),
                          };
                        });
                        if (applied) {
                          setAltGreetingHint('');
                          showNotice('✨ AI 已生成一条新备用开场白（记得点击底部保存角色卡）');
                        }
                      } catch (err) {
                        if (!controller.signal.aborted) {
                          showNotice(err instanceof Error ? `生成开场白失败：${err.message}` : '生成开场白失败');
                        }
                      } finally {
                        if (altGreetingRequestRef.current === controller) {
                          altGreetingRequestRef.current = null;
                          setGeneratingAltGreeting(false);
                        }
                      }
                    }}
                    className="shrink-0 rounded-xl bg-gradient-to-r from-violet-500 to-fuchsia-500 px-2.5 py-1 text-[9.5px] font-black text-white shadow-xs hover:opacity-95 disabled:opacity-45"
                  >
                    {generatingAltGreeting ? '生成中…' : '✨ AI 生成开场白'}
                  </button>
                </div>
                {(editingCard.alternateGreetings || []).length === 0 ? (
                  <p className="text-[9.5px] text-slate-400">暂无备用开场白，点击右上角可添加多情境开场（开新对话时可左右翻页挑选）。</p>
                ) : (
                  <div className="space-y-2">
                    {(editingCard.alternateGreetings || []).map((greeting, idx) => (
                      <div key={`alt_${idx}`} className="rounded-xl border border-pink-100 bg-white p-2 space-y-1">
                        <div className="flex items-center justify-between gap-1 text-[9px] font-bold text-slate-500">
                          <span>备用开场 #{idx + 1} · {greeting.length} 字</span>
                          <div className="flex flex-wrap items-center gap-1">
                            <button
                              type="button"
                              title="与主开场白互换（设为默认开场）"
                              onClick={() => {
                                const list = [...(editingCard.alternateGreetings || [])];
                                const prevMain = editingCard.firstMessage || '';
                                const promoted = list[idx] || '';
                                if (!promoted.trim()) return;
                                list[idx] = prevMain;
                                setEditingCard((prev) => prev ? {
                                  ...prev,
                                  firstMessage: promoted,
                                  alternateGreetings: list.filter((g) => typeof g === 'string'),
                                } : prev);
                              }}
                              className="rounded border border-amber-200 bg-amber-50 px-1.5 py-0.5 text-amber-700 hover:bg-amber-100"
                            >⭐ 设为主开场</button>
                            <button
                              type="button"
                              disabled={idx === 0}
                              title="置顶到备用开场 #1"
                              onClick={() => {
                                const list = [...(editingCard.alternateGreetings || [])];
                                const [picked] = list.splice(idx, 1);
                                list.unshift(picked);
                                updateEditingCard('alternateGreetings', list);
                              }}
                              className="rounded border border-slate-200 px-1.5 py-0.5 text-slate-500 disabled:opacity-30"
                            >⏫</button>
                            <button
                              type="button"
                              disabled={idx === 0}
                              onClick={() => {
                                const list = [...(editingCard.alternateGreetings || [])];
                                [list[idx - 1], list[idx]] = [list[idx], list[idx - 1]];
                                updateEditingCard('alternateGreetings', list);
                              }}
                              className="rounded border border-slate-200 px-1.5 py-0.5 text-slate-500 disabled:opacity-30"
                            >↑</button>
                            <button
                              type="button"
                              disabled={idx === (editingCard.alternateGreetings || []).length - 1}
                              onClick={() => {
                                const list = [...(editingCard.alternateGreetings || [])];
                                [list[idx], list[idx + 1]] = [list[idx + 1], list[idx]];
                                updateEditingCard('alternateGreetings', list);
                              }}
                              className="rounded border border-slate-200 px-1.5 py-0.5 text-slate-500 disabled:opacity-30"
                            >↓</button>
                            <button
                              type="button"
                              onClick={() => {
                                if (greeting.trim() && typeof window !== 'undefined' && !window.confirm(`确定删除备用开场白 #${idx + 1} 吗？`)) {
                                  return;
                                }
                                const list = (editingCard.alternateGreetings || []).filter((_, i) => i !== idx);
                                updateEditingCard('alternateGreetings', list);
                              }}
                              className="rounded border border-rose-200 bg-rose-50 px-1.5 py-0.5 text-rose-600"
                            >删除</button>
                          </div>
                        </div>
                        <textarea
                          value={greeting}
                          onChange={(event) => {
                            const list = [...(editingCard.alternateGreetings || [])];
                            list[idx] = event.target.value;
                            updateEditingCard('alternateGreetings', list);
                          }}
                          maxLength={12000}
                          rows={3}
                          placeholder={`输入第 ${idx + 1} 条备用开场白（完整保留换行与多段落）`}
                          className="w-full resize-y rounded-lg border border-slate-200 bg-slate-50/50 p-2 text-[11px] leading-relaxed text-slate-800 outline-none focus:border-pink-300 focus:bg-white"
                        />
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div className="space-y-2 rounded-2xl border border-indigo-100 bg-indigo-50/30 p-2.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[10px] font-black text-indigo-900">
                    群聊专属开场白（CCv3 group_only_greetings · 共 {(editingCard.groupOnlyGreetings || []).length} 条）
                  </span>
                  <button
                    type="button"
                    onClick={() => updateEditingCard('groupOnlyGreetings', [...(editingCard.groupOnlyGreetings || []), ''].slice(0, 20))}
                    className="rounded-lg border border-indigo-200 bg-white px-2 py-0.5 text-[9.5px] font-bold text-indigo-600 hover:bg-indigo-50"
                  >
                    + 新增群开场
                  </button>
                </div>
                {(editingCard.groupOnlyGreetings || []).length > 0 && (
                  <div className="space-y-2">
                    {(editingCard.groupOnlyGreetings || []).map((greeting, idx) => (
                      <div key={`grp_${idx}`} className="rounded-xl border border-indigo-100 bg-white p-2 space-y-1">
                        <div className="flex items-center justify-between text-[9px] font-bold text-indigo-600">
                          <span>群聊开场 #{idx + 1}</span>
                          <button
                            type="button"
                            onClick={() => {
                              if (greeting.trim() && typeof window !== 'undefined' && !window.confirm(`确定删除群聊开场 #${idx + 1} 吗？`)) {
                                return;
                              }
                              updateEditingCard('groupOnlyGreetings', (editingCard.groupOnlyGreetings || []).filter((_, i) => i !== idx));
                            }}
                            className="rounded border border-rose-200 bg-rose-50 px-1.5 py-0.5 text-rose-600"
                          >删除</button>
                        </div>
                        <textarea
                          value={greeting}
                          onChange={(event) => {
                            const list = [...(editingCard.groupOnlyGreetings || [])];
                            list[idx] = event.target.value;
                            updateEditingCard('groupOnlyGreetings', list);
                          }}
                          maxLength={12000}
                          rows={2}
                          placeholder="仅在多人剧场群聊场景下触发的开场白"
                          className="w-full resize-y rounded-lg border border-slate-200 bg-slate-50/50 p-2 text-[11px] leading-relaxed text-slate-800 outline-none focus:border-indigo-300 focus:bg-white"
                        />
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div>
                {renderFieldHeader('对话范例', 'mesExamples', 'AI 生成对话范例')}
                <textarea
                  value={editingCard.mesExamples || ''}
                  onChange={(event) => updateEditingCard('mesExamples', event.target.value)}
                  maxLength={12000}
                  rows={6}
                  placeholder="<START>\n{{user}}: （玩家的互动或提问）\n{{char}}: （角色的典型回应，包含动作与台词）"
                  className="w-full resize-y rounded-xl border border-pink-100 bg-slate-50/60 p-2.5 text-xs leading-relaxed text-slate-800 outline-none placeholder:text-slate-400 focus:border-pink-300 focus:bg-white"
                />
              </div>

              <div>
                <span className="block text-[9px] font-bold text-slate-600 mb-1">历史后置指令</span>
                <textarea
                  value={editingCard.postHistoryInstructions || ''}
                  onChange={(event) => updateEditingCard('postHistoryInstructions', event.target.value)}
                  maxLength={12000}
                  rows={4}
                  placeholder="放在对话历史最末尾的强化指令（如强调不要替用户说话，可选）"
                  className="w-full resize-y rounded-xl border border-pink-100 bg-slate-50/60 p-2.5 text-xs leading-relaxed text-slate-800 outline-none focus:border-pink-300 focus:bg-white placeholder:text-slate-400/80"
                />
              </div>
              <div className="space-y-2 rounded-2xl border border-indigo-100 bg-indigo-50/35 p-3">
                <div>
                  <span className="text-[10px] font-black text-indigo-900">🔒 角色专属连接方案与破甲预设自动绑定（ST CharacterLocks）</span>
                  <p className="mt-0.5 text-[9px] text-slate-500">进入该角色对话时自动切换至下方指定的模型通道与破甲预设；留空则沿用全局配置。</p>
                </div>
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  <label className="text-[9.5px] font-bold text-slate-600">
                    专属 API 连接方案
                    <select
                      value={editingCard.preferredProfileId || ''}
                      onChange={(event) => updateEditingCard('preferredProfileId', event.target.value || undefined)}
                      className="mt-1 w-full rounded-xl border border-indigo-200 bg-white px-2.5 py-1.5 text-[10.5px] text-slate-800 outline-none focus:border-indigo-400"
                    >
                      <option value="">不绑定（跟随全局通道）</option>
                      {studioLockOptions.connProfiles.map((p: any) => (
                        <option key={p.id} value={p.id}>{p.name} ({p.model || p.protocol})</option>
                      ))}
                    </select>
                  </label>
                  <label className="text-[9.5px] font-bold text-slate-600">
                    专属破甲 / 编排预设
                    <select
                      value={editingCard.preferredPresetId || ''}
                      onChange={(event) => updateEditingCard('preferredPresetId', event.target.value || undefined)}
                      className="mt-1 w-full rounded-xl border border-indigo-200 bg-white px-2.5 py-1.5 text-[10.5px] text-slate-800 outline-none focus:border-indigo-400"
                    >
                      <option value="">不绑定（跟随全局预设）</option>
                      {studioLockOptions.jbPresets.map((p: any) => (
                        <option key={p.id} value={p.id}>{p.name}</option>
                      ))}
                    </select>
                  </label>
                </div>
              </div>
            </div>
          )}

          {studioStep === 'lorebook' && (
            <Suspense fallback={<div className="mt-4 rounded-2xl border border-pink-100 bg-white/80 p-6 text-center text-[11px] font-bold text-pink-500">正在加载内置世界书编辑器…</div>}>
              <TavernCardStudioAdvancedSteps activeKey="lorebook" ctx={{ customExprFileInputRef, customExpressions, editingCard, expandedStudioWbIds, exprPackAbortRef, exprPackProgress, generatingFieldKey, handleBatchGenerateMissingExpressions, handleCustomExprFileUpload, handleGenerateSingleField, handleSpriteUpload, handleWallpaperUpload, newCustomExprTag, removeSprite, removeWallpaper, setCustomExpressions, setEditingCard, setExpandedStudioWbIds, setNewCustomExprTag, setShowV3AssetsModal, setStudioKeywordDrafts, setStudioWbSearch, setVisualUploadError, showNotice, spriteFileInputRef, studioKeywordDrafts, studioWbSearch, triggerUploadCustomExpr, triggerUploadSprite, updateEditingCard, visualUploadError, wallpaperFileInputRef }} />
            </Suspense>
          )}

          {studioStep === 'voice' && (
            <Suspense fallback={<div className="mt-4 rounded-2xl border border-pink-100 bg-white/80 p-6 text-center text-[11px] font-bold text-pink-500">正在加载角色音色与专属覆写面板…</div>}>
              <TavernCardStudioAdvancedSteps activeKey="voice" ctx={{ currentTtsLabel, currentTtsVoiceOptions, currentTtsVoiceProfiles, editingCard, negPromptDraft, refAudioDraft, refPromptDraft, safetyConfig, setNegPromptDraft, setOverrideTick, setRefAudioDraft, setRefPromptDraft, setTtsVoiceIdDraft, showNotice, ttsVoiceIdDraft, updateEditingCard }} />
            </Suspense>
          )}

          {studioStep === 'regex' && (
            <Suspense fallback={<div className="mt-4 rounded-2xl border border-pink-100 bg-white/80 p-6 text-center text-[11px] font-bold text-pink-500">正在加载角色内置正则脚本编辑器…</div>}>
              <TavernCardStudioAdvancedSteps activeKey="regex" ctx={{ customExprFileInputRef, customExpressions, editingCard, expandedStudioWbIds, exprPackAbortRef, exprPackProgress, generatingFieldKey, handleBatchGenerateMissingExpressions, handleCustomExprFileUpload, handleGenerateSingleField, handleSpriteUpload, handleWallpaperUpload, newCustomExprTag, removeSprite, removeWallpaper, setCustomExpressions, setEditingCard, setExpandedStudioWbIds, setNewCustomExprTag, setShowV3AssetsModal, setStudioKeywordDrafts, setStudioWbSearch, setVisualUploadError, showNotice, spriteFileInputRef, studioKeywordDrafts, studioWbSearch, triggerUploadCustomExpr, triggerUploadSprite, updateEditingCard, visualUploadError, wallpaperFileInputRef }} />
            </Suspense>
          )}

          {studioStep === 'visuals' && (
            <Suspense fallback={<div className="mt-4 rounded-2xl border border-pink-100 bg-white/80 p-6 text-center text-[11px] font-bold text-pink-500">正在加载视觉立绘与换装编辑器…</div>}>
              <TavernCardStudioAdvancedSteps activeKey="visuals" ctx={{ customExprFileInputRef, customExpressions, editingCard, expandedStudioWbIds, exprPackAbortRef, exprPackProgress, generatingFieldKey, handleBatchGenerateMissingExpressions, handleCustomExprFileUpload, handleGenerateSingleField, handleSpriteUpload, handleWallpaperUpload, newCustomExprTag, removeSprite, removeWallpaper, setCustomExpressions, setEditingCard, setExpandedStudioWbIds, setNewCustomExprTag, setShowV3AssetsModal, setStudioKeywordDrafts, setStudioWbSearch, setVisualUploadError, showNotice, spriteFileInputRef, studioKeywordDrafts, studioWbSearch, triggerUploadCustomExpr, triggerUploadSprite, updateEditingCard, visualUploadError, wallpaperFileInputRef }} />
            </Suspense>
          )}

          {studioStep === 'preview' && (
            <div className="mt-4 space-y-3">
              <div className="rounded-3xl border border-pink-200 bg-white p-4 shadow-sm">
                <div className="flex items-center gap-3">
                  <div className="flex h-12 w-12 items-center justify-center overflow-hidden rounded-2xl text-2xl border border-pink-100 bg-pink-50">
                    {/^(?:https:|data:image\/)/i.test(editingCard.avatar) ? <img src={editingCard.avatar} alt={editingCard.name} className="h-full w-full object-cover" /> : editingCard.avatar}
                  </div>
                  <div className="min-w-0">
                    <p className="truncate text-sm font-black text-slate-800">{editingCard.name || '未命名角色'}</p>
                    <p className="text-[10px] text-pink-600">{editingCard.tag || '未分类'}</p>
                  </div>
                </div>
                <p className="mt-3 text-xs leading-relaxed text-slate-600">{editingCard.introduction || editingCard.description || '填写角色介绍后会显示在这里。'}</p>
                <div className="mt-3 rounded-2xl border border-pink-100 bg-pink-50/40 p-3 text-xs leading-relaxed text-slate-700">{editingCard.firstMessage || '填写开场白后可预览。'}</div>
              </div>

              <div className="flex items-center justify-between gap-2 rounded-2xl border border-pink-100 bg-white p-3 shadow-xs">
                <div>
                  <p className="text-[10px] font-black text-slate-800">导出此卡 JSON 文件</p>
                  <p className="text-[8.5px] text-slate-500">Character Card V2 兼容格式，可用于备份或导入其他酒馆客户端</p>
                </div>
                <button
                  type="button"
                  onClick={(event) => void handleExportCard(event, editingCard)}
                  className="flex items-center gap-1.5 rounded-xl border border-pink-200 bg-pink-50/80 px-3 py-2 text-[10px] font-black text-pink-700 hover:bg-pink-100 transition active:scale-95 shadow-xs"
                >
                  <Download className="h-3.5 w-3.5" />
                  导出角色卡
                </button>
              </div>

              <p className="rounded-xl border border-emerald-200 bg-emerald-50/80 p-2.5 text-[9px] leading-relaxed text-emerald-800">本页不直接发布到 DZMM。点击下方保存后，亦可在角色列表点击导出按钮得到兼容 JSON，再由你主动导入或上传到目标平台。</p>
            </div>
          )}

          <div className="sticky bottom-0 z-10 -mx-5 -mb-5 mt-4 flex items-center gap-2 border-t border-pink-100 bg-white/95 px-5 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom,0px))] backdrop-blur-md">
            <button
              type="button"
              onClick={() => closeStudioEditor(false)}
              className="flex-1 rounded-xl border border-slate-200 bg-white py-2.5 text-xs font-bold text-slate-600 hover:bg-slate-50 transition active:scale-95"
            >
              取消
            </button>
            <button
              type="button"
              onClick={saveStudioCard}
              className="flex flex-1 items-center justify-center gap-1 rounded-xl bg-gradient-to-r from-pink-500 to-rose-500 py-2.5 text-xs font-black text-white shadow-sm shadow-pink-500/20 active:scale-95"
            >
              <Save className="h-4 w-4" />
              <span>{isStudioDirty ? '保存本地角色卡 *' : '保存本地角色卡'}</span>
            </button>
          </div>
        </section>
        </div>,
    document.body,
  );
};
