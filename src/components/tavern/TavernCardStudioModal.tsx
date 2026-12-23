import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { BookOpen, Code2, Download, Eye, Image as ImageIcon, Pencil, Plus, Save, Sparkles, Trash2, Upload, Volume2, WandSparkles, X } from 'lucide-react';
import { DelimitedListInput } from './DelimitedListInput';
import type { TavernStore } from '../../core/tavern/tavernData';
import type { TavernCharacterCard, TavernEmotionKey } from '../../core/tavern/tavernTypes';
import {
  deleteCardCostume,
  getCardCostumeState,
  importSpritePackFromZip,
  setCardActiveCostume,
  upsertCardCostume,
} from '../../core/tavern/tavernCostumes';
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
import { getMissingExpressionEmotions } from '../../core/tavern/tavernExpressionPackGen';
import { loadTavernJailbreakConfig } from '../../core/tavern/tavernJailbreak';
import {
  CANONICAL_TAVERN_EMOTIONS,
  removeCardCustomExpressionSprite,
  type TavernCardCustomExpressionsMap,
} from '../../core/tavern/tavernEmotions';
import {
  buildAlternateGreetingPrompt,
  forkTavernCardVariant,
  parseAlternateGreetingReply,
} from '../../core/tavern/tavernCardWriter';
import { auditTavernCharacterCard } from '../../core/tavern/tavernCardLinter';
import { buildTavernAuxiliaryLlmGenerationOptions, loadTavernConnectionProfiles } from '../../core/tavern/tavernConnectionProfiles';
import { getTavernCardOverride, saveTavernCardOverride, type TavernCardOverride } from '../../core/tavern/tavernCardOverrides';
import { resolveTavernVoiceConfig } from '../../core/tavern/tavernVoice';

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
          className="tavern-card-studio max-h-[92vh] w-full max-w-lg overflow-y-auto rounded-t-3xl border border-pink-200/90 bg-white p-5 shadow-2xl sm:rounded-3xl"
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
                  onClick={async () => {
                    const suffix = window.prompt('输入变体后缀（如：现代AU / 番外篇 / 黑化线）：', '平行线变体');
                    if (suffix === null) return;
                    const forked = forkTavernCardVariant(editingCard, suffix.trim() || '平行线变体');
                    const ok = await store.addCardAsync(forked);
                    if (!ok) {
                      showNotice('派生变体卡失败：本地存储空间可能不足');
                      return;
                    }
                    setCards(store.getCards());
                    if (onForkStudioCard) onForkStudioCard(forked);
                    else setEditingCard(forked);
                    showNotice(`🎭 已派生新变体卡「${forked.name}」，可独立修改且不影响原卡`);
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

          {studioStep === 'lorebook' && (() => {
            const allEntries = editingCard.worldBookEntries || [];
            const query = studioWbSearch.trim().toLowerCase();
            const indexedEntries = allEntries
              .map((entry, index) => ({ entry, index }))
              .filter(({ entry }) => {
                if (!query) return true;
                return (
                  entry.keywords.some((k) => k.toLowerCase().includes(query))
                  || (entry.content || '').toLowerCase().includes(query)
                );
              });
            const autoExpandByDefault = allEntries.length <= 3;
            return (
              <div className="mt-4 space-y-3">
                <p className="rounded-xl border border-amber-200/80 bg-amber-50/80 p-2.5 text-[9px] leading-relaxed text-amber-800">
                  角色内置世界书只作为剧情上下文，保存时会自动同步到「世界书」独立管理（支持深度 @D / 优先级 / 正则 / 搜索）。导入或编辑不会自动开启硬件规则。
                </p>
                {editingCard.linkedWorldbookId && (
                  <p className="rounded-xl border border-sky-200/80 bg-sky-50/80 p-2.5 text-[9px] font-bold leading-relaxed text-sky-800">
                    📚 该角色已同步至顶部「世界书」页独立管理。如需微调 @D 深度注入、正则关键词或搜索大量条目，建议前往「世界书」页编辑。
                  </p>
                )}
                {allEntries.length > 0 && (
                  <div className="flex items-center gap-2">
                    <input
                      data-testid="studio-wb-search-input"
                      type="text"
                      value={studioWbSearch}
                      onChange={(event) => setStudioWbSearch(event.target.value)}
                      placeholder={`搜索卡内世界书关键词或正文（共 ${allEntries.length} 条）…`}
                      className="min-w-0 flex-1 rounded-xl border border-pink-200/80 bg-slate-50/60 px-2.5 py-1.5 text-[11px] text-slate-800 outline-none focus:border-pink-400 focus:bg-white"
                    />
                    {query && (
                      <span className="shrink-0 text-[9.5px] font-bold text-slate-500">
                        {indexedEntries.length}/{allEntries.length}
                      </span>
                    )}
                  </div>
                )}
                {indexedEntries.length === 0 && allEntries.length > 0 && (
                  <p className="rounded-xl border border-dashed border-pink-200 p-4 text-center text-[10px] text-slate-500">
                    未找到匹配「{studioWbSearch}」的世界书条目。
                  </p>
                )}
                {indexedEntries.map(({ entry, index }) => {
                  const rowKey = entry.id || String(index);
                  const isExpanded = expandedStudioWbIds[rowKey] ?? autoExpandByDefault;
                  const isEnabled = entry.enabled !== false;
                  const kwSummary = entry.keywords.length > 0 ? entry.keywords.slice(0, 4).join(' / ') : (entry.constant ? '蓝灯常驻' : '未设关键词');
                  return (
                    <div key={rowKey} className={`rounded-2xl border p-3 shadow-xs transition ${isEnabled ? 'border-pink-100/90 bg-white/95' : 'border-slate-200/80 bg-slate-50/75 opacity-75'}`}>
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <button
                          type="button"
                          onClick={() => setExpandedStudioWbIds((prev) => ({ ...prev, [rowKey]: !isExpanded }))}
                          className="flex min-w-0 flex-1 items-center gap-1.5 text-left"
                        >
                          <span className="shrink-0 text-[9px] text-slate-400">{isExpanded ? '▾' : '▸'}</span>
                          <span className="shrink-0 text-[10px] font-black text-pink-700">#{index + 1}</span>
                          <span className="min-w-0 truncate text-[10.5px] font-bold text-slate-700">{kwSummary}</span>
                        </button>
                        <div className="flex shrink-0 items-center gap-2">
                          <label className="flex cursor-pointer items-center gap-1 text-[9.5px] font-semibold text-emerald-700">
                            <input
                              type="checkbox"
                              checked={isEnabled}
                              onChange={(event) => updateEditingCard('worldBookEntries', allEntries.map((item, itemIndex) => itemIndex === index ? { ...item, enabled: event.target.checked } : item))}
                              className="h-3 w-3 accent-emerald-600"
                            />
                            启用
                          </label>
                          <label className="flex cursor-pointer items-center gap-1 text-[9.5px] font-semibold text-sky-700">
                            <input
                              type="checkbox"
                              checked={Boolean(entry.constant)}
                              onChange={(event) => updateEditingCard('worldBookEntries', allEntries.map((item, itemIndex) => itemIndex === index ? { ...item, constant: event.target.checked || undefined } : item))}
                              className="h-3 w-3 accent-sky-600"
                            />
                            蓝灯
                          </label>
                          <button
                            type="button"
                            onClick={() => {
                              if ((entry.content.trim() || entry.keywords.length > 0) && typeof window !== 'undefined' && !window.confirm(`确定删除卡内世界书条目 #${index + 1}（${kwSummary}）吗？`)) {
                                return;
                              }
                              updateEditingCard('worldBookEntries', allEntries.filter((_, itemIndex) => itemIndex !== index));
                            }}
                            className="text-[9px] font-bold text-rose-500 hover:text-rose-600"
                          >
                            删除
                          </button>
                        </div>
                      </div>
                      {!isExpanded && entry.content.trim() && (
                        <p className="mt-1 line-clamp-1 pl-4 text-[9.5px] text-slate-500">{entry.content}</p>
                      )}
                      {isExpanded && (
                        <div className="mt-2 space-y-2">
                          <input
                            value={studioKeywordDrafts[rowKey] ?? entry.keywords.join(', ')}
                            onChange={(event) => {
                              const rawInput = event.target.value;
                              setStudioKeywordDrafts((prev) => ({ ...prev, [rowKey]: rawInput }));
                              const nextKeywords = /^\s*\/[\s\S]+\/[gimsuydv]{0,8}\s*$/.test(rawInput)
                                ? [rawInput.trim()]
                                : rawInput.split(/[,，;；]+/).map((word) => word.trim()).filter(Boolean).slice(0, 40);
                              updateEditingCard('worldBookEntries', allEntries.map((item, itemIndex) => itemIndex === index ? { ...item, keywords: nextKeywords } : item));
                            }}
                            onBlur={() => {
                              setStudioKeywordDrafts((prev) => {
                                const next = { ...prev };
                                delete next[rowKey];
                                return next;
                              });
                            }}
                            placeholder={entry.constant ? '蓝灯常驻无需关键词（可留空）' : '关键词，支持中英文逗号分隔'}
                            className="w-full rounded-xl border border-pink-100 bg-slate-50/60 p-2 text-xs text-slate-800 outline-none focus:border-pink-300 focus:bg-white"
                          />
                          <textarea
                            value={entry.content}
                            onChange={(event) => updateEditingCard('worldBookEntries', allEntries.map((item, itemIndex) => itemIndex === index ? { ...item, content: event.target.value } : item))}
                            rows={3}
                            placeholder="填写命中关键词后自动注入的剧情世界观设定"
                            className="w-full resize-y rounded-xl border border-pink-100 bg-slate-50/60 p-2 text-xs leading-relaxed text-slate-800 outline-none focus:border-pink-300 focus:bg-white"
                          />
                          <div className="flex flex-wrap items-center gap-2 rounded-lg border border-slate-100 bg-slate-50/80 px-2 py-1.5 text-[9.5px]">
                            <label className="flex cursor-pointer items-center gap-1 font-semibold text-slate-600">
                              <input
                                type="checkbox"
                                checked={entry.useProbability !== false}
                                onChange={(event) => updateEditingCard('worldBookEntries', allEntries.map((item, itemIndex) => itemIndex === index ? { ...item, useProbability: event.target.checked } : item))}
                                className="h-3 w-3 accent-indigo-500"
                              />
                              启用触发概率 ({entry.probability ?? 100}%)
                            </label>
                            <DelimitedListInput
                              values={entry.personaFilter?.names}
                              splitRegex={/[,，]/}
                              onChangeValues={(names) => {
                                updateEditingCard('worldBookEntries', allEntries.map((item, itemIndex) => {
                                  if (itemIndex !== index) return item;
                                  const prev = item.personaFilter || {};
                                  const next = { ...prev, names: names.length > 0 ? names : undefined };
                                  const empty = !next.isExclude && !(next.names?.length) && !(next.requiredNames?.length) && !(next.excludedNames?.length);
                                  return { ...item, personaFilter: empty ? undefined : next };
                                }));
                              }}
                              placeholder="限定玩家人设 personaFilter（逗号分隔，可选）"
                              className="min-w-[160px] flex-1 rounded-lg border border-violet-200 bg-white px-2 py-0.5 text-[9.5px] text-slate-700 outline-none focus:border-violet-400"
                            />
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })}
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => void handleGenerateSingleField('lorebook')}
                    disabled={Boolean(generatingFieldKey)}
                    className="flex flex-1 items-center justify-center gap-1 rounded-xl border border-pink-200 bg-pink-50/80 py-2.5 text-[10px] font-bold text-pink-700 hover:bg-pink-100 transition active:scale-95 disabled:opacity-40 shadow-xs"
                  >
                    <Sparkles className={`h-3.5 w-3.5 text-pink-500 ${generatingFieldKey === 'lorebook' ? 'animate-spin' : ''}`} />
                    <span>{generatingFieldKey === 'lorebook' ? 'AI 正在构思设定...' : 'AI 构思世界书条目'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const newId = `studio_world_${Date.now()}`;
                      setExpandedStudioWbIds((prev) => ({ ...prev, [newId]: true }));
                      updateEditingCard('worldBookEntries', [...allEntries, { id: newId, keywords: ['新关键词'], content: '填写命中后注入的剧情设定。', enabled: true }]);
                    }}
                    className="flex flex-1 items-center justify-center gap-1 rounded-xl border border-dashed border-pink-300 bg-white py-2.5 text-[10px] font-bold text-slate-600 hover:bg-pink-50 transition active:scale-95 shadow-xs"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    手动添加空白条目
                  </button>
                </div>
              </div>
            );
          })()}

          {studioStep === 'voice' && <div className="mt-4 space-y-3">
            <div className="rounded-2xl border border-pink-100 bg-pink-50/60 p-3">
              <div className="flex items-center justify-between gap-2">
                <div><p className="text-[10px] font-black text-pink-800">当前全局引擎</p><p className="mt-0.5 text-xs font-black text-slate-800">{currentTtsLabel}</p></div>
                <span className="rounded-full bg-pink-100 px-2 py-1 text-[9px] font-bold text-pink-700">系统设置同步</span>
              </div>
              <p className="mt-2 text-[9px] leading-4 text-slate-500">角色音色只在保存时的 TTS 引擎中生效。切换到其他引擎或音色不可用时，会自动使用系统设置中的全局预设音色。</p>
            </div>
            <label className="flex items-center justify-between rounded-xl border border-pink-100 bg-white p-3 text-xs font-bold text-slate-800">启用角色专属 TTS 音色<input type="checkbox" checked={editingCard.voiceSettings?.enabled === true} onChange={(event) => updateEditingCard('voiceSettings', { ...(editingCard.voiceSettings || { enabled: false }), enabled: event.target.checked })} className="h-4 w-4 accent-pink-500" /></label>

            {editingCard.voiceSettings?.enabled === true && currentTtsVoiceOptions.length > 0 && <>
              {editingCard.voiceSettings.engine && editingCard.voiceSettings.engine !== safetyConfig.ttsEngine && <p className="rounded-xl border border-amber-200 bg-amber-50/80 px-3 py-2 text-[9px] font-bold leading-4 text-amber-800">该角色保存的是 {editingCard.voiceSettings.engine === 'siliconflow' ? '硅基流动' : '火山豆包'} 音色，与当前引擎不同；聊天中暂时使用全局预设。选择下方音色可改为当前引擎。</p>}
              <div className="grid grid-cols-2 gap-2">
                {currentTtsVoiceOptions.map((voice) => {
                  const selected = editingCard.voiceSettings?.engine === safetyConfig.ttsEngine && editingCard.voiceSettings?.voiceId === voice.id;
                  return <button key={voice.id} type="button" title={voice.id} onClick={() => updateEditingCard('voiceSettings', {
                    ...(editingCard.voiceSettings || { enabled: true }),
                    enabled: true,
                    engine: safetyConfig.ttsEngine === 'siliconflow' ? 'siliconflow' : 'volcengine_tts',
                    voiceId: voice.id,
                    voiceName: voice.name,
                    profileId: undefined,
                  })} className={`rounded-xl border px-2.5 py-2.5 text-left transition-all ${selected ? 'border-pink-400 bg-gradient-to-r from-pink-500 to-rose-500 text-white shadow-sm' : 'border-pink-100 bg-white text-slate-700 hover:border-pink-200'}`}><span className="block truncate text-[10px] font-bold">{voice.name}</span><span className={`mt-0.5 block text-[8.5px] ${selected ? 'text-white/90' : 'text-slate-400'}`}>{voice.gender} · {voice.detail}</span></button>;
                })}
              </div>

              {currentTtsVoiceProfiles.length > 0 && <div className="space-y-2 rounded-2xl border border-pink-100 bg-pink-50/40 p-3">
                <div><p className="text-[10px] font-black text-pink-800">已保存的角色声线</p><p className="mt-0.5 text-[8.5px] text-slate-500">来自系统设置的声线工坊，选择后会连同调音参数一起应用。</p></div>
                <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
                  {currentTtsVoiceProfiles.map((profile) => {
                    const selected = editingCard.voiceSettings?.profileId === profile.id;
                    return <button key={profile.id} type="button" onClick={() => updateEditingCard('voiceSettings', {
                      enabled: true,
                      engine: profile.engine,
                      voiceId: profile.baseVoiceId,
                      voiceName: profile.baseVoiceName,
                      profileId: profile.id,
                      speed: profile.rate,
                      pitch: profile.pitch,
                      gain: profile.gain,
                    })} className={`rounded-xl border px-2.5 py-2 text-left transition ${selected ? 'border-pink-400 bg-pink-500 text-white' : 'border-pink-100 bg-white text-slate-700'}`}>
                      <span className="block truncate text-[10px] font-bold">{profile.name}</span>
                      <span className={`mt-0.5 block truncate text-[8.5px] ${selected ? 'text-white/90' : 'text-slate-400'}`}>{profile.baseVoiceName} · {profile.rate.toFixed(1)}x · {profile.gain > 0 ? '+' : ''}{profile.gain}dB</span>
                    </button>;
                  })}
                </div>
              </div>}

              {resolveTavernVoiceConfig(editingCard.voiceSettings, safetyConfig.ttsEngine) && <div className="space-y-2 rounded-2xl border border-pink-100 bg-white p-3">
                <div className="flex items-center justify-between text-[9px] font-bold text-slate-600"><span>角色语速</span><span className="font-mono text-pink-600">{(editingCard.voiceSettings?.speed ?? 1).toFixed(1)}x</span></div>
                <input type="range" min={0.7} max={1.4} step={0.1} value={editingCard.voiceSettings?.speed ?? 1} onChange={(event) => updateEditingCard('voiceSettings', { ...editingCard.voiceSettings!, profileId: undefined, speed: Number(event.target.value) })} className="w-full accent-pink-500" />
                {safetyConfig.ttsEngine === 'volcengine_tts' && <><div className="flex items-center justify-between text-[9px] font-bold text-slate-600"><span>角色音调</span><span className="font-mono text-cyan-600">{(editingCard.voiceSettings?.pitch ?? 1).toFixed(2)}x</span></div><input type="range" min={0.8} max={1.3} step={0.05} value={editingCard.voiceSettings?.pitch ?? 1} onChange={(event) => updateEditingCard('voiceSettings', { ...editingCard.voiceSettings!, profileId: undefined, pitch: Number(event.target.value) })} className="w-full accent-cyan-500" /></>}
                <div className="flex items-center justify-between text-[9px] font-bold text-slate-600"><span>角色音量增益</span><span className="font-mono text-amber-600">{(editingCard.voiceSettings?.gain ?? 0) > 0 ? '+' : ''}{editingCard.voiceSettings?.gain ?? 0} dB</span></div>
                <input type="range" min={-10} max={10} step={1} value={editingCard.voiceSettings?.gain ?? 0} onChange={(event) => updateEditingCard('voiceSettings', { ...editingCard.voiceSettings!, profileId: undefined, gain: Number(event.target.value) })} className="w-full accent-amber-500" />
              </div>}
              {!resolveTavernVoiceConfig(editingCard.voiceSettings, safetyConfig.ttsEngine) && <p className="rounded-xl bg-slate-50 px-3 py-2 text-[9px] font-bold text-slate-500">尚未选择当前引擎的角色音色，实际朗读将使用全局预设。</p>}
            </>}

            {editingCard.voiceSettings?.enabled === true && currentTtsVoiceOptions.length === 0 && <p className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-3 text-[9px] font-bold leading-4 text-slate-600">当前引擎没有可供角色单独选择的在线音色，角色会直接使用系统设置中的全局预设。</p>}
            <button type="button" onClick={() => void import('../../core/voice/ttsManager').then(({ TTSManager }) => TTSManager.getInstance().speak(`你好，我是${editingCard.name}，这是我的角色语音试听。`, resolveTavernVoiceConfig(editingCard.voiceSettings, safetyConfig.ttsEngine), undefined, undefined, undefined, undefined, { force: true })).catch((err) => console.warn('TTS preview error:', err))} className="flex w-full items-center justify-center gap-1.5 rounded-xl border border-pink-200 bg-pink-50/70 py-2.5 text-[10px] font-black text-pink-700 hover:bg-pink-100 transition active:scale-95"><Volume2 className="h-3.5 w-3.5" />试听当前实际音色</button>

            {/* 单聊角色专属通道覆盖：连接方案 / 破甲预设 / 自定义 TTS 音色 */}
            {(() => {
              const cardOverride: TavernCardOverride = getTavernCardOverride(editingCard.id) || {};
              const savedProfiles = loadTavernConnectionProfiles();
              const jbPresets = loadTavernJailbreakConfig().presets;
              const effectiveProfileId = editingCard.preferredProfileId || cardOverride.profileId || '';
              const effectivePresetId = editingCard.preferredPresetId || cardOverride.presetId || '';
              const patchOverride = (patch: Partial<TavernCardOverride>, silent = false) => {
                saveTavernCardOverride(editingCard.id, { ...cardOverride, ...patch });
                setOverrideTick((t) => t + 1);
                if (!silent) showNotice('角色专属模型/预设/音色覆盖已保存');
              };
              return (
                <div className="space-y-2 rounded-2xl border border-indigo-100 bg-indigo-50/40 p-3">
                  <div>
                    <p className="text-[10.5px] font-black text-indigo-900">⚡ 单聊专属联动覆盖（切卡自动生效，不改全局）</p>
                    <p className="text-[8.5px] text-slate-500">可为本角色单独绑定模型连接方案、破甲预设及自定义 TTS 音色 ID（文本项失焦自动保存）。</p>
                  </div>
                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                    <label className="block text-[9.5px] font-bold text-slate-700">
                      专属模型连接方案
                      <select
                        value={effectiveProfileId}
                        onChange={(e) => {
                          const nextId = e.target.value || undefined;
                          updateEditingCard('preferredProfileId', nextId);
                          patchOverride({ profileId: nextId });
                        }}
                        className="mt-1 w-full rounded-xl border border-indigo-200 bg-white px-2.5 py-1.5 text-[10px]"
                      >
                        <option value="">跟随全局模型通道</option>
                        {savedProfiles.map((p) => (
                          <option key={p.id} value={p.id}>{p.name} ({p.model})</option>
                        ))}
                      </select>
                    </label>
                    <label className="block text-[9.5px] font-bold text-slate-700">
                      专属破甲 / 编排预设
                      <select
                        value={effectivePresetId}
                        onChange={(e) => {
                          const nextId = e.target.value || undefined;
                          updateEditingCard('preferredPresetId', nextId);
                          patchOverride({ presetId: nextId });
                        }}
                        className="mt-1 w-full rounded-xl border border-indigo-200 bg-white px-2.5 py-1.5 text-[10px]"
                      >
                        <option value="">跟随全局破甲预设</option>
                        {jbPresets.map((p) => (
                          <option key={p.id} value={p.id}>{p.name}</option>
                        ))}
                      </select>
                    </label>
                  </div>
                  <label className="block text-[9.5px] font-bold text-slate-700">
                    专属自定义 TTS 音色 ID（Fish Reference ID / ElevenLabs / OpenAI Voice）
                    <input
                      value={ttsVoiceIdDraft}
                      onChange={(e) => setTtsVoiceIdDraft(e.target.value)}
                      onBlur={() => {
                        const nextVal = ttsVoiceIdDraft.trim() || undefined;
                        if (nextVal !== (cardOverride.customTtsVoiceId || undefined)) {
                          patchOverride({ customTtsVoiceId: nextVal });
                        }
                      }}
                      placeholder="留空则沿用全局自定义 TTS 音色"
                      className="mt-1 w-full rounded-xl border border-indigo-200 bg-white px-2.5 py-1.5 font-mono text-[10px]"
                    />
                  </label>
                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                    <label className="block text-[9.5px] font-bold text-slate-700">
                      角色专属 CFG 引导系数（ST cfg-scale，0.5~5.0）
                      <input
                        type="number"
                        step="0.1"
                        min={0.5}
                        max={5}
                        value={cardOverride.cfgScale ?? ''}
                        onChange={(e) => {
                          const raw = e.target.value.trim();
                          patchOverride({ cfgScale: raw ? Number(raw) : undefined });
                        }}
                        placeholder="留空则跟随全局通道"
                        className="mt-1 w-full rounded-xl border border-indigo-200 bg-white px-2.5 py-1.5 font-mono text-[10px]"
                      />
                    </label>
                    <label className="block text-[9.5px] font-bold text-slate-700">
                      角色专属负向提示词（Negative Prompt）
                      <input
                        value={negPromptDraft}
                        onChange={(e) => setNegPromptDraft(e.target.value)}
                        onBlur={() => {
                          const nextVal = negPromptDraft.trim() || undefined;
                          if (nextVal !== (cardOverride.negativePrompt || undefined)) {
                            patchOverride({ negativePrompt: nextVal });
                          }
                        }}
                        placeholder="如：不要跳出人设、不要使用现代网络梗"
                        className="mt-1 w-full rounded-xl border border-indigo-200 bg-white px-2.5 py-1.5 text-[10px]"
                      />
                    </label>
                  </div>
                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                    <label className="block text-[9.5px] font-bold text-slate-700">
                      GPT-SoVITS 参考音频路径（可选）
                      <input
                        value={refAudioDraft}
                        onChange={(e) => setRefAudioDraft(e.target.value)}
                        onBlur={() => {
                          const nextVal = refAudioDraft.trim() || undefined;
                          if (nextVal !== (cardOverride.customTtsRefAudioPath || undefined)) {
                            patchOverride({ customTtsRefAudioPath: nextVal });
                          }
                        }}
                        placeholder="如 ref/char.wav"
                        className="mt-1 w-full rounded-xl border border-indigo-200 bg-white px-2.5 py-1.5 font-mono text-[10px]"
                      />
                    </label>
                    <label className="block text-[9.5px] font-bold text-slate-700">
                      GPT-SoVITS 参考台词（可选）
                      <input
                        value={refPromptDraft}
                        onChange={(e) => setRefPromptDraft(e.target.value)}
                        onBlur={() => {
                          const nextVal = refPromptDraft.trim() || undefined;
                          if (nextVal !== (cardOverride.customTtsPromptText || undefined)) {
                            patchOverride({ customTtsPromptText: nextVal });
                          }
                        }}
                        placeholder="参考音频对应的台词"
                        className="mt-1 w-full rounded-xl border border-indigo-200 bg-white px-2.5 py-1.5 text-[10px]"
                      />
                    </label>
                  </div>
                </div>
              );
            })()}
          </div>}

          {studioStep === 'regex' && (
            <div className="mt-4 space-y-3">
              <div className="flex items-center justify-between gap-2 rounded-2xl border border-violet-100 bg-violet-50/50 p-3">
                <div>
                  <p className="text-[10.5px] font-black text-violet-900">角色卡内置 ST 正则脚本 ({editingCard.regexScripts?.length || 0})</p>
                  <p className="text-[8.5px] text-violet-700/80">随本角色卡导入导出，仅在与本角色对话时生效（支持 markdownOnly / promptOnly）。</p>
                </div>
                <button
                  type="button"
                  onClick={() => updateEditingCard('regexScripts', [
                    ...(editingCard.regexScripts || []),
                    {
                      id: `card_rx_${Date.now().toString(36)}`,
                      scriptName: `角色正则 ${(editingCard.regexScripts?.length || 0) + 1}`,
                      findRegex: '',
                      replaceString: '',
                      trimStrings: [],
                      placement: [2],
                      disabled: false,
                      markdownOnly: true,
                      promptOnly: false,
                      cardId: editingCard.id,
                    },
                  ])}
                  className="flex shrink-0 items-center gap-1 rounded-xl bg-violet-600 px-2.5 py-1.5 text-[9.5px] font-black text-white shadow-xs active:scale-95"
                >
                  <Plus className="h-3 w-3" />添加脚本
                </button>
              </div>
              {(editingCard.regexScripts || []).map((script, idx) => (
                <div key={script.id} className="space-y-2 rounded-2xl border border-violet-100 bg-white p-3">
                  <div className="flex items-center justify-between gap-2">
                    <input
                      value={script.scriptName}
                      onChange={(e) => {
                        const next = [...(editingCard.regexScripts || [])];
                        next[idx] = { ...script, scriptName: e.target.value };
                        updateEditingCard('regexScripts', next);
                      }}
                      placeholder="脚本名称"
                      className="min-w-0 flex-1 rounded-lg border border-violet-100 bg-slate-50/70 px-2 py-1 text-[10.5px] font-bold"
                    />
                    <label className="flex items-center gap-1 text-[9px] font-bold text-slate-600">
                      <input
                        type="checkbox"
                        checked={!script.disabled}
                        onChange={(e) => {
                          const next = [...(editingCard.regexScripts || [])];
                          next[idx] = { ...script, disabled: !e.target.checked };
                          updateEditingCard('regexScripts', next);
                        }}
                        className="accent-violet-600"
                      />
                      启用
                    </label>
                    <button
                      type="button"
                      onClick={() => updateEditingCard('regexScripts', (editingCard.regexScripts || []).filter((_, i) => i !== idx))}
                      aria-label={`删除正则 ${script.scriptName}`}
                      className="rounded-lg p-1 text-slate-400 hover:bg-rose-50 hover:text-rose-500"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                  <input
                    value={script.findRegex}
                    onChange={(e) => {
                      const next = [...(editingCard.regexScripts || [])];
                      next[idx] = { ...script, findRegex: e.target.value };
                      updateEditingCard('regexScripts', next);
                    }}
                    placeholder="查找正则（例如 /<status>[\s\S]*?<\/status>/gi）"
                    className="w-full rounded-lg border border-violet-100 bg-slate-50/70 px-2 py-1.5 font-mono text-[10px]"
                  />
                  <textarea
                    rows={2}
                    value={script.replaceString}
                    onChange={(e) => {
                      const next = [...(editingCard.regexScripts || [])];
                      next[idx] = { ...script, replaceString: e.target.value };
                      updateEditingCard('regexScripts', next);
                    }}
                    placeholder="替换为（留空删除，支持 $1、{{match}} 或 HTML 卡片）"
                    className="w-full resize-y rounded-lg border border-violet-100 bg-slate-50/70 px-2 py-1.5 font-mono text-[10px]"
                  />
                  <div className="flex flex-wrap gap-2 text-[9px] font-bold text-slate-600">
                    {([
                      [1, '用户输入'],
                      [2, 'AI 回复'],
                      [3, '斜杠命令'],
                      [5, '世界书'],
                      [6, '思维链'],
                    ] as const).map(([code, label]) => (
                      <label key={code} className="flex items-center gap-1">
                        <input
                          type="checkbox"
                          checked={(script.placement || [2]).includes(code)}
                          onChange={(e) => {
                            const next = [...(editingCard.regexScripts || [])];
                            const cur = script.placement || [2];
                            next[idx] = {
                              ...script,
                              placement: e.target.checked ? [...new Set([...cur, code])] : cur.filter((p) => p !== code),
                            };
                            updateEditingCard('regexScripts', next);
                          }}
                          className="accent-violet-600"
                        />
                        {label}
                      </label>
                    ))}
                    <label className="flex items-center gap-1">
                      <input
                        type="checkbox"
                        checked={script.markdownOnly}
                        onChange={(e) => {
                          const next = [...(editingCard.regexScripts || [])];
                          next[idx] = { ...script, markdownOnly: e.target.checked };
                          updateEditingCard('regexScripts', next);
                        }}
                        className="accent-violet-600"
                      />
                      仅美化显示
                    </label>
                    <label className="flex items-center gap-1">
                      <input
                        type="checkbox"
                        checked={script.promptOnly}
                        onChange={(e) => {
                          const next = [...(editingCard.regexScripts || [])];
                          next[idx] = { ...script, promptOnly: e.target.checked };
                          updateEditingCard('regexScripts', next);
                        }}
                        className="accent-violet-600"
                      />
                      仅发给 AI 时生效
                    </label>
                    <label className="flex items-center gap-1">
                      <input
                        type="checkbox"
                        checked={script.runOnEdit === true}
                        onChange={(e) => {
                          const next = [...(editingCard.regexScripts || [])];
                          next[idx] = { ...script, runOnEdit: e.target.checked };
                          updateEditingCard('regexScripts', next);
                        }}
                        className="accent-violet-600"
                      />
                      改楼运行
                    </label>
                  </div>
                  <div className="grid grid-cols-3 gap-1.5 text-[8.5px] font-bold text-slate-600">
                    <label>
                      宏替换
                      <select
                        value={script.substituteRegex ?? 0}
                        onChange={(e) => {
                          const next = [...(editingCard.regexScripts || [])];
                          next[idx] = { ...script, substituteRegex: Number(e.target.value) as 0 | 1 | 2 };
                          updateEditingCard('regexScripts', next);
                        }}
                        className="mt-0.5 w-full rounded border border-violet-100 bg-slate-50/70 px-1.5 py-0.5 text-[9px]"
                      >
                        <option value={0}>0·不替换</option>
                        <option value={1}>1·Raw</option>
                        <option value={2}>2·Escaped</option>
                      </select>
                    </label>
                    <label>
                      minDepth
                      <input
                        type="number"
                        min={0}
                        value={script.minDepth ?? ''}
                        onChange={(e) => {
                          const next = [...(editingCard.regexScripts || [])];
                          next[idx] = { ...script, minDepth: e.target.value === '' ? null : Math.max(0, Math.round(Number(e.target.value) || 0)) };
                          updateEditingCard('regexScripts', next);
                        }}
                        placeholder="不限"
                        className="mt-0.5 w-full rounded border border-violet-100 bg-slate-50/70 px-1.5 py-0.5 font-mono text-[9px]"
                      />
                    </label>
                    <label>
                      maxDepth
                      <input
                        type="number"
                        min={0}
                        value={script.maxDepth ?? ''}
                        onChange={(e) => {
                          const next = [...(editingCard.regexScripts || [])];
                          next[idx] = { ...script, maxDepth: e.target.value === '' ? null : Math.max(0, Math.round(Number(e.target.value) || 0)) };
                          updateEditingCard('regexScripts', next);
                        }}
                        placeholder="不限"
                        className="mt-0.5 w-full rounded border border-violet-100 bg-slate-50/70 px-1.5 py-0.5 font-mono text-[9px]"
                      />
                    </label>
                  </div>
                  <DelimitedListInput
                    values={script.trimStrings}
                    joinSeparator=" | "
                    splitRegex={/\s*\|\s*/}
                    trimItems={false}
                    onChangeValues={(trimStrings) => {
                      const next = [...(editingCard.regexScripts || [])];
                      next[idx] = { ...script, trimStrings };
                      updateEditingCard('regexScripts', next);
                    }}
                    placeholder="trimStrings 修剪子串（可选，用 | 分隔多个）"
                    className="w-full rounded-lg border border-violet-100 bg-slate-50/70 px-2 py-1 font-mono text-[9px]"
                  />
                </div>
              ))}
              {(!editingCard.regexScripts || editingCard.regexScripts.length === 0) && (
                <div className="rounded-2xl border border-dashed border-violet-200 p-6 text-center text-[10px] text-slate-500">
                  该角色卡暂无内置正则脚本。点右上角可手动添加，或导入带 <code>regex_scripts</code> 的 PNG/JSON/.charx 卡自动带入。
                </div>
              )}
            </div>
          )}

          {studioStep === 'visuals' && (
            <div className="mt-4 space-y-4">
              <input
                ref={wallpaperFileInputRef}
                type="file"
                accept="image/*"
                onChange={(e) => void handleWallpaperUpload(e)}
                className="hidden"
              />
              <input
                ref={spriteFileInputRef}
                type="file"
                accept="image/*"
                onChange={(e) => void handleSpriteUpload(e)}
                className="hidden"
              />

              {visualUploadError && (
                <div className="rounded-xl border border-rose-200 bg-rose-50/80 p-2.5 text-[10px] text-rose-700">
                  {visualUploadError}
                </div>
              )}

              {/* 专属场景背景壁纸 */}
              <div className="rounded-2xl border border-pink-100 bg-white/90 p-3 space-y-3">
                <div className="flex items-center justify-between">
                  <div>
                    <h5 className="text-xs font-black text-slate-800 flex items-center gap-1.5">
                      <ImageIcon className="h-3.5 w-3.5 text-pink-500" />
                      角色专属场景壁纸
                    </h5>
                    <p className="text-[9px] text-slate-500">
                      进入该角色聊天时自动呈现专属场景，带安全暗色遮罩保护文字可读性
                    </p>
                  </div>
                  {editingCard.sceneWallpaper && (
                    <button
                      type="button"
                      onClick={removeWallpaper}
                      className="text-[9px] font-bold text-rose-500 hover:text-rose-600"
                    >
                      移除壁纸
                    </button>
                  )}
                </div>

                {editingCard.sceneWallpaper ? (
                  <div className="relative h-36 w-full overflow-hidden rounded-xl border border-pink-100">
                    <img
                      src={editingCard.sceneWallpaper}
                      alt="场景壁纸预览"
                      className="h-full w-full object-cover"
                    />
                    <div
                      className="absolute inset-0 flex flex-col justify-end p-2.5 backdrop-blur-[1px]"
                      style={{
                        backgroundColor: `rgba(2, 6, 23, ${editingCard.sceneWallpaperOverlay ?? 0.65})`,
                      }}
                    >
                      <span className="text-[10px] font-bold text-white drop-shadow">
                        实机暗度预览 (遮罩 {Math.round((editingCard.sceneWallpaperOverlay ?? 0.65) * 100)}%)
                      </span>
                      <span className="text-[8.5px] text-slate-300 drop-shadow">
                        “角色台词与动作描述在此背景下保持清晰可读”
                      </span>
                    </div>
                  </div>
                ) : (
                  <div
                    onClick={() => wallpaperFileInputRef.current?.click()}
                    className="flex h-24 w-full cursor-pointer flex-col items-center justify-center rounded-xl border border-dashed border-pink-200 bg-pink-50/30 p-3 text-center transition-colors hover:border-pink-400 hover:bg-pink-50/60"
                  >
                    <Upload className="h-5 w-5 text-pink-500 mb-1" />
                    <span className="text-[10px] font-bold text-slate-700">点击上传专属场景壁纸</span>
                    <span className="text-[8.5px] text-slate-400">支持横图/竖图，自动优化压缩至 WebP</span>
                  </div>
                )}

                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => wallpaperFileInputRef.current?.click()}
                    className="flex-1 flex items-center justify-center gap-1 rounded-xl border border-pink-200 bg-pink-50/80 py-2 text-[10px] font-bold text-pink-700 hover:bg-pink-100 transition active:scale-95"
                  >
                    <Upload className="h-3 w-3" />
                    {editingCard.sceneWallpaper ? '替换壁纸图片' : '选择图片上传'}
                  </button>
                </div>

                {editingCard.sceneWallpaper && (
                  <div className="space-y-1.5 pt-1 border-t border-pink-100">
                    <div className="flex items-center justify-between text-[9px] font-bold text-slate-600">
                      <span>安全暗色遮罩</span>
                      <span className="font-mono text-pink-600">
                        {Math.round((editingCard.sceneWallpaperOverlay ?? 0.65) * 100)}%
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0.2}
                      max={0.9}
                      step={0.05}
                      value={editingCard.sceneWallpaperOverlay ?? 0.65}
                      onChange={(e) => updateEditingCard('sceneWallpaperOverlay', Number(e.target.value))}
                      className="w-full accent-pink-500"
                    />
                    <p className="text-[8px] text-slate-400">
                      数值越高背景越暗，气泡和动作着色文字越突出。推荐 60% ~ 75%。
                    </p>
                  </div>
                )}
              </div>

              {/* Wave 38: `.charx` V3 内嵌资产库入口 */}
              {editingCard.v3Assets && Object.keys(editingCard.v3Assets).length > 0 && (
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-indigo-200 bg-indigo-50/70 px-3 py-2.5">
                  <div className="min-w-0 flex-1">
                    <div className="text-[11px] font-black text-indigo-900">
                      📦 V3 内嵌资产库（{Object.keys(editingCard.v3Assets).length} 项）
                    </div>
                    <p className="text-[9px] text-indigo-700/80">
                      浏览 `.charx` 角色卡自带的隐藏 CG / 场景 / 表情，一键设为壁纸、头像或绑定表情槽。
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setShowV3AssetsModal(true)}
                    className="shrink-0 rounded-xl bg-indigo-600 px-3 py-1.5 text-[10px] font-black text-white shadow-xs hover:bg-indigo-700 active:scale-95 transition"
                  >
                    打开资产库
                  </button>
                </div>
              )}

              {/* 角色专属表情差分立绘 */}
              <div className="rounded-2xl border border-pink-100 bg-white/90 p-3 space-y-3">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="min-w-0 flex-1">
                    <h5 className="text-xs font-black text-slate-800 flex items-center gap-1.5">
                      <span className="text-sm">🎭</span>
                      8 槽位表情差分立绘 & 多套换装 (Costumes)
                    </h5>
                    <p className="text-[9px] text-slate-500">
                      支持一键导入扁平/分目录 .zip 立绘包，或用生图通道批量补全缺失表情；聊天中可用 <code>/costume 服装名</code> 即时换装。
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                    {exprPackProgress?.running ? (
                      <button
                        type="button"
                        onClick={() => exprPackAbortRef.current?.abort()}
                        className="rounded-xl border border-rose-300 bg-rose-50 px-2.5 py-1.5 text-[9.5px] font-black text-rose-700 hover:bg-rose-100 transition"
                      >
                        ⏹ 停止 ({exprPackProgress.current}/{exprPackProgress.total} {exprPackProgress.label})
                      </button>
                    ) : (() => {
                      const missingCount = getMissingExpressionEmotions(editingCard).length;
                      return (
                        <button
                          type="button"
                          onClick={handleBatchGenerateMissingExpressions}
                          disabled={missingCount === 0}
                          className="rounded-xl border border-pink-200 bg-pink-50 px-2.5 py-1.5 text-[9.5px] font-black text-pink-700 hover:bg-pink-100 disabled:opacity-45 transition"
                          title="结合角色外貌锁与设定，串行补全全部空缺表情槽"
                        >
                          🎨 AI 补全缺失表情 ({missingCount})
                        </button>
                      );
                    })()}
                    <label className="cursor-pointer rounded-xl border border-violet-200 bg-violet-50 px-2.5 py-1.5 text-[9.5px] font-black text-violet-700 hover:bg-violet-100 transition">
                      📦 导入 .zip 立绘包
                      <input
                        type="file"
                        accept=".zip,application/zip"
                        className="hidden"
                        onChange={async (e) => {
                        const file = e.target.files?.[0];
                        if (!file || !editingCard) return;
                        const targetCardId = editingCard.id;
                        const hadDefaultExpressions = Object.keys(editingCard.expressions || {}).length > 0;
                        try {
                          const defaultName = file.name.replace(/\.zip$/i, '').trim().slice(0, 24) || '新换装';
                          const imported = await importSpritePackFromZip(await file.arrayBuffer(), defaultName);
                          if (imported.importedCount === 0) {
                            setVisualUploadError('压缩包内未识别到带情绪名（如 happy/blush/angry/neutral）的图片文件');
                            return;
                          }
                          setVisualUploadError('');
                          for (const [cName, sprites] of Object.entries(imported.costumes)) {
                            upsertCardCostume(targetCardId, cName, sprites, false);
                          }
                          // 如果扁平单包且当前角色尚未上传默认立绘，同时填充默认 expressions（仅在仍编辑同一张卡时写入）
                          const firstSprites = imported.costumes[imported.costumeNames[0]];
                          if (imported.costumeNames.length === 1 && firstSprites && !hadDefaultExpressions) {
                            setEditingCard((prev) => (prev && prev.id === targetCardId
                              ? { ...prev, expressions: { ...(prev.expressions || {}), ...firstSprites } }
                              : prev));
                          } else if (imported.costumeNames[0]) {
                            setCardActiveCostume(targetCardId, imported.costumeNames[0]);
                            setEditingCard((prev) => (prev && prev.id === targetCardId ? { ...prev } : prev));
                          }
                          showNotice(`已导入 ${imported.importedCount} 张差分立绘（${imported.costumeNames.length} 套换装：${imported.costumeNames.join('、')}）`);
                        } catch (err) {
                          setVisualUploadError(err instanceof Error ? err.message : 'ZIP 立绘包导入失败');
                        } finally {
                          e.target.value = '';
                        }
                      }}
                    />
                  </label>
                  </div>
                </div>
                {(() => {
                  const costumeState = getCardCostumeState(editingCard.id);
                  const names = Object.keys(costumeState.costumes);
                  if (names.length === 0) return null;
                  return (
                    <div className="flex flex-wrap items-center gap-1.5 rounded-xl border border-violet-100 bg-violet-50/40 px-2.5 py-2 text-[9.5px]">
                      <span className="font-black text-violet-800">👗 当前换装:</span>
                      <button
                        type="button"
                        onClick={() => {
                          setCardActiveCostume(editingCard.id, 'default');
                          setEditingCard((prev) => (prev ? { ...prev } : prev));
                        }}
                        className={`rounded-full px-2 py-0.5 font-bold transition ${
                          !costumeState.activeCostume ? 'bg-violet-600 text-white' : 'border border-violet-200 bg-white text-slate-600 hover:bg-violet-100'
                        }`}
                      >
                        默认立绘
                      </button>
                      {names.map((cName) => {
                        const active = costumeState.activeCostume === cName;
                        const cnt = Object.keys(costumeState.costumes[cName]?.sprites || {}).length;
                        return (
                          <span key={cName} className="inline-flex items-center gap-0.5">
                            <button
                              type="button"
                              onClick={() => {
                                setCardActiveCostume(editingCard.id, cName);
                                setEditingCard((prev) => (prev ? { ...prev } : prev));
                              }}
                              className={`rounded-l-full px-2 py-0.5 font-bold transition ${
                                active ? 'bg-violet-600 text-white' : 'border border-violet-200 bg-white text-violet-800 hover:bg-violet-100'
                              }`}
                            >
                              {cName} ({cnt})
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                if (typeof window !== 'undefined' && !window.confirm(`确定删除换装「${cName}」（共 ${cnt} 张立绘）吗？此操作无法撤销。`)) {
                                  return;
                                }
                                deleteCardCostume(editingCard.id, cName);
                                setEditingCard((prev) => (prev ? { ...prev } : prev));
                              }}
                              title={`删除换装「${cName}」`}
                              className="rounded-r-full border border-l-0 border-violet-200 bg-white px-1.5 py-0.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                            >
                              ×
                            </button>
                          </span>
                        );
                      })}
                    </div>
                  );
                })()}

                <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                  {CANONICAL_TAVERN_EMOTIONS.map((info) => {
                    const key = info.key;
                    const spriteUrl = editingCard.expressions?.[key];
                    return (
                      <div
                        key={key}
                        className={`flex flex-col items-center rounded-xl border p-2 text-center transition-all ${
                          spriteUrl
                            ? 'border-pink-200 bg-pink-50/40 shadow-xs'
                            : 'border-slate-100 bg-slate-50/60'
                        }`}
                      >
                        <div className="flex items-center gap-1 mb-1">
                          <span className="text-sm">{info.icon}</span>
                          <span className="text-[9.5px] font-black text-slate-700">{info.label}</span>
                        </div>
                        <span className="text-[8px] font-mono text-slate-400 mb-1.5">({key})</span>

                        <div className="relative h-24 w-full overflow-hidden rounded-lg bg-white border border-pink-100 flex items-center justify-center mb-1.5">
                          {spriteUrl ? (
                            <img
                              src={spriteUrl}
                              alt={info.label}
                              className="h-full w-full object-contain"
                            />
                          ) : (
                            <div className="flex flex-col items-center justify-center p-1 text-slate-300">
                              <span className="text-2xl opacity-40">{info.icon}</span>
                              <span className="text-[7.5px] mt-0.5 text-slate-400">缺省回退</span>
                            </div>
                          )}
                        </div>

                        <div className="flex w-full gap-1">
                          <button
                            type="button"
                            onClick={() => triggerUploadSprite(key)}
                            className="flex-1 rounded-lg bg-gradient-to-r from-pink-500 to-rose-500 hover:from-pink-600 hover:to-rose-600 py-1 text-[8.5px] font-bold text-white transition shadow-xs active:scale-95"
                          >
                            {spriteUrl ? '替换' : '上传'}
                          </button>
                          {spriteUrl && (
                            <button
                              type="button"
                              onClick={() => removeSprite(key)}
                              className="rounded-lg bg-slate-100 hover:bg-rose-50 px-1.5 py-1 text-[8.5px] text-slate-400 hover:text-rose-500 transition"
                              title="清除该差分"
                            >
                              ✕
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Wave 27: 自定义表情差分标签 + 同表情多立绘随机轮换 */}
              <div className="rounded-3xl border border-violet-200/80 bg-violet-50/45 p-3.5 space-y-2.5">
                <input
                  ref={customExprFileInputRef}
                  type="file"
                  accept="image/*"
                  multiple
                  onChange={handleCustomExprFileUpload}
                  className="hidden"
                />
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h4 className="text-[11px] font-black text-violet-900">✨ 自定义表情差分 &amp; 多图轮换</h4>
                    <p className="text-[9px] text-slate-500">
                      支持任意标签（如 <code className="font-mono">shy</code> / <code className="font-mono">crying</code> / <code className="font-mono">combat</code>），或填入已有情绪名（如 <code className="font-mono">happy</code>）为同一表情添加最多 8 张轮换差分。
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-1.5">
                  <input
                    value={newCustomExprTag}
                    onChange={(e) => setNewCustomExprTag(e.target.value.slice(0, 32))}
                    placeholder="标签名（如 shy / blush / happy）"
                    className="min-w-0 flex-1 rounded-xl border border-violet-200 bg-white px-2.5 py-1.5 font-mono text-[11px] text-slate-800 outline-none focus:border-violet-400"
                  />
                  <button
                    type="button"
                    onClick={() => triggerUploadCustomExpr(newCustomExprTag)}
                    className="shrink-0 rounded-xl bg-violet-600 px-3 py-1.5 text-[10px] font-black text-white shadow-xs hover:bg-violet-700 active:scale-95"
                  >
                    + 上传多图差分
                  </button>
                </div>
                {Object.keys(customExpressions).length > 0 ? (
                  <div className="space-y-2">
                    {Object.entries(customExpressions).map(([tag, urls]) => (
                      <div key={tag} className="rounded-2xl border border-violet-100 bg-white p-2.5 space-y-1.5">
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-mono text-[10.5px] font-black text-violet-800">
                            [EMOTION:{tag}] <span className="text-[9px] font-bold text-slate-400">({urls.length}/8 张轮换)</span>
                          </span>
                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => triggerUploadCustomExpr(tag)}
                              className="rounded-lg border border-violet-200 bg-violet-50 px-2 py-0.5 text-[9px] font-bold text-violet-700 hover:bg-violet-100"
                            >
                              + 追加变体
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                if (!editingCard?.id) return;
                                setCustomExpressions(removeCardCustomExpressionSprite(editingCard.id, tag));
                              }}
                              className="rounded-lg border border-rose-100 bg-rose-50 px-2 py-0.5 text-[9px] font-bold text-rose-600 hover:bg-rose-100"
                            >
                              清空
                            </button>
                          </div>
                        </div>
                        <div className="flex flex-wrap gap-1.5">
                          {urls.map((url, idx) => (
                            <div key={`${tag}_${idx}`} className="relative h-14 w-12 overflow-hidden rounded-xl border border-violet-100 bg-slate-50">
                              <img src={url} alt={`${tag}-${idx + 1}`} className="h-full w-full object-contain" />
                              <button
                                type="button"
                                aria-label={`删除 ${tag} 第 ${idx + 1} 张`}
                                onClick={() => {
                                  if (!editingCard?.id) return;
                                  setCustomExpressions(removeCardCustomExpressionSprite(editingCard.id, tag, idx));
                                }}
                                className="absolute right-0.5 top-0.5 flex h-4 w-4 items-center justify-center rounded-full bg-slate-900/70 text-[9px] text-white hover:bg-rose-600"
                              >
                                ×
                              </button>
                            </div>
                          ))}
                        </div>
                      </div>
                    ))}
                  </div>
                ) : (
                  <p className="text-[9.5px] text-slate-400">尚未添加自定义表情或同表情多图变体。</p>
                )}
              </div>
            </div>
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
