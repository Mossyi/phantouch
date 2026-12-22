import React, { Suspense, lazy, useEffect, useMemo, useState, useRef } from 'react';
import { createPortal } from 'react-dom';
import { TavernAvatar } from './TavernAvatar';
const TavernLifetimeStatsModal = lazy(() => import('./TavernLifetimeStatsModal').then((m) => ({ default: m.TavernLifetimeStatsModal })));
import { Capacitor } from '@capacitor/core';
import { Directory, Filesystem } from '@capacitor/filesystem';
import { Share } from '@capacitor/share';
import { TAVERN_CARDS_CHANGED_EVENT, TavernStore, renameOrMergeTavernCardTag } from '../../core/tavern/tavernData';
import { TAVERN_LARGE_STORAGE_HYDRATED_EVENT } from '../../core/tavern/tavernLargeStorage';
import { TavernCardParser, cloneTavernCharacterCard, parsePixelTavernPluginJson, type PixelTavernPluginBundle } from '../../core/tavern/tavernCardParser';
import { TavernCharacterCard, TavernEmotionKey } from '../../core/tavern/tavernTypes';
import {
  batchApplyTagToCards,
  groupCardsIntoTagFolders,
  loadTavernTagStyles,
  saveTavernTagStyle,
  setTavernTagFolderType,
  TAVERN_TAG_COLOR_CLASSES,
  type TavernTagColorKey,
  type TavernTagFolderType,
  type TavernTagStyleMap,
} from '../../core/tavern/tavernTagManager';
import {
  deleteCardCostume,
  getCardCostumeState,
  importSpritePackFromZip,
  setCardActiveCostume,
  upsertCardCostume,
} from '../../core/tavern/tavernCostumes';
import {
  buildTavernCardsZipBundle,
  findDuplicateTavernCard,
  mergeDuplicateTavernCard,
  type TavernDuplicateCardMergeMode,
} from '../../core/tavern/tavernCardMerge';
const TavernCardCleanupDrawer = lazy(() =>
  import('./TavernCardCleanupDrawer').then((m) => ({ default: m.TavernCardCleanupDrawer })),
);
const TavernCardImportPanels = lazy(() =>
  import('./TavernCardImportPanels').then((m) => ({ default: m.TavernCardImportPanels })),
);
const TavernCardTagManagerPanel = lazy(() =>
  import('./TavernCardTagManagerPanel').then((m) => ({ default: m.TavernCardTagManagerPanel })),
);
import {
  applyCardRevisionToCard,
  recordCardRevision,
  type TavernCardRevisionEntry,
} from '../../core/tavern/tavernCardRevisions';
import {
  clearTavernCardTrash,
  loadTavernCardTrash,
  moveCardToTavernTrashAsync,
  restoreCardFromTavernTrash,
  removeCardFromTavernTrash,
  type TavernTrashedCardEntry,
} from '../../core/tavern/tavernCardTrash';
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
const TavernCardRevisionsModal = lazy(() =>
  import('./TavernCardRevisionsModal').then((m) => ({ default: m.TavernCardRevisionsModal })),
);
const TavernV3AssetsModal = lazy(() =>
  import('./TavernV3AssetsModal').then((m) => ({ default: m.TavernV3AssetsModal })),
);
import { generateTavernAiImage, resolveTavernImageApiKey } from '../../core/tavern/tavernImageGenerator';
import { getCardImagePrompt } from '../../core/tavern/tavernImageModes';
import {
  buildExpressionSpritePrompt,
  getMissingExpressionEmotions,
  TAVERN_EXPRESSION_PACK_SPECS,
} from '../../core/tavern/tavernExpressionPackGen';
import { estimateTavernTokens } from '../../core/tavern/tavernContext';
import {
  TAVERN_WORLDBOOKS_CHANGED_EVENT,
  TavernWorldbook,
  createTavernWorldbook,
  importAndBindWorldbooksToCard,
  importTavernWorldbooks,
  loadTavernWorldbooks,
  saveTavernWorldbooks,
  syncCardEmbeddedWorldbook,
  unbindOrRemoveWorldbooksForCard,
} from '../../core/tavern/tavernWorldbooks';
import {
  importStRegexScripts,
  loadGlobalStRegexScripts,
  saveGlobalStRegexScripts,
  type SillyTavernRegexScript,
} from '../../core/tavern/tavernRegexScripts';
import {
  importTavernJailbreakJson,
  loadTavernJailbreakConfig,
  saveTavernJailbreakConfig,
} from '../../core/tavern/tavernJailbreak';
import {
  MAX_QUICK_REPLY_SETS,
  loadTavernQuickReplySets,
  saveTavernQuickReplySets,
} from '../../core/tavern/tavernQuickReplies';
import {
  addCardCustomExpressionSprite,
  CANONICAL_TAVERN_EMOTIONS,
  loadCardCustomExpressions,
  removeCardCustomExpressionSprite,
  type TavernCardCustomExpressionsMap,
} from '../../core/tavern/tavernEmotions';
import { createStoredWallpaper, createStoredSprite } from '../../core/tavern/tavernImageStorage';
import {
  buildAlternateGreetingPrompt,
  buildTavernCardWriterRequest,
  forkTavernCardVariant,
  parseAIGeneratedTavernCard,
  parseAlternateGreetingReply,
  TAVERN_CARD_WRITER_SYSTEM_PROMPT,
} from '../../core/tavern/tavernCardWriter';
import { auditTavernCharacterCard } from '../../core/tavern/tavernCardLinter';
import { DZMMApiClient } from '../../core/tavern/dzmmApiClient';
import { LLMClient } from '../../core/ai/llmClient';
import { buildTavernAuxiliaryLlmGenerationOptions, loadTavernConnectionProfiles } from '../../core/tavern/tavernConnectionProfiles';
import { getTavernCardOverride, saveTavernCardOverride, type TavernCardOverride } from '../../core/tavern/tavernCardOverrides';
import { TTSManager } from '../../core/voice/ttsManager';
import { getTavernTtsVoiceOptions, resolveTavernVoiceConfig } from '../../core/tavern/tavernVoice';
import { BountyQuestEngine } from '../../core/tavern/bountyQuestEngine';
import { buildPersonaPresetFromCard } from '../../core/tavern/tavernPlayerPresets';
import { deleteRpgDataForCard } from '../../core/tavern/tavernRpgSlots';
import { exportTextFile } from '../../core/ui/exportFile';
import { useAppStore } from '../../store/useAppStore';
import { useOverlayBack } from './useOverlayBack';
const TavernCreatorNotesModal = lazy(() =>
  import('./TavernChatAuxModals').then((m) => ({ default: m.TavernCreatorNotesModal })),
);
const TavernGlobalSearchModal = lazy(() =>
  import('./TavernChatAuxModals').then((m) => ({ default: m.TavernGlobalSearchModal })),
);
import { Download, Upload, Zap, Trash2, WandSparkles, Sparkles, Save, X, RefreshCw, Pencil, Plus, Image as ImageIcon, BookOpen, Volume2, Eye, Check, Search, Star, FileImage, Code2, ClipboardPaste, Copy, UserRoundPlus, StickyNote, Tags, Link2, History } from 'lucide-react';
import { fetchCharacterCardFromUrl } from '../../core/tavern/tavernCardUrlImport';
import {
  buildRecentTavernChatsAsync,
  formatRelativeChatTime,
  prunePinnedTavernChats,
  togglePinnedTavernChatCard,
  type TavernRecentChatItem,
} from '../../core/tavern/tavernRecentChats';

const MAX_AVATAR_UPLOAD_BYTES = 5 * 1024 * 1024;
const MAX_AVATAR_DATA_URL_LENGTH = 280_000;

const readFileAsDataUrl = (file: File): Promise<string> => new Promise((resolve, reject) => {
  const reader = new FileReader();
  reader.onerror = () => reject(new Error('图片读取失败'));
  reader.onload = () => resolve(String(reader.result));
  reader.readAsDataURL(file);
});

const loadDataUrlImage = (dataUrl: string): Promise<HTMLImageElement> => new Promise((resolve, reject) => {
  const image = new Image();
  image.onerror = () => reject(new Error('图片无法解码'));
  image.onload = () => resolve(image);
  image.src = dataUrl;
});

const createStoredAvatar = async (file: File): Promise<string> => {
  if (!file.type.startsWith('image/')) throw new Error('请选择 PNG、JPEG、WebP 或 GIF 图片');
  if (file.size > MAX_AVATAR_UPLOAD_BYTES) throw new Error('头像图片不能超过 5 MB');

  const source = await readFileAsDataUrl(file);
  if (file.type === 'image/gif') {
    if (source.length > MAX_AVATAR_DATA_URL_LENGTH) throw new Error('GIF 头像压缩后仍过大，请换用小于 200 KB 的 GIF 或静态图片');
    return source;
  }

  const image = await loadDataUrlImage(source);
  const largestSide = Math.max(image.naturalWidth, image.naturalHeight);
  const scale = largestSide > 512 ? 512 / largestSide : 1;
  const width = Math.max(1, Math.round(image.naturalWidth * scale));
  const height = Math.max(1, Math.round(image.naturalHeight * scale));
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext('2d');
  if (!context) throw new Error('当前设备无法处理头像图片');
  context.drawImage(image, 0, 0, width, height);

  for (const quality of [0.86, 0.76, 0.66, 0.55, 0.45]) {
    const compressed = canvas.toDataURL('image/webp', quality);
    if (compressed.length <= MAX_AVATAR_DATA_URL_LENGTH) return compressed;
  }

  // 极端复杂高细节图片二次自适应降采样至 384px 保证压缩成功
  const fallbackScale = Math.min(384 / largestSide, 1);
  canvas.width = Math.max(1, Math.round(image.naturalWidth * fallbackScale));
  canvas.height = Math.max(1, Math.round(image.naturalHeight * fallbackScale));
  const fallbackCtx = canvas.getContext('2d');
  if (fallbackCtx) {
    fallbackCtx.drawImage(image, 0, 0, canvas.width, canvas.height);
    for (const quality of [0.75, 0.6, 0.45]) {
      const compressed = canvas.toDataURL('image/webp', quality);
      if (compressed.length <= MAX_AVATAR_DATA_URL_LENGTH) return compressed;
    }
  }

  throw new Error('图片压缩后仍过大，请换用更简单或更小的图片');
};

interface Props {
  onSelectCard: (card: TavernCharacterCard) => void;
  onSelectCardAndChat: (card: TavernCharacterCard) => void;
  openAiWriterRequest?: number;
  conversationWriterRequest?: { id: number; brief: string } | null;
  onConsumeWriterRequest?: () => void;
}

export const TavernCardsTab: React.FC<Props> = ({
  onSelectCard,
  onSelectCardAndChat,
  openAiWriterRequest = 0,
  conversationWriterRequest = null,
  onConsumeWriterRequest,
}) => {
  const store = TavernStore.getInstance();
  const llmConfig = useAppStore((state) => state.llmConfig);
  const safetyConfig = useAppStore((state) => state.safetyConfig);
  const ttsVoiceProfiles = useAppStore((state) => state.ttsVoiceProfiles);
  const [cards, setCards] = useState<TavernCharacterCard[]>(store.getCards());
  const [worldbooks, setWorldbooks] = useState<TavernWorldbook[]>(() => loadTavernWorldbooks());
  const [activeCardId, setActiveCardId] = useState(store.getActiveCard().id);
  const [isImporting, setIsImporting] = useState(false);
  const [showAiWriter, setShowAiWriter] = useState(false);
  const [aiBrief, setAiBrief] = useState('');
  const [isGenerating, setIsGenerating] = useState(false);
  const [writerError, setWriterError] = useState<string | null>(null);
  const [generatedCard, setGeneratedCard] = useState<TavernCharacterCard | null>(null);
  const [editingCard, setEditingCard] = useState<TavernCharacterCard | null>(null);
  const fingerprintMediaStr = (s?: string): string => (!s ? '' : s.length <= 96 ? s : `${s.length}:${s.slice(0, 24)}:${s.slice(-16)}`);
  const serializeCardForDirtyCheck = (card: TavernCharacterCard): string => {
    const {
      avatar,
      sceneWallpaper,
      galleryImages,
      expressions,
      v3Assets,
      ...lightweight
    } = card;
    const exprSig = expressions
      ? Object.entries(expressions).map(([k, v]) => `${k}=${fingerprintMediaStr(v)}`).sort().join('|')
      : '';
    const v3Sig = v3Assets
      ? Object.entries(v3Assets).map(([k, v]) => `${k}=${fingerprintMediaStr(v)}`).sort().join('|')
      : '';
    const galSig = Array.isArray(galleryImages) ? galleryImages.map((g) => fingerprintMediaStr(g)).join('|') : '';
    return JSON.stringify({
      ...lightweight,
      __a: fingerprintMediaStr(avatar),
      __w: fingerprintMediaStr(sceneWallpaper),
      __g: galSig,
      __e: exprSig,
      __v: v3Sig,
    });
  };
  const studioInitialSnapshotRef = useRef<string>('');
  const [cardViewDensity, setCardViewDensity] = useState<'detailed' | 'gallery' | 'compact'>('detailed');
  const [visibleCardLimit, setVisibleCardLimit] = useState(36);
  const [openCardMoreMenuId, setOpenCardMoreMenuId] = useState<string | null>(null);
  const [studioGalleryDraft, setStudioGalleryDraft] = useState('');
  const [studioSuggestedRepliesDraft, setStudioSuggestedRepliesDraft] = useState('');
  const [studioKeywordDrafts, setStudioKeywordDrafts] = useState<Record<string, string>>({});
  const [studioLorebookDirty, setStudioLorebookDirty] = useState(false);
  const [studioWbSearch, setStudioWbSearch] = useState('');
  const [expandedStudioWbIds, setExpandedStudioWbIds] = useState<Record<string, boolean>>({});
  const [studioStep, setStudioStep] = useState<'basic' | 'greeting' | 'lorebook' | 'regex' | 'voice' | 'visuals' | 'preview'>('basic');
  const [visualUploadError, setVisualUploadError] = useState<string | null>(null);
  const [uploadingEmotion, setUploadingEmotion] = useState<TavernEmotionKey | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const avatarFileInputRef = useRef<HTMLInputElement | null>(null);
  const wallpaperFileInputRef = useRef<HTMLInputElement | null>(null);
  const spriteFileInputRef = useRef<HTMLInputElement | null>(null);
  const writerRequestRef = useRef<AbortController | null>(null);
  const altGreetingRequestRef = useRef<AbortController | null>(null);
  const handledConversationWriterRequestRef = useRef(0);
  const [avatarUploadError, setAvatarUploadError] = useState<string | null>(null);
  const [actionNotice, setActionNotice] = useState<string | null>(null);
  const [generatingFieldKey, setGeneratingFieldKey] = useState<string | null>(null);
  const [cardQuery, setCardQuery] = useState('');
  const [includedTags, setIncludedTags] = useState<string[]>([]);
  const [excludedTags, setExcludedTags] = useState<string[]>([]);
  const [tagMatchMode, setTagMatchMode] = useState<'and' | 'or'>('and');
  const [filterUntaggedOnly, setFilterUntaggedOnly] = useState(false);
  const [sortMode, setSortMode] = useState<'pinned_recent' | 'rating_desc' | 'created_desc' | 'tokens_desc' | 'name' | 'default'>('pinned_recent');
  const [bulkMode, setBulkMode] = useState(false);
  const [showGlobalSearchModal, setShowGlobalSearchModal] = useState(false);
  const [showLifetimeStatsModal, setShowLifetimeStatsModal] = useState(false);
  useOverlayBack(() => setShowLifetimeStatsModal(false), showLifetimeStatsModal);
  const [altGreetingHint, setAltGreetingHint] = useState('');
  const [generatingAltGreeting, setGeneratingAltGreeting] = useState(false);
  const [altDescNameDraft, setAltDescNameDraft] = useState('');
  const [altDescVersion, setAltDescVersion] = useState(0);
  const [revealedSpoilerIds, setRevealedSpoilerIds] = useState<Set<string>>(() => new Set());
  const spoilerFreeMode = store.getGenerationConfig().spoilerFreeMode === true;
  const [pendingDuplicateImport, setPendingDuplicateImport] = useState<{
    existing: TavernCharacterCard;
    incoming: TavernCharacterCard;
    companionWorldbooks: readonly TavernWorldbook[];
    silentNotice?: boolean;
  } | null>(null);
  const [bulkSelectedIds, setBulkSelectedIds] = useState<Set<string>>(() => new Set());
  const bulkWriteRef = useRef(false);
  const [bulkWriting, setBulkWriting] = useState(false);
  const [bulkTagDraft, setBulkTagDraft] = useState('');
  const [bulkWorldbookId, setBulkWorldbookId] = useState('');

  const withBulkCardWrite = async (operation: () => Promise<void>) => {
    if (bulkWriteRef.current) return;
    bulkWriteRef.current = true;
    setBulkWriting(true);
    try {
      await operation();
    } finally {
      bulkWriteRef.current = false;
      setBulkWriting(false);
    }
  };
  const runBulkCardPatch = (
    patch: { pinned?: boolean; hardwareEnchanted?: boolean; linkedWorldbookId?: string },
    label: string,
  ) => withBulkCardWrite(async () => {
    const ids = [...bulkSelectedIds];
    if (!ids.length) return;
    let saved = 0;
    for (const id of ids) if (await store.patchCardInPlaceAsync(id, patch)) saved += 1;
    setCards(store.getCards());
    showNotice(label + '：成功 ' + saved + ' / ' + ids.length + ' 张' + (saved < ids.length ? '（有未保存项）' : ''));
  });
  const [recentChatItems, setRecentChatItems] = useState<TavernRecentChatItem[]>([]);
  const [pinVersion, setPinVersion] = useState(0);
  const [recentChatsExpanded, setRecentChatsExpanded] = useState(false);
  const [showTagManager, setShowTagManager] = useState(false);
  const [showCardTrash, setShowCardTrash] = useState(false);
  const restoringTrashRef = useRef(false);
  const [trashedCards, setTrashedCards] = useState<TavernTrashedCardEntry[]>(() => loadTavernCardTrash());
  const [editingTagSource, setEditingTagSource] = useState<string | null>(null);
  const [editingTagTarget, setEditingTagTarget] = useState('');
  const [viewingNotesCard, setViewingNotesCard] = useState<TavernCharacterCard | null>(null);
  const [showJsonPaste, setShowJsonPaste] = useState(false);
  const [pastedJsonText, setPastedJsonText] = useState('');
  const [jsonPasteError, setJsonPasteError] = useState<string | null>(null);
  const [showUrlImport, setShowUrlImport] = useState(false);
  const [cardUrlInput, setCardUrlInput] = useState('');
  const [cardUrlError, setCardUrlError] = useState<string | null>(null);
  const urlImportControllerRef = useRef<AbortController | null>(null);
  const noticeTimerRef = useRef<number | null>(null);
  const [showV3AssetsModal, setShowV3AssetsModal] = useState(false);
  const [exprPackProgress, setExprPackProgress] = useState<{
    running: boolean;
    current: number;
    total: number;
    label: string;
  } | null>(null);
  const exprPackAbortRef = useRef<AbortController | null>(null);

  useEffect(() => () => {
    urlImportControllerRef.current?.abort();
    exprPackAbortRef.current?.abort();
  }, []);

  const handleBatchGenerateMissingExpressions = async () => {
    if (!editingCard || exprPackProgress?.running) return;
    const missing = getMissingExpressionEmotions(editingCard);
    if (missing.length === 0) {
      showNotice('8 个标准表情差分槽已全部填满，无需补全');
      return;
    }
    const imageConfig = store.getTavernImageModelConfig();
    const useCustomImageApi = imageConfig.provider === 'custom';
    const useVolcenginePlanImageApi = imageConfig.provider === 'volcengine_plan';
    const useLocalSdImageApi = imageConfig.provider === 'local_sd';
    const useDedicatedImageApi = useCustomImageApi || imageConfig.provider === 'siliconflow' || useLocalSdImageApi;
    const cardPrompt = getCardImagePrompt(editingCard.id);
    const controller = new AbortController();
    exprPackAbortRef.current = controller;
    setVisualUploadError('');
    let generatedCount = 0;

    try {
      for (let idx = 0; idx < missing.length; idx += 1) {
        if (controller.signal.aborted) break;
        const emotion = missing[idx];
        const spec = TAVERN_EXPRESSION_PACK_SPECS.find((s) => s.emotion === emotion);
        setExprPackProgress({
          running: true,
          current: idx + 1,
          total: missing.length,
          label: `${spec?.emoji || '🎨'} ${spec?.label || emotion}`,
        });
        const prompt = buildExpressionSpritePrompt(editingCard, emotion, cardPrompt.positive);
        const mergedNegative = [imageConfig.negativePrompt, cardPrompt.negative]
          .filter((s) => Boolean(s && s.trim()))
          .join(', ') || undefined;
        const rawUrl = await generateTavernAiImage({
          baseUrl: useDedicatedImageApi || useVolcenginePlanImageApi ? imageConfig.baseUrl : llmConfig.baseUrl,
          apiKey: resolveTavernImageApiKey(imageConfig.provider, imageConfig.apiKey, llmConfig.baseUrl, llmConfig.apiKey),
          model: imageConfig.model,
          imageSize: imageConfig.imageSize,
          numInferenceSteps: imageConfig.numInferenceSteps,
          seed: imageConfig.seed,
          negativePrompt: mergedNegative,
          localSdBackend: imageConfig.localSdBackend,
          sdSampler: imageConfig.sdSampler,
          sdScheduler: imageConfig.sdScheduler,
          sdCfgScale: imageConfig.sdCfgScale,
          sdWidth: imageConfig.sdWidth,
          sdHeight: imageConfig.sdHeight,
          ...(useVolcenginePlanImageApi
            ? { provider: 'volcengine_plan' as const }
            : useLocalSdImageApi ? { provider: 'local_sd' as const } : {}),
          sourceImage: editingCard.avatar.startsWith('data:image/') || editingCard.avatar.startsWith('https://')
            ? editingCard.avatar
            : undefined,
          prompt,
          signal: controller.signal,
        });
        if (controller.signal.aborted) break;
        setEditingCard((prev) => prev
          ? {
              ...prev,
              expressions: {
                ...(prev.expressions || {}),
                [emotion]: rawUrl,
              },
            }
          : prev);
        generatedCount += 1;
      }
      if (controller.signal.aborted) {
        showNotice(`已停止批量生成，本次共补全 ${generatedCount} 张表情差分（记得点击保存角色卡）`);
      } else {
        showNotice(`🎉 已批量补全 ${generatedCount}/${missing.length} 张表情差分立绘（记得点击保存角色卡）`);
      }
    } catch (err) {
      if (!controller.signal.aborted) {
        const msg = err instanceof Error ? err.message : '批量表情生图失败';
        setVisualUploadError(`生成中断（已完成 ${generatedCount}/${missing.length}）：${msg}`);
      }
    } finally {
      if (exprPackAbortRef.current === controller) exprPackAbortRef.current = null;
      setExprPackProgress(null);
    }
  };

  useEffect(() => {
    let cancelled = false;
    void buildRecentTavernChatsAsync(cards, (cid) => store.getSessionAsync(cid), {
      pinnedIds: store.hasHydratedCards() ? prunePinnedTavernChats(cards.map((card) => card.id)) : undefined,
      maxItems: 12,
    }).then((items) => {
      if (!cancelled) setRecentChatItems(items);
    });
    return () => {
      cancelled = true;
    };
  }, [cards, pinVersion, store]);

  const allCardTagEntries = useMemo(() => {
    const counts = new Map<string, number>();
    for (const card of cards) {
      const list = [...new Set([...(card.tags || []), ...card.tag.split('/').map((t) => t.trim())])].filter(Boolean);
      for (const tag of list) {
        counts.set(tag, (counts.get(tag) || 0) + 1);
      }
    }
    return [...counts.entries()].sort((a, b) => b[1] - a[1]);
  }, [cards]);

  const allCardTags = useMemo(
    () => allCardTagEntries.slice(0, 18).map(([tag]) => tag),
    [allCardTagEntries],
  );

  const handleApplyGlobalTagChange = async (fromTag: string, toTag: string) => {
    const res = renameOrMergeTavernCardTag(cards, fromTag, toTag);
    if (res.affectedCount === 0) return;
    for (const updated of res.updatedCards) {
      await store.updateCardInPlaceAsync(updated);
    }
    setCards(store.getCards());
    const nextIncluded = [...new Set(includedTags.map((t) => (t === fromTag ? toTag : t)).filter(Boolean))];
    const nextIncludedSet = new Set(nextIncluded);
    const nextExcluded = [...new Set(excludedTags.map((t) => (t === fromTag ? toTag : t)).filter((t) => Boolean(t) && !nextIncludedSet.has(t)))];
    setIncludedTags(nextIncluded);
    setExcludedTags(nextExcluded);
    setEditingTagSource(null);
    setEditingTagTarget('');
    showNotice(toTag
      ? `已将「${fromTag}」重命名/合并为「${toTag}」（影响 ${res.affectedCount} 张卡）`
      : `已从 ${res.affectedCount} 张角色卡中移除标签「${fromTag}」`);
  };

  const cycleTagFilter = (tag: string) => {
    if (includedTags.includes(tag)) {
      setIncludedTags((prev) => prev.filter((t) => t !== tag));
      setExcludedTags((prev) => (prev.includes(tag) ? prev : [...prev, tag]));
    } else if (excludedTags.includes(tag)) {
      setExcludedTags((prev) => prev.filter((t) => t !== tag));
    } else {
      setIncludedTags((prev) => [...prev, tag]);
    }
  };

  const estimateCardTokenSize = (card: TavernCharacterCard): number => (
    estimateTavernTokens([card.description, card.personality, card.scenario, card.mesExamples, card.firstMessage].filter(Boolean).join('\n'))
  );

  const filteredCards = useMemo(() => {
    const q = cardQuery.trim().toLowerCase();
    const matched = cards.filter((card) => {
      const cardTags = new Set([...(card.tags || []), ...card.tag.split('/').map((t) => t.trim())].filter(Boolean));
      if (filterUntaggedOnly) {
        if (cardTags.size > 0) return false;
      } else {
        if (includedTags.length > 0) {
          const ok = tagMatchMode === 'or'
            ? includedTags.some((t) => cardTags.has(t))
            : includedTags.every((t) => cardTags.has(t));
          if (!ok) return false;
        }
        if (excludedTags.length > 0 && excludedTags.some((t) => cardTags.has(t))) return false;
      }
      if (!q) return true;
      return (
        card.name.toLowerCase().includes(q)
        || card.tag.toLowerCase().includes(q)
        || card.description.toLowerCase().includes(q)
        || (card.creator || '').toLowerCase().includes(q)
        || (card.tags || []).some((t) => t.toLowerCase().includes(q))
      );
    });
    if (sortMode === 'default') return matched;
    return [...matched].sort((a, b) => {
      const pinDiff = (b.pinned ? 1 : 0) - (a.pinned ? 1 : 0);
      if (pinDiff !== 0) return pinDiff;
      if (sortMode === 'rating_desc') {
        const rateDiff = (b.rating || 0) - (a.rating || 0);
        if (rateDiff !== 0) return rateDiff;
      }
      if (sortMode === 'created_desc') {
        const createdDiff = (b.createdAt || 0) - (a.createdAt || 0);
        if (createdDiff !== 0) return createdDiff;
      }
      if (sortMode === 'name') return a.name.localeCompare(b.name, 'zh-CN');
      if (sortMode === 'tokens_desc') return estimateCardTokenSize(b) - estimateCardTokenSize(a);
      return (b.lastChattedAt || 0) - (a.lastChattedAt || 0);
    });
  }, [cards, cardQuery, includedTags, excludedTags, tagMatchMode, filterUntaggedOnly, sortMode]);

  const handleBulkToggleCard = (cardId: string) => {
    setBulkSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(cardId)) next.delete(cardId);
      else next.add(cardId);
      return next;
    });
  };

  const [tagStyles, setTagStyles] = useState<TavernTagStyleMap>(() => loadTavernTagStyles());
  const [showCardCleanupDrawer, setShowCardCleanupDrawer] = useState(false);
  const [folderExpandOverrides, setFolderExpandOverrides] = useState<Record<string, boolean>>({});
  const [revisionsCard, setRevisionsCard] = useState<TavernCharacterCard | null>(null);
  const boundBooksByCardId = useMemo(() => {
    const map = new Map<string, TavernWorldbook[]>();
    const addBook = (cid: string, book: TavernWorldbook) => {
      const list = map.get(cid);
      if (list) {
        if (!list.some((b) => b.id === book.id)) list.push(book);
      } else {
        map.set(cid, [book]);
      }
    };
    for (const book of worldbooks) {
      for (const cid of book.boundCardIds || []) {
        addBook(cid, book);
      }
    }
    const bookById = new Map(worldbooks.map((b) => [b.id, b]));
    for (const card of cards) {
      if (card.linkedWorldbookId) {
        const linked = bookById.get(card.linkedWorldbookId);
        if (linked) addBook(card.id, linked);
      }
    }
    return map;
  }, [worldbooks, cards]);
  const memoizedCardFolders = useMemo(
    () => groupCardsIntoTagFolders(filteredCards, tagStyles),
    [filteredCards, tagStyles],
  );
  useEffect(() => {
    setVisibleCardLimit(36);
  }, [cardQuery, includedTags, excludedTags, tagMatchMode, filterUntaggedOnly, sortMode]);

  const handleBulkRemoveTag = () => withBulkCardWrite(async () => {
    const tag = bulkTagDraft.trim().slice(0, 24);
    if (!tag || bulkSelectedIds.size === 0) return;
    const toUpdate = batchApplyTagToCards(cards, bulkSelectedIds, tag, 'remove');
    if (toUpdate.length === 0) {
      showNotice(`已勾选的角色卡中均未包含标签「${tag}」`);
      return;
    }
    let updated = 0;
    for (const nextCard of toUpdate) {
      if (await store.patchCardInPlaceAsync(nextCard.id, (current) => {
        const [next] = batchApplyTagToCards([current], new Set([current.id]), tag, 'remove');
        return next ? { tags: next.tags, tag: next.tag } : {};
      })) updated += 1;
    }
    setCards(store.getCards());
    setBulkTagDraft('');
    showNotice(`已从 ${updated} 张角色卡批量移除标签「${tag}」`);
  });

  const handleBulkAddTag = () => withBulkCardWrite(async () => {
    const tag = bulkTagDraft.trim().slice(0, 24);
    if (!tag || bulkSelectedIds.size === 0) return;
    let updated = 0;
    let failed = 0;
    for (const card of cards) {
      if (!bulkSelectedIds.has(card.id)) continue;
      const saved = await store.patchCardInPlaceAsync(card.id, (current) => {
        const existingTags = current.tags?.length ? current.tags : current.tag.split('/').map((tag) => tag.trim()).filter(Boolean);
        const tags = [...new Set([...existingTags, tag])].slice(0, 20);
        return { tags, tag: tags.join('/').slice(0, 120) };
      });
      if (saved) updated += 1;
      else failed += 1;
    }
    setCards(store.getCards());
    setBulkTagDraft('');
    showNotice(
      failed > 0
        ? `已为 ${updated} 张角色卡添加标签「${tag}」，${failed} 张保存失败`
        : `已为 ${updated} 张角色卡批量添加标签「${tag}」`,
    );
  });

  const handleBulkExportCards = async () => {
    const chosen = cards.filter((c) => bulkSelectedIds.has(c.id));
    if (chosen.length === 0) return;
    const allBooks = loadTavernWorldbooks();
    const bundle = {
      format: 'yiciyuan_tavern_cards_bundle_v1',
      exportedAt: new Date().toISOString(),
      cards: chosen.map((c) => JSON.parse(TavernCardParser.exportJsonCard(c, allBooks))),
    };
    try {
      await exportTextFile(
        `yiciyuan-cards-batch-${chosen.length}.json`,
        JSON.stringify(bundle, null, 2),
        { dialogTitle: `批量导出 ${chosen.length} 张角色卡合集` },
      );
      showNotice(`已批量导出 ${chosen.length} 张角色卡合集 JSON`);
    } catch (error) {
      const isCanceled = error instanceof Error && /cancel/i.test(error.message);
      if (!isCanceled) {
        showNotice(error instanceof Error ? `批量导出失败：${error.message}` : '批量导出失败');
      }
    }
  };

  const handleBulkExportZip = async () => {
    const chosen = cards.filter((c) => bulkSelectedIds.has(c.id));
    if (chosen.length === 0) return;
    try {
      const zipBytes = buildTavernCardsZipBundle(chosen, loadTavernWorldbooks());
      await shareOrDownloadBytes(
        zipBytes,
        `yiciyuan-cards-bundle-${chosen.length}.zip`,
        'application/zip',
        `打包导出 ${chosen.length} 张角色卡 (.zip)`,
      );
      showNotice(`已将 ${chosen.length} 张选中角色卡（含绑定世界书）打包为 .zip 压缩包`);
    } catch (error) {
      const isCanceled = error instanceof Error && /cancel/i.test(error.message);
      if (!isCanceled) {
        showNotice(error instanceof Error ? `打包 .zip 失败：${error.message}` : '打包 .zip 失败');
      }
    }
  };

  const handleBulkDeleteCards = () => {
    if (bulkWriteRef.current) return;
    const targets = cards.filter((c) => bulkSelectedIds.has(c.id));
    if (targets.length === 0) {
      showNotice('未选中可删除的角色卡');
      return;
    }
    if (!window.confirm(`确定批量删除已选中的 ${targets.length} 张角色卡吗？（回收站只备份卡片设定，不会恢复聊天、存档或长期记忆；请先备份所需记录。系统至少保留 1 张可用卡。）`)) return;
    void withBulkCardWrite(async () => {
      let deletedCount = 0;
      let stopped: 'full' | 'write' | 'delete' | undefined;
      for (const card of targets) {
        if (store.getCards().length <= 1) { stopped = 'delete'; break; }
        const result = await moveCardToTavernTrashAsync(card, () => store.deleteCardAsync(card.id));
        setTrashedCards(result.entries);
        if (!result.ok) { stopped = result.reason; break; }
        deleteRpgDataForCard(card.id);
        deletedCount += 1;
      }
      const remaining = store.getCards();
      const nextActive = store.getActiveCard();
      setCards(remaining);
      setActiveCardId(nextActive.id);
      onSelectCard(nextActive);
      setBulkSelectedIds(new Set());
      const reason = stopped === 'full' ? '回收站已满' : stopped === 'write' ? '卡片备份未能落盘' : stopped ? '卡库未能确认删除，或已只剩一张角色卡' : '';
      showNotice('已移入回收站 ' + deletedCount + ' 张' + (reason ? '；' + reason + '，其余未删除' : ''));
    });
  };
  const singleFieldRequestRef = useRef<AbortController | null>(null);

  const showNotice = (msg: string) => {
    if (noticeTimerRef.current) clearTimeout(noticeTimerRef.current);
    setActionNotice(msg);
    noticeTimerRef.current = window.setTimeout(() => setActionNotice(null), 4200);
  };

  useEffect(() => {
    const syncCards = () => {
      setCards(store.getCards());
      setActiveCardId(store.getActiveCard().id);
    };
    const syncWorldbooks = () => {
      setWorldbooks(loadTavernWorldbooks());
    };
    const onHydrated = () => {
      syncCards();
      syncWorldbooks();
    };
    void store.hydrateLargeData().then((updated) => {
      if (updated) {
        syncCards();
      }
      syncWorldbooks();
    });
    window.addEventListener(TAVERN_CARDS_CHANGED_EVENT, syncCards);
    window.addEventListener(TAVERN_WORLDBOOKS_CHANGED_EVENT, syncWorldbooks);
    window.addEventListener(TAVERN_LARGE_STORAGE_HYDRATED_EVENT, onHydrated);
    return () => {
      window.removeEventListener(TAVERN_CARDS_CHANGED_EVENT, syncCards);
      window.removeEventListener(TAVERN_WORLDBOOKS_CHANGED_EVENT, syncWorldbooks);
      window.removeEventListener(TAVERN_LARGE_STORAGE_HYDRATED_EVENT, onHydrated);
      if (noticeTimerRef.current) clearTimeout(noticeTimerRef.current);
    };
  }, [store]);
  const currentTtsLabel = safetyConfig.ttsEngine === 'siliconflow'
    ? '硅基流动 TTS'
    : safetyConfig.ttsEngine === 'volcengine_tts'
      ? '火山豆包 TTS 2.0'
      : safetyConfig.ttsEngine === 'edge_neural'
        ? 'Edge / Android 本地语音'
        : '浏览器本地语音';
  const currentTtsVoiceOptions = getTavernTtsVoiceOptions(safetyConfig.ttsEngine);
  const currentTtsVoiceProfiles = safetyConfig.ttsEngine === 'siliconflow' || safetyConfig.ttsEngine === 'volcengine_tts'
    ? ttsVoiceProfiles.filter((profile) => profile.engine === safetyConfig.ttsEngine)
    : [];

  useEffect(() => () => {
    writerRequestRef.current?.abort();
    singleFieldRequestRef.current?.abort();
    altGreetingRequestRef.current?.abort();
  }, []);
  useEffect(() => {
    if (openAiWriterRequest > 0) {
      setWriterError(null);
      setGeneratedCard(null);
      setShowAiWriter(true);
      onConsumeWriterRequest?.();
    }
  }, [openAiWriterRequest]);

  const handleSelectCard = (card: TavernCharacterCard) => {
    onSelectCard(card);
    setActiveCardId(card.id);
  };

  const handleToggleEnchant = (e: React.MouseEvent, cardId: string) => {
    e.stopPropagation();
    const card = cards.find((item) => item.id === cardId);
    if (!card) return;
    if (!card.hardwareEnchanted && card.source !== 'preset') {
      const accepted = confirm(
        `开启后，角色【${card.name}】的提示词将能够触发真实硬件工具。请仅对你信任且已经检查过的角色卡开启。\n\n确定继续吗？`
      );
      if (!accepted) return;
    }
    store.toggleCardEnchant(cardId);
    setCards(store.getCards());
  };

  const handleDeleteCard = (e: React.MouseEvent, card: TavernCharacterCard) => {
    e.stopPropagation();
    if (bulkWriteRef.current) return;
    if (cards.length <= 1) {
      alert('酒馆至少需要保留一张角色卡。请先创建或导入另一张角色卡。');
      return;
    }
    if (confirm(`确定删除角色卡【${card.name}】吗？\n\n角色卡设定将暂存至「🗑️ 回收站」，聊天、存档和长期记忆不会随卡恢复。建议先备份。`)) {
      void withBulkCardWrite(async () => {
        const result = await moveCardToTavernTrashAsync(card, () => store.deleteCardAsync(card.id));
        setTrashedCards(result.entries);
        if (!result.ok) {
          showNotice(result.reason === 'full' ? '回收站已满，未删除角色卡' : '无法安全移入回收站，未删除角色卡');
          return;
        }
        deleteRpgDataForCard(card.id);
        const nextActiveCard = store.getActiveCard();
        setCards(store.getCards());
        setActiveCardId(nextActiveCard.id);
        onSelectCard(nextActiveCard);
        showNotice(`已将「${card.name}」移入角色卡回收站，可在回收站一键恢复`);
      });
    }
  };

  const updateGeneratedCard = (field: keyof TavernCharacterCard, value: string) => {
    setGeneratedCard((current) => current ? { ...current, [field]: value } : current);
  };

  const handleGenerateCard = async (briefOverride?: string) => {
    if (isGenerating) return;
    setWriterError(null);
    let requestText = '';
    try {
      requestText = buildTavernCardWriterRequest(briefOverride ?? aiBrief);
    } catch (error) {
      setWriterError(error instanceof Error ? error.message : '角色需求无效');
      return;
    }

    const controller = new AbortController();
    writerRequestRef.current?.abort();
    writerRequestRef.current = controller;
    setIsGenerating(true);
    try {
      const tavernConfig = store.getTavernModelConfig();
      let reply = '';
      if (tavernConfig.provider === 'dzmm') {
        const writerCard: TavernCharacterCard = {
          id: 'ai_card_writer',
          name: 'AI 角色卡工坊',
          avatar: '🪄',
          tag: '角色设计',
          description: '专业 SillyTavern Character Card V2 角色设计师。',
          personality: '严谨、富有想象力、严格遵循 JSON 输出格式。',
          scenario: '正在根据用户需求设计新角色。',
          firstMessage: '请描述你想创建的角色。',
          hardwareEnchanted: false,
          creator: '役次元',
          source: 'preset',
        };
        reply = await DZMMApiClient.chatWithCard({
          apiToken: tavernConfig.apiKey,
          model: tavernConfig.model,
          userName: tavernConfig.userName,
          card: writerCard,
          messages: [{ role: 'user', content: requestText }],
          systemPrompt: TAVERN_CARD_WRITER_SYSTEM_PROMPT,
          signal: controller.signal,
        });
      } else {
        const useCustomModel = tavernConfig.provider === 'custom';
        const client = new LLMClient({
          ...llmConfig,
          apiKey: useCustomModel ? tavernConfig.apiKey : llmConfig.apiKey,
          baseUrl: useCustomModel ? tavernConfig.baseUrl : llmConfig.baseUrl,
          model: useCustomModel ? tavernConfig.model : llmConfig.model,
          selectedPersonaId: 'custom',
        }, {
          hardwareToolsEnabled: false,
          generation: buildTavernAuxiliaryLlmGenerationOptions(tavernConfig),
        });
        const result = await client.sendMessage([{
          id: `card_writer_${Date.now()}`,
          role: 'user',
          content: requestText,
          timestamp: Date.now(),
        }], [], TAVERN_CARD_WRITER_SYSTEM_PROMPT, controller.signal);
        reply = result.reply;
      }

      if (controller.signal.aborted) return;
      const card = parseAIGeneratedTavernCard(reply);
      if (!card) throw new Error('AI 返回的角色卡字段不完整，请重试或补充更具体的需求');
      setGeneratedCard(card);
    } catch (error) {
      if (!controller.signal.aborted) {
        setWriterError(error instanceof Error ? error.message : 'AI 角色卡生成失败');
      }
    } finally {
      if (writerRequestRef.current === controller) writerRequestRef.current = null;
      if (!controller.signal.aborted) setIsGenerating(false);
    }
  };

  useEffect(() => {
    if (!conversationWriterRequest || conversationWriterRequest.id === handledConversationWriterRequestRef.current) return;
    handledConversationWriterRequestRef.current = conversationWriterRequest.id;
    setWriterError(null);
    setGeneratedCard(null);
    setAiBrief(conversationWriterRequest.brief);
    setShowAiWriter(true);
    onConsumeWriterRequest?.();
    void handleGenerateCard(conversationWriterRequest.brief);
  }, [conversationWriterRequest?.id]);

  const handleSaveGeneratedCard = async () => {
    if (!generatedCard) return;
    const card = parseAIGeneratedTavernCard(JSON.stringify({
      ...generatedCard,
      firstMessage: generatedCard.firstMessage,
      tags: generatedCard.tag.split('/').map((tag) => tag.trim()).filter(Boolean),
    }));
    if (!card) {
      setWriterError('角色名称、简介、性格、场景和开场白都不能为空');
      return;
    }
    const savedCard = {
      ...card,
      id: generatedCard.id,
      hardwareEnchanted: false,
      creator: 'AI 角色卡工坊',
      source: 'ai_generated' as const,
    };
    const persisted = await store.addCardAsync(savedCard);
    if (!persisted) {
      setWriterError('角色卡持久化保存失败，请检查设备存储空间后重试');
      return;
    }
    BountyQuestEngine.getInstance().incrementProgress('tavern_card');
    setCards(store.getCards());
    setActiveCardId(savedCard.id);
    onSelectCard(savedCard);
    setGeneratedCard(null);
    setAiBrief('');
    setShowAiWriter(false);
    setWriterError(null);
  };

  const handleTogglePin = (event: React.MouseEvent, cardId: string) => {
    event.stopPropagation();
    const pinned = store.toggleCardPinned(cardId);
    setCards(store.getCards());
    showNotice(pinned ? '已置顶收藏该角色' : '已取消置顶');
  };

  const shareOrDownloadBytes = async (bytes: Uint8Array, fileName: string, mime: string, title: string) => {
    if (Capacitor.isNativePlatform()) {
      let binary = '';
      const chunk = 0x8000;
      for (let i = 0; i < bytes.length; i += chunk) {
        binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
      }
      const saved = await Filesystem.writeFile({
        path: fileName,
        data: btoa(binary),
        directory: Directory.Cache,
      });
      await Share.share({ title, files: [saved.uri] });
      return;
    }
    const safeBuf = new Uint8Array(bytes.byteLength);
    safeBuf.set(bytes);
    const url = URL.createObjectURL(new Blob([safeBuf], { type: mime }));
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = fileName;
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const handleExportCardPng = async (event: React.MouseEvent, card: TavernCharacterCard) => {
    event.stopPropagation();
    try {
      const pngBlob = await TavernCardParser.exportCardToPng(card, undefined, loadTavernWorldbooks());
      const safeName = card.name.replace(/[\\/:*?"<>|\r\n\t]/g, '_').trim().replace(/\.+$/, '').slice(0, 60) || 'character-card';
      await shareOrDownloadBytes(new Uint8Array(await pngBlob.arrayBuffer()), `${safeName}.png`, 'image/png', `导出 PNG 角色卡【${card.name}】`);
      showNotice(`PNG 角色卡【${card.name}】已导出（含 V2/V3 元数据与绑定世界书）`);
    } catch (error) {
      console.error('导出 PNG 角色卡失败:', error);
      const isCanceled = error instanceof Error && /cancel/i.test(error.message);
      if (!isCanceled) {
        alert(error instanceof Error ? `导出 PNG 失败: ${error.message}` : 'PNG 角色卡导出失败，请重试');
      }
    }
  };

  const handleExportCardCharx = async (event: React.MouseEvent, card: TavernCharacterCard) => {
    event.stopPropagation();
    try {
      const bytes = TavernCardParser.exportCharxCard(card, loadTavernWorldbooks());
      const safeName = card.name.replace(/[\\/:*?"<>|\r\n\t]/g, '_').trim().replace(/\.+$/, '').slice(0, 60) || 'character-card';
      await shareOrDownloadBytes(bytes, `${safeName}.charx`, 'application/zip', `导出 V3 .charx 角色卡【${card.name}】`);
      showNotice(`V3 .charx 容器【${card.name}】已导出（含立绘、V3 资产与绑定世界书）`);
    } catch (error) {
      console.error('导出 .charx 失败:', error);
      const isCanceled = error instanceof Error && /cancel/i.test(error.message);
      if (!isCanceled) {
        alert(error instanceof Error ? `导出 .charx 失败: ${error.message}` : '.charx 导出失败，请重试');
      }
    }
  };

  const handleExportCard = async (event: React.MouseEvent, card: TavernCharacterCard) => {
    event.stopPropagation();
    try {
      const json = TavernCardParser.exportJsonCard(card, loadTavernWorldbooks());
      const safeName = card.name.replace(/[\\/:*?"<>|\r\n\t]/g, '_').trim().replace(/\.+$/, '').slice(0, 60) || 'character-card';
      const fileName = `${safeName}.json`;
      await exportTextFile(fileName, json, {
        dialogTitle: `导出角色卡【${card.name}】`,
        text: `角色卡：${card.name}`,
      });
      showNotice(`角色卡【${card.name}】已导出`);
    } catch (error) {
      console.error('导出角色卡失败:', error);
      const isCanceled = error instanceof Error && /cancel/i.test(error.message);
      if (!isCanceled) {
        alert(error instanceof Error ? `导出失败: ${error.message}` : '角色卡导出失败，请重试');
      }
    }
  };

  const openStudioEditor = (event: React.MouseEvent, card: TavernCharacterCard) => {
    event.stopPropagation();
    singleFieldRequestRef.current?.abort();
    setGeneratingFieldKey(null);
    setStudioLorebookDirty(false);
    const cloned = JSON.parse(JSON.stringify(card)) as TavernCharacterCard;
    // 若角色已同步至独立世界书，打开 Studio 时回灌世界书管理器里的最新条目，防止二次保存覆盖掉用户在世界书页的修改
    if (cloned.linkedWorldbookId) {
      const liveBook = loadTavernWorldbooks().find((b) => b.id === cloned.linkedWorldbookId);
      if (liveBook) {
        cloned.worldBookName = liveBook.name;
        cloned.worldBookScanDepth = liveBook.scanDepth;
        cloned.worldBookTokenBudget = liveBook.tokenBudget;
        cloned.worldBookRecursiveScan = liveBook.recursiveScan === true;
        cloned.worldBookEntries = liveBook.entries.map((entry) => ({
          id: entry.id,
          name: entry.name,
          keywords: [...entry.keywords],
          secondaryKeywords: entry.secondaryKeywords.length ? [...entry.secondaryKeywords] : undefined,
          content: entry.content,
          enabled: entry.enabled,
          ...(entry.constant ? { constant: true } : {}),
          ...(entry.caseSensitive ? { caseSensitive: true } : {}),
          order: entry.priority,
          ...(entry.position ? { position: entry.position } : {}),
          ...(entry.outletName ? { outletName: entry.outletName } : {}),
          ...(entry.depth !== undefined ? { depth: entry.depth } : {}),
          ...(entry.role ? { role: entry.role } : {}),
          ...(entry.selectiveLogic ? { selectiveLogic: entry.selectiveLogic } : {}),
          ...(entry.matchWholeWords ? { matchWholeWords: true } : {}),
          ...(entry.useRegex ? { useRegex: true } : {}),
          ...(entry.probability !== undefined && entry.probability < 100 ? { probability: entry.probability } : {}),
          ...(entry.sticky ? { sticky: entry.sticky } : {}),
          ...(entry.cooldown ? { cooldown: entry.cooldown } : {}),
          ...(entry.delay ? { delay: entry.delay } : {}),
          ...(entry.excludeRecursion ? { excludeRecursion: true } : {}),
          ...(entry.preventRecursion ? { preventRecursion: true } : {}),
          ...(entry.delayUntilRecursion !== undefined ? { delayUntilRecursion: entry.delayUntilRecursion } : {}),
          ...(entry.scanDepth !== undefined ? { scanDepth: entry.scanDepth } : {}),
          ...(entry.group ? { group: entry.group } : {}),
          ...(entry.groupOverride ? { groupOverride: true } : {}),
          ...(entry.groupWeight !== undefined ? { groupWeight: entry.groupWeight } : {}),
          ...(entry.useGroupScoring ? { useGroupScoring: true } : {}),
          ...(entry.ignoreBudget ? { ignoreBudget: true } : {}),
          ...(entry.triggers ? { triggers: [...entry.triggers] } : {}),
          ...(entry.characterFilter ? { characterFilter: { ...entry.characterFilter } } : {}),
          ...(entry.matchPersonaDescription ? { matchPersonaDescription: true } : {}),
          ...(entry.matchCharacterDescription ? { matchCharacterDescription: true } : {}),
          ...(entry.matchCharacterPersonality ? { matchCharacterPersonality: true } : {}),
          ...(entry.matchCharacterDepthPrompt ? { matchCharacterDepthPrompt: true } : {}),
          ...(entry.matchScenario ? { matchScenario: true } : {}),
          ...(entry.matchCreatorNotes ? { matchCreatorNotes: true } : {}),
          ...(entry.decorators?.length ? { decorators: [...entry.decorators] } : {}),
          ...(entry.vectorized ? { vectorized: true } : {}),
          ...(entry.automationId ? { automationId: entry.automationId } : {}),
        }));
      }
    }
    setStudioGalleryDraft((cloned.galleryImages || []).join('\n'));
    setStudioSuggestedRepliesDraft((cloned.suggestedReplies || []).join('\n'));
    setStudioKeywordDrafts({});
    setStudioWbSearch('');
    setExpandedStudioWbIds({});
    studioInitialSnapshotRef.current = serializeCardForDirtyCheck(cloned);
    setEditingCard(cloned);
    setStudioStep('basic');
  };

  const handleCreateNewCard = () => {
    singleFieldRequestRef.current?.abort();
    setGeneratingFieldKey(null);
    setStudioLorebookDirty(false);
    const newCard: TavernCharacterCard = {
      id: `card_${Date.now()}_${Math.random().toString(36).slice(2, 9)}`,
      name: '',
      avatar: '🎴',
      tag: '原创角色',
      description: '',
      personality: '',
      scenario: '',
      firstMessage: '',
      mesExamples: '',
      systemPromptAddon: '',
      postHistoryInstructions: '',
      alternateGreetings: [],
      creatorNotes: '',
      hardwareEnchanted: false,
      source: 'preset',
      creator: '本地创作者',
    };
    setStudioGalleryDraft('');
    setStudioSuggestedRepliesDraft('');
    setStudioKeywordDrafts({});
    setStudioWbSearch('');
    setExpandedStudioWbIds({});
    studioInitialSnapshotRef.current = serializeCardForDirtyCheck(newCard);
    setEditingCard(newCard);
    setStudioStep('basic');
    setShowAiWriter(false);
  };

  const isStudioDirty = useMemo(
    () => {
      if (!editingCard) return false;
      return (
        studioLorebookDirty
        || (studioInitialSnapshotRef.current !== '' && serializeCardForDirtyCheck(editingCard) !== studioInitialSnapshotRef.current)
      );
    },
    [editingCard, studioLorebookDirty],
  );

  const closeStudioEditor = (force = false) => {
    if (!force && isStudioDirty && typeof window !== 'undefined' && !window.confirm('角色卡存在未保存修改，确定放弃并关闭编辑器吗？')) {
      return;
    }
    singleFieldRequestRef.current?.abort();
    altGreetingRequestRef.current?.abort();
    setGeneratingFieldKey(null);
    setGeneratingAltGreeting(false);
    studioInitialSnapshotRef.current = '';
    setStudioWbSearch('');
    setExpandedStudioWbIds({});
    setEditingCard(null);
  };
  useOverlayBack(() => closeStudioEditor(false), Boolean(editingCard));
  useOverlayBack(() => setShowAiWriter(false), showAiWriter);

  // Wave 53: Memoize Studio token breakdown so typing in non-token fields or switching tabs doesn't recompute tokenizers
  const studioTokenBreakdown = useMemo(() => {
    if (!editingCard) return null;
    const descTok = estimateTavernTokens([editingCard.description, editingCard.detailedDescription].filter(Boolean).join('\n'));
    const persTok = estimateTavernTokens(editingCard.personality || '');
    const scenTok = estimateTavernTokens(editingCard.scenario || '');
    const sysTok = estimateTavernTokens([
      editingCard.systemPromptAddon,
      editingCard.postHistoryInstructions,
      editingCard.depthPrompt?.prompt,
    ].filter(Boolean).join('\n'));
    const greetTok = estimateTavernTokens(editingCard.firstMessage || '');
    const exTok = estimateTavernTokens(editingCard.mesExamples || '');
    const permanentTok = descTok + persTok + scenTok + sysTok;
    const temporaryTok = greetTok + exTok;
    const totalTok = permanentTok + temporaryTok;
    const ctxCap = Math.max(4096, store.getGenerationConfig().contextWindowTokens || 32768);
    const permPct = Math.min(100, Math.round((permanentTok / ctxCap) * 1000) / 10);
    return {
      descTok,
      persTok,
      scenTok,
      sysTok,
      greetTok,
      exTok,
      permanentTok,
      temporaryTok,
      totalTok,
      ctxCap,
      permPct,
      isHeavy: permPct >= 25,
    };
  }, [
    editingCard?.description,
    editingCard?.detailedDescription,
    editingCard?.personality,
    editingCard?.scenario,
    editingCard?.systemPromptAddon,
    editingCard?.postHistoryInstructions,
    editingCard?.depthPrompt?.prompt,
    editingCard?.firstMessage,
    editingCard?.mesExamples,
    store,
  ]);

  const studioLockOptions = useMemo(() => {
    if (!editingCard) return { connProfiles: [] as ReturnType<typeof loadTavernConnectionProfiles>, jbPresets: [] as ReturnType<typeof loadTavernJailbreakConfig>['presets'] };
    return {
      connProfiles: loadTavernConnectionProfiles(),
      jbPresets: loadTavernJailbreakConfig().presets,
    };
  }, [editingCard?.id, studioStep]);
  useOverlayBack(() => setShowJsonPaste(false), showJsonPaste);
  useOverlayBack(() => setViewingNotesCard(null), Boolean(viewingNotesCard));
  useOverlayBack(() => setShowGlobalSearchModal(false), showGlobalSearchModal);
  useOverlayBack(() => setPendingDuplicateImport(null), Boolean(pendingDuplicateImport));

  const buildCharacterSummary = (card: TavernCharacterCard): string => {
    const parts: string[] = [];
    if (card.name.trim()) parts.push(`【角色名称】：${card.name.trim()}`);
    if (card.tag.trim()) parts.push(`【分类标签】：${card.tag.trim()}`);
    const intro = (card.introduction || card.description || '').trim();
    if (intro) parts.push(`【角色简介】：${intro}`);
    if (card.personality.trim()) parts.push(`【性格人设】：${card.personality.trim()}`);
    if (card.scenario.trim()) parts.push(`【初始场景】：${card.scenario.trim()}`);
    if (card.detailedDescription?.trim()) parts.push(`【详细设定】：${card.detailedDescription.trim()}`);
    if (card.firstMessage.trim()) parts.push(`【首条开场白】：${card.firstMessage.trim()}`);
    return parts.length > 0 ? `当前已有的人设背景信息如下：\n${parts.join('\n')}` : '（目前尚未填写其他设定，请自由发挥一位富有二次元魅力的人设）';
  };

  const executeAiCompletion = async (promptText: string, systemPromptText: string, signal?: AbortSignal): Promise<string> => {
    const tavernConfig = store.getTavernModelConfig();
    if (tavernConfig.provider === 'dzmm') {
      const writerCard: TavernCharacterCard = {
        id: 'ai_field_writer',
        name: 'AI 设定助手',
        avatar: '🪄',
        tag: '设定辅助',
        description: '专业 SillyTavern 角色人设精修助手。',
        personality: '文笔精炼生动，严格遵循输出要求。',
        scenario: '协助构思人设细节。',
        firstMessage: '准备就绪。',
        hardwareEnchanted: false,
        creator: '役次元',
        source: 'preset',
      };
      return await DZMMApiClient.chatWithCard({
        apiToken: tavernConfig.apiKey,
        model: tavernConfig.model,
        userName: tavernConfig.userName,
        card: writerCard,
        messages: [{ role: 'user', content: promptText }],
        systemPrompt: systemPromptText,
        signal,
      });
    } else {
      const useCustomModel = tavernConfig.provider === 'custom';
      const client = new LLMClient({
        ...llmConfig,
        apiKey: useCustomModel ? tavernConfig.apiKey : llmConfig.apiKey,
        baseUrl: useCustomModel ? tavernConfig.baseUrl : llmConfig.baseUrl,
        model: useCustomModel ? tavernConfig.model : llmConfig.model,
        selectedPersonaId: 'custom',
      }, {
        hardwareToolsEnabled: false,
        generation: buildTavernAuxiliaryLlmGenerationOptions(tavernConfig),
      });
      const result = await client.sendMessage([{
        id: `field_writer_${Date.now()}`,
        role: 'user',
        content: promptText,
        timestamp: Date.now(),
      }], [], systemPromptText, signal);
      return result.reply;
    }
  };

  const getFieldDisplayName = (key: string): string => {
    const map: Record<string, string> = {
      name: '角色名',
      tag: '标签',
      description: '角色介绍',
      personality: '性格特点',
      scenario: '初始场景',
      firstMessage: '首条开场白',
      mesExamples: '对话范例',
      systemPromptAddon: '系统补充指令',
      detailedDescription: '详细描述',
      suggestedReplies: '建议回复',
      lorebook: '世界书条目',
    };
    return map[key] || key;
  };

  const handleGenerateSingleField = async (fieldKey: 'name' | 'tag' | 'description' | 'personality' | 'scenario' | 'firstMessage' | 'mesExamples' | 'systemPromptAddon' | 'detailedDescription' | 'suggestedReplies' | 'lorebook') => {
    if (!editingCard || generatingFieldKey) return;
    const controller = new AbortController();
    singleFieldRequestRef.current?.abort();
    singleFieldRequestRef.current = controller;
    setGeneratingFieldKey(fieldKey);

    try {
      const summary = buildCharacterSummary(editingCard);
      let prompt = '';
      const systemPrompt = '你是一位专业的二次元角色设定与剧情编剧大师，熟悉 SillyTavern 角色卡设定。请直接输出最终内容，严禁带有多余的问候、前言、解释或 Markdown 代码块标记（如 ```）。';

      switch (fieldKey) {
        case 'name':
          prompt = `${summary}\n\n请为该角色起一个富有魅力、契合人设的精美名字（可包含中文译名或中英文名）。${editingCard.name.trim() ? `用户当前草稿名字为【${editingCard.name}】，可在此基础上美化润色。` : ''}\n只输出名字本身，不要任何引号、括号或多余说明。`;
          break;
        case 'tag':
          prompt = `${summary}\n\n请为该角色总结构思 2 到 4 个最核心的标签属性，使用英文正斜杠 / 分隔（例如：傲娇/机娘/青梅竹马）。只输出标签文本，不要多余说明。`;
          break;
        case 'description':
          prompt = `${summary}\n\n${editingCard.description.trim() ? `用户已有草稿：【${editingCard.description}】\n请在此基础上润色丰富` : '请为该角色编写'}一段引人入胜的角色卡简介（展示给用户，约100~200字），概括其身份定位、外貌特征与核心魅力。直接输出简介正文。`;
          break;
        case 'personality':
          prompt = `${summary}\n\n${editingCard.personality.trim() ? `用户已有草稿：【${editingCard.personality}】\n请在此基础上润色丰富` : '请为该角色详细设定'}性格特征、心理机制、待人处事方式与说话习惯风格（如傲娇、毒舌、粘人、理性等）。直接输出性格描写文本。`;
          break;
        case 'scenario':
          prompt = `${summary}\n\n${editingCard.scenario.trim() ? `用户已有草稿：【${editingCard.scenario}】\n请在此基础上润色丰富` : '请为该角色设计'}初次相遇或故事开端时的初始场景与背景设定（包括环境氛围、双方所处情境、事件契机）。直接输出场景文本。`;
          break;
        case 'firstMessage':
          prompt = `${summary}\n\n请为该角色创作极富代入感的首条开场白！动作和神态心理描写用星号包裹（如 *轻咬嘴唇，微微移开视线*），角色台词用中文双引号包裹。开场需要生动引出互动并给用户留下回复空间。直接输出开场白正文，不要加前缀。`;
          break;
        case 'mesExamples':
          prompt = `${summary}\n\n请为该角色编写一段代表性的对话范例，展示其性格与说话方式。严格按照 SillyTavern 标准范例格式：\n<START>\n{{user}}: （玩家的互动或发言）\n{{char}}: （角色的回应，包含动作描写与台词）\n直接输出范例文本，不要额外解释。`;
          break;
        case 'systemPromptAddon':
          prompt = `${summary}\n\n请为该角色编写系统补充指令（System Prompt Addon），规范 AI 在扮演该角色时的说话口吻、行为底线、特定称呼习惯与沉浸式要求。直接输出指令条目。`;
          break;
        case 'detailedDescription':
          prompt = `${summary}\n\n${editingCard.detailedDescription?.trim() ? `用户已有草稿：【${editingCard.detailedDescription}】\n请在此基础上丰富` : '请为该角色撰写'}详细背景档案（外貌身材、日常穿着、过往经历、隐秘爱好与弱点）。直接输出详细设定文本。`;
          break;
        case 'suggestedReplies':
          prompt = `${summary}\n\n${editingCard.firstMessage ? `开场白：${editingCard.firstMessage}\n` : ''}请为玩家构思 3 到 4 条接下来可以回复的内容（每行一条，玩家第一人称视角），涵盖不同互动态度。每行一条直接输出。`;
          break;
        case 'lorebook':
          prompt = `${summary}\n\n请为该角色构思一条扩充世界观的专属世界书条目。必须严格以 JSON 格式输出，包含 keywords 数组和 content 文本：\n{"keywords": ["关键词1", "关键词2"], "content": "条目详细剧情设定内容"}\n只输出合法的 JSON 代码，不要任何额外说明。`;
          break;
      }

      const reply = await executeAiCompletion(prompt, systemPrompt, controller.signal);
      if (controller.signal.aborted) return;

      const cleaned = reply.replace(/^```[a-z]*\n?/i, '').replace(/\n?```$/i, '').trim();

      if (fieldKey === 'name') {
        const cleanName = cleaned.replace(/["'“”‘’]/g, '').trim().slice(0, 100);
        if (cleanName) updateEditingCard('name', cleanName);
      } else if (fieldKey === 'tag') {
        const cleanTag = cleaned.replace(/[,，]/g, '/').replace(/\s+/g, '').trim().slice(0, 120);
        if (cleanTag) updateEditingCard('tag', cleanTag);
      } else if (fieldKey === 'description') {
        updateEditingCard('description', cleaned.slice(0, 12000));
        updateEditingCard('introduction', cleaned.slice(0, 12000));
      } else if (fieldKey === 'personality') {
        updateEditingCard('personality', cleaned.slice(0, 8000));
      } else if (fieldKey === 'scenario') {
        updateEditingCard('scenario', cleaned.slice(0, 8000));
      } else if (fieldKey === 'firstMessage') {
        updateEditingCard('firstMessage', cleaned.slice(0, 12000));
      } else if (fieldKey === 'mesExamples') {
        updateEditingCard('mesExamples', cleaned.slice(0, 12000));
      } else if (fieldKey === 'systemPromptAddon') {
        updateEditingCard('systemPromptAddon', cleaned.slice(0, 12000));
      } else if (fieldKey === 'detailedDescription') {
        updateEditingCard('detailedDescription', cleaned.slice(0, 20000));
      } else if (fieldKey === 'suggestedReplies') {
        const lines = cleaned.split(/\n+/).map((l) => l.replace(/^[-*•\d.]+\s*/, '').trim()).filter(Boolean).slice(0, 12);
        if (lines.length > 0) {
          setStudioSuggestedRepliesDraft(lines.join('\n'));
          updateEditingCard('suggestedReplies', lines);
        }
      } else if (fieldKey === 'lorebook') {
        const appendEntry = (newEntry: { id: string; keywords: string[]; content: string; enabled: boolean }) => {
          setStudioLorebookDirty(true);
          setEditingCard((current) => current ? { ...current, worldBookEntries: [...(current.worldBookEntries || []), newEntry] } : current);
        };
        try {
          const jsonMatch = cleaned.match(/\{[\s\S]*\}/);
          if (jsonMatch) {
            const parsed = JSON.parse(jsonMatch[0]);
            const keywords = Array.isArray(parsed.keywords) ? parsed.keywords.map(String).filter(Boolean) : [editingCard.name || '核心设定'];
            const content = typeof parsed.content === 'string' ? parsed.content.trim() : cleaned;
            appendEntry({
              id: `studio_world_${Date.now()}`,
              keywords: keywords.length > 0 ? keywords : ['设定词'],
              content: content || '条目设定内容',
              enabled: true,
            });
          }
        } catch {
          appendEntry({
            id: `studio_world_${Date.now()}`,
            keywords: [editingCard.name || '背景设定'],
            content: cleaned.slice(0, 4000),
            enabled: true,
          });
        }
      }

      showNotice(`AI 已生成【${getFieldDisplayName(fieldKey)}】`);
    } catch (err) {
      if (!controller.signal.aborted) {
        console.error('单字段 AI 生成失败:', err);
        alert(err instanceof Error ? `生成失败: ${err.message}` : 'AI 生成失败，请重试');
      }
    } finally {
      if (singleFieldRequestRef.current === controller) {
        singleFieldRequestRef.current = null;
      }
      if (!controller.signal.aborted) {
        setGeneratingFieldKey(null);
      }
    }
  };

  const handleAiFillNextField = () => {
    if (!editingCard) return;
    if (!editingCard.name.trim()) {
      setStudioStep('basic');
      void handleGenerateSingleField('name');
    } else if (!editingCard.description.trim()) {
      setStudioStep('basic');
      void handleGenerateSingleField('description');
    } else if (!editingCard.personality.trim()) {
      setStudioStep('basic');
      void handleGenerateSingleField('personality');
    } else if (!editingCard.scenario.trim()) {
      setStudioStep('basic');
      void handleGenerateSingleField('scenario');
    } else if (!editingCard.firstMessage.trim()) {
      setStudioStep('greeting');
      void handleGenerateSingleField('firstMessage');
    } else if (!editingCard.mesExamples?.trim()) {
      setStudioStep('greeting');
      void handleGenerateSingleField('mesExamples');
    } else if (!editingCard.systemPromptAddon?.trim()) {
      setStudioStep('basic');
      void handleGenerateSingleField('systemPromptAddon');
    } else {
      showNotice('所有核心字段均已填写，可继续手动微调或前往预览保存');
    }
  };

  const renderFieldHeader = (
    label: string,
    fieldKey: 'name' | 'tag' | 'description' | 'personality' | 'scenario' | 'firstMessage' | 'mesExamples' | 'systemPromptAddon' | 'detailedDescription' | 'suggestedReplies',
    customAiLabel?: string
  ) => {
    const isGenerating = generatingFieldKey === fieldKey;
    const hasValue = Boolean(
      fieldKey === 'suggestedReplies'
        ? editingCard?.suggestedReplies?.length
        : fieldKey === 'detailedDescription'
          ? editingCard?.detailedDescription?.trim()
          : (editingCard?.[fieldKey as keyof TavernCharacterCard] as string | undefined)?.trim()
    );
    const buttonText = isGenerating
      ? '生成中...'
      : hasValue
        ? 'AI 润色'
        : (customAiLabel || 'AI 构思');

    return (
      <div className="flex items-center justify-between mb-1">
        <span className="text-[9px] font-bold text-slate-600">{label}</span>
        <button
          type="button"
          onClick={() => void handleGenerateSingleField(fieldKey)}
          disabled={Boolean(generatingFieldKey)}
          className="flex items-center gap-1 rounded-lg border border-pink-200/90 bg-pink-50/80 px-2 py-0.5 text-[8.5px] font-bold text-pink-700 hover:bg-pink-100 hover:border-pink-300 transition active:scale-95 disabled:opacity-40 shadow-xs"
        >
          <Sparkles className={`h-2.5 w-2.5 text-pink-500 ${isGenerating ? 'animate-spin' : ''}`} />
          <span>{buttonText}</span>
        </button>
      </div>
    );
  };

  const updateEditingCard = <K extends keyof TavernCharacterCard>(field: K, value: TavernCharacterCard[K]) => {
    if (field === 'worldBookEntries') {
      setStudioLorebookDirty(true);
    }
    setEditingCard((current) => current ? { ...current, [field]: value } : current);
  };

  const handleAvatarUpload = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    const targetCardId = editingCard?.id;
    event.target.value = '';
    if (!file || !targetCardId) return;
    setAvatarUploadError(null);
    try {
      const stored = await createStoredAvatar(file);
      setEditingCard((current) => (current && current.id === targetCardId ? { ...current, avatar: stored } : current));
    } catch (error) {
      setAvatarUploadError(error instanceof Error ? error.message : '头像上传失败');
    }
  };

  const handleWallpaperUpload = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    const targetCardId = editingCard?.id;
    event.target.value = '';
    if (!file || !targetCardId) return;
    setVisualUploadError(null);
    try {
      const stored = await createStoredWallpaper(file);
      setEditingCard((current) => (current && current.id === targetCardId ? {
        ...current,
        sceneWallpaper: stored,
        sceneWallpaperOverlay: current.sceneWallpaperOverlay === undefined ? 0.65 : current.sceneWallpaperOverlay,
      } : current));
    } catch (error) {
      setVisualUploadError(error instanceof Error ? error.message : '壁纸上传失败');
    }
  };

  const handleSpriteUpload = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    const emotion = uploadingEmotion;
    const targetCardId = editingCard?.id;
    event.target.value = '';
    if (!file || !emotion || !targetCardId) return;
    setVisualUploadError(null);
    try {
      const stored = await createStoredSprite(file);
      setEditingCard((current) => (current && current.id === targetCardId ? {
        ...current,
        expressions: {
          ...(current.expressions || {}),
          [emotion]: stored,
        },
      } : current));
    } catch (error) {
      setVisualUploadError(error instanceof Error ? error.message : '立绘差分上传失败');
    } finally {
      setUploadingEmotion(null);
    }
  };

  const triggerUploadSprite = (emotion: TavernEmotionKey) => {
    setUploadingEmotion(emotion);
    setVisualUploadError(null);
    spriteFileInputRef.current?.click();
  };

  const removeSprite = (emotion: TavernEmotionKey) => {
    if (!editingCard?.expressions) return;
    const next = { ...editingCard.expressions };
    delete next[emotion];
    updateEditingCard('expressions', Object.keys(next).length > 0 ? next : undefined);
  };

  const removeWallpaper = () => {
    updateEditingCard('sceneWallpaper', undefined);
  };

  const [customExpressions, setCustomExpressions] = useState<TavernCardCustomExpressionsMap>({});
  const [newCustomExprTag, setNewCustomExprTag] = useState('');
  const customExprTargetTagRef = useRef<string>('');
  const customExprFileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    setCustomExpressions(editingCard?.id ? loadCardCustomExpressions(editingCard.id) : {});
  }, [editingCard?.id]);

  const triggerUploadCustomExpr = (tag: string) => {
    const clean = tag.trim().toLowerCase().replace(/[^a-z0-9\u4e00-\u9fff_-]/g, '');
    if (!clean) {
      setVisualUploadError('请先输入自定义表情标签名（如 shy、crying、battle 或已有情绪键 happy）');
      return;
    }
    customExprTargetTagRef.current = clean;
    setVisualUploadError(null);
    customExprFileInputRef.current?.click();
  };

  const handleCustomExprFileUpload = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(event.target.files || []);
    const tag = customExprTargetTagRef.current;
    const targetCardId = editingCard?.id;
    event.target.value = '';
    if (files.length === 0 || !tag || !targetCardId) return;
    setVisualUploadError(null);
    try {
      let nextMap = loadCardCustomExpressions(targetCardId);
      for (const file of files.slice(0, 8)) {
        const stored = await createStoredSprite(file);
        nextMap = addCardCustomExpressionSprite(targetCardId, tag, stored);
      }
      setCustomExpressions(nextMap);
      setNewCustomExprTag('');
    } catch (error) {
      setVisualUploadError(error instanceof Error ? error.message : '自定义差分上传失败');
    }
  };

  const saveStudioCard = async () => {
    if (!editingCard) return;
    // 用 Studio 当前编辑的 tag 重建 tags（防止旧 tags 在导出合并时复活已删标签），并传入空数组避免被旧 linkedWorldbookId 覆盖刚编辑的条目
    const editedTags = editingCard.tag.split('/').map((t) => t.trim()).filter(Boolean);
    const cleanCard = TavernCardParser.parseJsonCard(TavernCardParser.exportJsonCard({ ...editingCard, tags: editedTags }, []));
    if (!cleanCard) {
      alert('角色名称、简介、性格、场景和开场白至少需要填写其中的基础内容。');
      return;
    }
    const savedCard: TavernCharacterCard = {
      ...cleanCard,
      id: editingCard.id,
      avatar: editingCard.avatar,
      pinned: editingCard.pinned,
      rating: editingCard.rating,
      createdAt: editingCard.createdAt,
      lastChattedAt: editingCard.lastChattedAt,
      linkedWorldbookId: editingCard.linkedWorldbookId,
      worldBookName: editingCard.worldBookName ?? cleanCard.worldBookName,
      worldBookScanDepth: editingCard.worldBookScanDepth ?? cleanCard.worldBookScanDepth,
      worldBookTokenBudget: editingCard.worldBookTokenBudget ?? cleanCard.worldBookTokenBudget,
      worldBookRecursiveScan: editingCard.worldBookRecursiveScan ?? cleanCard.worldBookRecursiveScan,
      depthPrompt: editingCard.depthPrompt ?? cleanCard.depthPrompt,
      regexScripts: editingCard.regexScripts?.filter((s) => s.findRegex.trim()),
      pixelTavernPresets: editingCard.pixelTavernPresets,
      sceneWallpaper: editingCard.sceneWallpaper,
      sceneWallpaperOverlay: editingCard.sceneWallpaperOverlay,
      sceneWallpaperFit: editingCard.sceneWallpaperFit,
      sceneWallpaperBlur: editingCard.sceneWallpaperBlur,
      sceneWallpaperLocked: editingCard.sceneWallpaperLocked,
      preferredProfileId: editingCard.preferredProfileId,
      preferredPresetId: editingCard.preferredPresetId,
      expressions: editingCard.expressions,
      v3Assets: editingCard.v3Assets,
      v3AssetTypes: editingCard.v3AssetTypes,
      ccv3CreationDate: editingCard.ccv3CreationDate ?? cleanCard.ccv3CreationDate,
      ccv3ModificationDate: Math.floor(Date.now() / 1000),
      ccv3Sources: editingCard.ccv3Sources ?? cleanCard.ccv3Sources,
      creatorNotesMultilingual: editingCard.creatorNotesMultilingual ?? cleanCard.creatorNotesMultilingual,
      primaryWorldName: editingCard.primaryWorldName ?? cleanCard.primaryWorldName,
      rpgTwists: editingCard.rpgTwists ?? cleanCard.rpgTwists,
      nickname: editingCard.nickname?.trim() ? editingCard.nickname.trim().slice(0, 80) : undefined,
      hardwareEnchanted: editingCard.hardwareEnchanted,
      source: editingCard.source,
      creator: editingCard.creator,
      creatorNotes: editingCard.creatorNotes?.trim() ? editingCard.creatorNotes.trim().slice(0, 16_000) : undefined,
      characterVersion: editingCard.characterVersion?.trim() ? editingCard.characterVersion.trim().slice(0, 60) : undefined,
      talkativeness: editingCard.talkativeness !== undefined ? Math.min(1, Math.max(0, Math.round(editingCard.talkativeness * 100) / 100)) : cleanCard.talkativeness,
      groupOnlyGreetings: (editingCard.groupOnlyGreetings || []).map((g) => g.trim()).filter(Boolean).slice(0, 20),
    };
    if (savedCard.worldBookEntries?.length && (studioLorebookDirty || !savedCard.linkedWorldbookId)) {
      const synced = syncCardEmbeddedWorldbook(savedCard);
      if (synced.saved && synced.book) {
        savedCard.linkedWorldbookId = synced.book.id;
      }
    } else if (studioLorebookDirty && savedCard.linkedWorldbookId && !savedCard.worldBookEntries?.length) {
      // 用户在 Studio 中删空了所有内置世界书条目：仅解除/清理该卡内置的 linkedWorldbookId，不误删外部挂载的其他专属世界书
      const targetBookId = savedCard.linkedWorldbookId;
      const nextBooks = loadTavernWorldbooks()
        .map((book) => {
          if (book.id !== targetBookId) return book;
          const prevBound = book.boundCardIds || [];
          if (prevBound.length === 0) return book;
          const remainingIds = prevBound.filter((cid) => cid !== savedCard.id);
          if (remainingIds.length === 0) return null;
          return { ...book, boundCardIds: remainingIds };
        })
        .filter((book): book is TavernWorldbook => book !== null);
      saveTavernWorldbooks(nextBooks);
      savedCard.linkedWorldbookId = undefined;
    }
    const existingBeforeSave = cards.find((c) => c.id === savedCard.id);
    if (existingBeforeSave) {
      recordCardRevision(existingBeforeSave, '编辑保存前自动快照');
    }
    const persisted = await store.addCardAsync(savedCard);
    if (!persisted) {
      alert('角色卡保存失败，请检查设备存储空间后重试。');
      return;
    }
    BountyQuestEngine.getInstance().incrementProgress('tavern_card');
    setCards(store.getCards());
    setWorldbooks(loadTavernWorldbooks());
    setStudioLorebookDirty(false);
    setEditingCard(null);
    setActiveCardId(savedCard.id);
    onSelectCard(savedCard);
  };

  const handleImportCardPixelPresets = (event: React.MouseEvent, card: TavernCharacterCard) => {
    event.stopPropagation();
    const presets = card.pixelTavernPresets;
    if (!presets?.length) return;
    let config = loadTavernJailbreakConfig();
    let importedCount = 0;
    for (const preset of presets) {
      const payload = {
        name: `${card.name} · ${preset.name}`.slice(0, 64),
        model: preset.model,
        temperature: preset.temperature,
        top_p: preset.topP,
        max_tokens: preset.maxTokens,
        frequency_penalty: preset.frequencyPenalty,
        presence_penalty: preset.presencePenalty,
        post_history_instructions: preset.postHistoryInstructions,
        prompts: preset.prompts?.length
          ? preset.prompts
          : (preset.systemPrompt
            ? [{ identifier: 'pixel_sys', name: '角色设定指令', role: 'system', content: preset.systemPrompt, enabled: true }]
            : []),
      };
      const res = importTavernJailbreakJson(config, JSON.stringify(payload), payload.name);
      if (res.importedCount > 0) {
        config = res.config;
        importedCount += res.importedCount;
      }
    }
    if (importedCount > 0) {
      saveTavernJailbreakConfig(config);
      showNotice(`已将 ${importedCount} 套像素随卡预设导入至「破限与编排」预设库`);
    } else {
      showNotice('预设库已满或随卡预设内容为空');
    }
  };

  const applyCompanionResources = (params: {
    regexScripts?: SillyTavernRegexScript[];
    presetJsons?: Array<{ name: string; jsonText: string }>;
    pixelPlugins?: PixelTavernPluginBundle[];
    cardId?: string;
  }): { regexCount: number; presetCount: number; pluginActionCount: number; pluginBookEntries: number } => {
    let regexCount = 0;
    let presetCount = 0;
    let pluginActionCount = 0;
    let pluginBookEntries = 0;

    if (params.regexScripts?.length) {
      const existing = loadGlobalStRegexScripts();
      const existingIds = new Set(existing.map((s) => s.id));
      const toAdd = params.regexScripts.map((s, idx) => ({
        ...s,
        id: existingIds.has(s.id) ? `${s.id}_${Date.now().toString(36)}_${idx}` : s.id,
        ...(params.cardId ? { cardId: params.cardId } : {}),
      }));
      saveGlobalStRegexScripts([...toAdd, ...existing]);
      regexCount = toAdd.length;
    }

    if (params.presetJsons?.length) {
      let config = loadTavernJailbreakConfig();
      for (const item of params.presetJsons) {
        const res = importTavernJailbreakJson(config, item.jsonText, item.name);
        if (res.importedCount > 0) {
          config = res.config;
          presetCount += res.importedCount;
        }
      }
      if (presetCount > 0) saveTavernJailbreakConfig(config);
    }

    if (params.pixelPlugins?.length) {
      const existingQr = loadTavernQuickReplySets();
      const nextQr = [...existingQr];
      const pluginBooks: TavernWorldbook[] = [];
      for (const plugin of params.pixelPlugins) {
        if (plugin.actions.length > 0 && nextQr.length < MAX_QUICK_REPLY_SETS) {
          nextQr.unshift({
            id: `pxqr_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
            name: plugin.name.slice(0, 60),
            enabled: true,
            ...(params.cardId ? { boundCardIds: [params.cardId] } : {}),
            items: plugin.actions.map((act) => ({
              id: act.id,
              label: act.label,
              message: act.message,
              ...(act.preventAutoExecute ? { preventAutoExecute: true } : {}),
            })),
            updatedAt: Date.now(),
          });
          pluginActionCount += plugin.actions.length;
        }
        if (plugin.prompt) {
          const imported = importTavernWorldbooks({
            name: `插件 · ${plugin.name}`,
            description: plugin.description || '像素酒馆声明式插件提示词',
            entries: [{
              id: 0,
              comment: plugin.name,
              constant: true,
              enabled: true,
              position: 'after_char',
              content: plugin.prompt,
            }],
          });
          pluginBooks.push(...imported);
        }
      }
      if (pluginActionCount > 0) saveTavernQuickReplySets(nextQr);
      if (pluginBooks.length > 0) {
        const bound = importAndBindWorldbooksToCard(pluginBooks, params.cardId);
        pluginBookEntries = bound.added.reduce((sum, b) => sum + b.entries.length, 0);
        setWorldbooks(loadTavernWorldbooks());
      }
    }

    return { regexCount, presetCount, pluginActionCount, pluginBookEntries };
  };

  const commitImportedCard = async (
    newCard: TavernCharacterCard,
    companionWorldbooks: readonly TavernWorldbook[] = [],
    options: { silentNotice?: boolean; skipDuplicatePrompt?: boolean } = {},
  ): Promise<boolean> => {
    if (newCard.avatar && typeof newCard.avatar === 'string' && newCard.avatar.length > 500_000) {
      newCard.avatar = '🎴';
    }
    await store.hydrateLargeData();
    const existingCards = store.getCards();
    const sameNameCard = findDuplicateTavernCard(existingCards, newCard);
    if (sameNameCard && !options.skipDuplicatePrompt) {
      setPendingDuplicateImport({
        existing: sameNameCard,
        incoming: newCard,
        companionWorldbooks,
        silentNotice: options.silentNotice,
      });
      return false;
    }
    let syncedEntryCount = 0;
    if (newCard.worldBookEntries?.length) {
      const synced = syncCardEmbeddedWorldbook(newCard);
      if (synced.saved && synced.book) {
        newCard.linkedWorldbookId = synced.book.id;
        syncedEntryCount = synced.book.entries.length;
      }
    }
    const persisted = await store.addCardAsync(newCard);
    if (!persisted) {
      alert('角色卡持久化保存失败，请重试。');
      return false;
    }
    let boundExtraCount = 0;
    let boundExtraEntries = 0;
    if (companionWorldbooks.length > 0) {
      const boundResult = importAndBindWorldbooksToCard(companionWorldbooks, newCard.id);
      boundExtraCount = boundResult.added.length;
      boundExtraEntries = boundResult.added.reduce((sum, item) => sum + item.entries.length, 0);
    }
    BountyQuestEngine.getInstance().incrementProgress('tavern_card');
    setCards(store.getCards());
    setWorldbooks(loadTavernWorldbooks());
    setActiveCardId(newCard.id);
    onSelectCard(newCard);
    if (!options.silentNotice) {
      const extras: string[] = [];
      if (syncedEntryCount > 0) {
        extras.push(`已同步内置世界书 ${syncedEntryCount} 条`);
      } else if (newCard.worldBookEntries?.length) {
        extras.push(`内置世界书 ${newCard.worldBookEntries.length} 条`);
      }
      if (boundExtraCount > 0) {
        extras.push(`联动世界书 ${boundExtraCount} 本(${boundExtraEntries} 条)`);
      }
      if (newCard.alternateGreetings?.length) {
        extras.push(`共 ${1 + newCard.alternateGreetings.length} 个开场白`);
      }
      if (newCard.depthPrompt?.prompt) {
        extras.push(`深度指令 @D${newCard.depthPrompt.depth}`);
      }
      if (newCard.regexScripts?.length) {
        extras.push(`${newCard.regexScripts.length} 条正则`);
      }
      if (newCard.pixelTavernPresets?.length) {
        extras.push(`${newCard.pixelTavernPresets.length} 套像素预设`);
      }
      showNotice(`已导入角色【${newCard.name}】${extras.length ? `（${extras.join(' · ')}）` : ''}`);
    }
    return true;
  };

  const handleImportCardFromUrl = async () => {
    const rawUrl = cardUrlInput.trim();
    if (!rawUrl) {
      setCardUrlError('请先填写以 https:// 开头的角色卡直链（支持 PNG / JSON / .charx / .byaf）。');
      return;
    }
    setCardUrlError(null);
    urlImportControllerRef.current?.abort();
    const controller = new AbortController();
    urlImportControllerRef.current = controller;
    setIsImporting(true);
    try {
      const result = await fetchCharacterCardFromUrl(rawUrl, controller.signal);
      const ok = await commitImportedCard(result.card);
      if (ok) {
        setCardUrlInput('');
        setShowUrlImport(false);
      }
    } catch (error) {
      if (error instanceof DOMException && error.name === 'AbortError') return;
      setCardUrlError(error instanceof Error ? error.message : '从链接导入角色卡失败，请检查直链是否有效。');
    } finally {
      if (urlImportControllerRef.current === controller) urlImportControllerRef.current = null;
      setIsImporting(false);
    }
  };

  const handleImportPastedJson = async () => {
    const raw = pastedJsonText.trim();
    if (!raw) {
      setJsonPasteError('请先粘贴角色卡、世界书、正则或预设 JSON 内容。');
      return;
    }
    setJsonPasteError(null);
    setIsImporting(true);
    try {
      // 兼容直接从聊天/论坛复制的 ```json ... ``` 代码块或前后附带文字的 JSON
      let candidate = raw.replace(/^\uFEFF/, '');
      const fenceMatch = candidate.match(/```(?:json)?\s*([\s\S]*?)```/i);
      if (fenceMatch?.[1]) candidate = fenceMatch[1].trim();
      const firstObj = candidate.indexOf('{');
      const firstArr = candidate.indexOf('[');
      if (firstArr >= 0 && (firstObj < 0 || firstArr < firstObj)) {
        const lastArr = candidate.lastIndexOf(']');
        if (lastArr > firstArr) candidate = candidate.slice(firstArr, lastArr + 1);
      } else if (firstObj >= 0) {
        const lastObj = candidate.lastIndexOf('}');
        if (lastObj > firstObj) candidate = candidate.slice(firstObj, lastObj + 1);
      }

      const newCard = TavernCardParser.parseJsonCard(candidate);
      if (newCard) {
        const ok = await commitImportedCard(newCard);
        if (ok) {
          setPastedJsonText('');
          setShowJsonPaste(false);
        }
        return;
      }

      let parsedObj: unknown = null;
      try {
        parsedObj = JSON.parse(candidate);
      } catch {
        parsedObj = null;
      }

      if (parsedObj) {
        if (
          typeof parsedObj === 'object'
          && !Array.isArray(parsedObj)
          && (parsedObj as Record<string, unknown>).format === 'yiciyuan_tavern_cards_bundle_v1'
          && Array.isArray((parsedObj as Record<string, unknown>).cards)
        ) {
          const bundleItems = ((parsedObj as Record<string, unknown>).cards as unknown[])
            .map((entry) => TavernCardParser.parseJsonCard(JSON.stringify(entry)))
            .filter((c): c is TavernCharacterCard => Boolean(c));
          if (bundleItems.length > 0) {
            let count = 0;
            for (const c of bundleItems) {
              if (await commitImportedCard(c, [], { silentNotice: bundleItems.length > 1, skipDuplicatePrompt: bundleItems.length > 2 })) {
                count += 1;
              }
            }
            if (count > 0) {
              if (bundleItems.length > 1) showNotice(`已从合集导入 ${count} 张角色卡`);
              setPastedJsonText('');
              setShowJsonPaste(false);
              return;
            }
          }
        }
        const plugin = parsePixelTavernPluginJson(parsedObj);
        if (plugin) {
          const stats = applyCompanionResources({ pixelPlugins: [plugin] });
          showNotice(`已导入像素酒馆插件【${plugin.name}】（快捷指令 ${stats.pluginActionCount} 个${stats.pluginBookEntries ? ` · 提示词条目 ${stats.pluginBookEntries} 条` : ''}）`);
          setPastedJsonText('');
          setShowJsonPaste(false);
          return;
        }

        const isRegexPayload = Array.isArray(parsedObj)
          ? parsedObj.length > 0 && parsedObj.every((item) => Boolean(item && typeof item === 'object' && typeof (item as Record<string, unknown>).findRegex === 'string'))
          : Boolean(typeof parsedObj === 'object' && typeof (parsedObj as Record<string, unknown>).findRegex === 'string');
        if (isRegexPayload) {
          const scripts = importStRegexScripts(parsedObj);
          if (scripts.length > 0) {
            applyCompanionResources({ regexScripts: scripts });
            showNotice(`检测到 SillyTavern 正则脚本，已导入全局正则库（${scripts.length} 条）`);
            setPastedJsonText('');
            setShowJsonPaste(false);
            return;
          }
        }

        if (typeof parsedObj === 'object' && !Array.isArray(parsedObj)) {
          const rec = parsedObj as Record<string, unknown>;
          if (Array.isArray(rec.prompts) || Array.isArray(rec.promptTemplate) || Array.isArray(rec.presets)) {
            const stats = applyCompanionResources({ presetJsons: [{ name: String(rec.name || '粘贴预设'), jsonText: candidate }] });
            if (stats.presetCount > 0) {
              showNotice(`检测到预设 JSON，已导入至「破限与编排」预设库（${stats.presetCount} 套）`);
              setPastedJsonText('');
              setShowJsonPaste(false);
              return;
            }
          }
        }

        const standaloneBooks = importTavernWorldbooks(parsedObj);
        if (standaloneBooks.length > 0) {
          const result = importAndBindWorldbooksToCard(standaloneBooks);
          setWorldbooks(loadTavernWorldbooks());
          const totalEntries = result.added.reduce((sum, item) => sum + item.entries.length, 0);
          if (result.added.length > 0) {
            showNotice(`检测到独立世界书 JSON，已导入「世界书」页（${result.added.length} 本，共 ${totalEntries} 条）`);
            setPastedJsonText('');
            setShowJsonPaste(false);
            return;
          }
        }
      }

      setJsonPasteError('未能识别有效的 JSON（支持 SillyTavern / 像素酒馆角色卡、独立世界书、ST 正则、破限预设与像素声明式插件）。');
    } catch (err) {
      setJsonPasteError(err instanceof Error ? `解析失败：${err.message}` : 'JSON 格式无效，请检查括号与引号。');
    } finally {
      setIsImporting(false);
    }
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []);
    if (files.length === 0) return;

    setIsImporting(true);
    try {
      const parsedCards: Array<{ card: TavernCharacterCard; bundleBooks: TavernWorldbook[] }> = [];
      const companionBooks: TavernWorldbook[] = [];
      const companionRegex: SillyTavernRegexScript[] = [];
      const companionPresets: Array<{ name: string; jsonText: string }> = [];
      const companionPlugins: PixelTavernPluginBundle[] = [];
      let risumImportedCount = 0;

      for (const file of files) {
        const lowerName = file.name.toLocaleLowerCase();
        if (lowerName.endsWith('.charx')) {
          const parsed = await TavernCardParser.parseCharxCard(file);
          if (parsed) parsedCards.push({ card: parsed, bundleBooks: [] });
        } else if (lowerName.endsWith('.byaf')) {
          const parsed = await TavernCardParser.parseByafCard(file);
          if (parsed) parsedCards.push({ card: parsed, bundleBooks: [] });
        } else if (lowerName.endsWith('.risum')) {
          const mod = await TavernCardParser.parseRisumModule(file);
          if (mod && (mod.worldbookEntries.length > 0 || mod.regexScripts.length > 0)) {
            if (mod.worldbookEntries.length > 0) {
              const curBooks = loadTavernWorldbooks();
              const wb = createTavernWorldbook(mod.name);
              wb.entries = mod.worldbookEntries.map((e, idx) => ({
                id: e.id || `risu_${idx}`,
                name: e.name || e.keywords[0] || `条目 ${idx + 1}`,
                keywords: e.keywords || [],
                secondaryKeywords: e.secondaryKeywords || [],
                content: e.content,
                enabled: e.enabled !== false,
                constant: e.constant === true,
                priority: e.priority ?? 100,
                caseSensitive: Boolean(e.caseSensitive),
                useRegex: Boolean(e.useRegex),
              }));
              saveTavernWorldbooks([wb, ...curBooks]);
            }
            if (mod.regexScripts.length > 0) {
              const existingRx = loadGlobalStRegexScripts();
              const importedRx = importStRegexScripts(mod.regexScripts);
              saveGlobalStRegexScripts([...existingRx, ...importedRx]);
            }
            risumImportedCount += 1;
            setWorldbooks(loadTavernWorldbooks());
            showNotice(`已导入 RisuAI 模块「${mod.name}」（世界书 ${mod.worldbookEntries.length} 条、正则 ${mod.regexScripts.length} 条）`);
          }
        } else if (lowerName.endsWith('.zip') || file.type === 'application/zip' || file.type === 'application/x-zip-compressed') {
          const bundle = await TavernCardParser.parseZipCardBundle(file);
          if (bundle.cards.length > 0) {
            bundle.cards.forEach((c, idx) => {
              parsedCards.push({ card: c, bundleBooks: idx === 0 ? bundle.extraWorldbooks : [] });
            });
          } else if (bundle.extraWorldbooks.length > 0) {
            companionBooks.push(...bundle.extraWorldbooks);
          }
          if (bundle.extraRegexScripts.length > 0) companionRegex.push(...bundle.extraRegexScripts);
          if (bundle.extraPresetJsons.length > 0) companionPresets.push(...bundle.extraPresetJsons);
          if (bundle.pixelPlugins.length > 0) companionPlugins.push(...bundle.pixelPlugins);
        } else if (lowerName.endsWith('.png') || file.type === 'image/png') {
          const parsed = await TavernCardParser.parsePngCard(file);
          if (parsed) parsedCards.push({ card: parsed, bundleBooks: [] });
        } else if (lowerName.endsWith('.json') || lowerName.endsWith('.txt') || file.type === 'application/json' || file.type === 'text/plain') {
          const text = (await file.text()).replace(/^\uFEFF/, '');
          const parsedCard = TavernCardParser.parseJsonCard(text);
          if (parsedCard) {
            parsedCards.push({ card: parsedCard, bundleBooks: [] });
          } else {
            try {
              const parsedObj = JSON.parse(text);
              if (
                parsedObj && typeof parsedObj === 'object' && !Array.isArray(parsedObj)
                && (parsedObj as Record<string, unknown>).format === 'yiciyuan_tavern_cards_bundle_v1'
                && Array.isArray((parsedObj as Record<string, unknown>).cards)
              ) {
                for (const entry of (parsedObj as Record<string, unknown>).cards as unknown[]) {
                  const cardInBundle = TavernCardParser.parseJsonCard(JSON.stringify(entry));
                  if (cardInBundle) parsedCards.push({ card: cardInBundle, bundleBooks: [] });
                }
                continue;
              }
              const plugin = parsePixelTavernPluginJson(parsedObj);
              if (plugin) {
                companionPlugins.push(plugin);
              } else if (
                (Array.isArray(parsedObj) && parsedObj.length > 0 && parsedObj.every((item) => Boolean(item && typeof item === 'object' && typeof (item as Record<string, unknown>).findRegex === 'string')))
                || (parsedObj && typeof parsedObj === 'object' && !Array.isArray(parsedObj) && typeof (parsedObj as Record<string, unknown>).findRegex === 'string')
              ) {
                companionRegex.push(...importStRegexScripts(parsedObj));
              } else if (
                parsedObj && typeof parsedObj === 'object' && !Array.isArray(parsedObj)
                && (Array.isArray((parsedObj as Record<string, unknown>).prompts)
                  || Array.isArray((parsedObj as Record<string, unknown>).promptTemplate)
                  || Array.isArray((parsedObj as Record<string, unknown>).presets))
              ) {
                companionPresets.push({ name: file.name.replace(/\.json$/i, ''), jsonText: text });
              } else {
                const books = importTavernWorldbooks(parsedObj);
                if (books.length > 0) companionBooks.push(...books);
              }
            } catch {
              // 非 JSON 文本忽略，最终统一提示
            }
          }
        }
      }

      if (parsedCards.length > 0) {
        let importedCount = 0;
        let totalWorldbookEntries = 0;
        // 单卡导入时，若同批附带 ST 正则直接挂到该卡上；多卡导入则写入全局正则库
        if (parsedCards.length === 1 && companionRegex.length > 0) {
          const existing = parsedCards[0].card.regexScripts || [];
          parsedCards[0].card.regexScripts = [...existing, ...companionRegex.map((s) => ({ ...s, cardId: parsedCards[0].card.id }))];
        }
        for (let idx = 0; idx < parsedCards.length; idx += 1) {
          const item = parsedCards[idx];
          const extraForCard = idx === 0
            ? [...item.bundleBooks, ...companionBooks]
            : item.bundleBooks;
          const ok = await commitImportedCard(item.card, extraForCard, {
            silentNotice: parsedCards.length > 1,
            skipDuplicatePrompt: parsedCards.length > 2,
          });
          if (ok) {
            importedCount += 1;
            totalWorldbookEntries += (item.card.worldBookEntries?.length || 0)
              + extraForCard.reduce((sum, b) => sum + b.entries.length, 0);
          }
        }
        if (importedCount > 0) {
          const companionStats = applyCompanionResources({
            regexScripts: parsedCards.length > 1 ? companionRegex : [],
            presetJsons: companionPresets,
            pixelPlugins: companionPlugins,
            cardId: parsedCards.length === 1 ? parsedCards[0].card.id : undefined,
          });
          if (parsedCards.length > 1) {
            const extras: string[] = [];
            if (totalWorldbookEntries > 0) extras.push(`同步世界书 ${totalWorldbookEntries} 条`);
            if (companionStats.presetCount > 0) extras.push(`预设 ${companionStats.presetCount} 套`);
            if (companionStats.regexCount > 0) extras.push(`正则 ${companionStats.regexCount} 条`);
            if (companionStats.pluginActionCount > 0) extras.push(`插件指令 ${companionStats.pluginActionCount} 个`);
            showNotice(`批量导入成功：共 ${importedCount} 张角色卡${extras.length ? `（${extras.join(' · ')}）` : ''}`);
          } else if (
            parsedCards.length === 1
            && (companionStats.presetCount > 0 || companionStats.pluginActionCount > 0)
          ) {
            showNotice(`已连带导入随包预设 ${companionStats.presetCount} 套、插件指令 ${companionStats.pluginActionCount} 个`);
          }
        }
      } else if (companionBooks.length > 0 || companionRegex.length > 0 || companionPresets.length > 0 || companionPlugins.length > 0) {
        let addedBooks = 0;
        let totalEntries = 0;
        if (companionBooks.length > 0) {
          const result = importAndBindWorldbooksToCard(companionBooks);
          setWorldbooks(loadTavernWorldbooks());
          addedBooks = result.added.length;
          totalEntries = result.added.reduce((sum, item) => sum + item.entries.length, 0);
        }
        const stats = applyCompanionResources({
          regexScripts: companionRegex,
          presetJsons: companionPresets,
          pixelPlugins: companionPlugins,
        });
        const parts: string[] = [];
        if (addedBooks > 0) parts.push(`世界书 ${addedBooks} 本(${totalEntries} 条)`);
        if (stats.regexCount > 0) parts.push(`ST 正则 ${stats.regexCount} 条`);
        if (stats.presetCount > 0) parts.push(`破限/模型预设 ${stats.presetCount} 套`);
        if (stats.pluginActionCount > 0 || stats.pluginBookEntries > 0) parts.push(`像素插件(${stats.pluginActionCount} 指令)`);
        if (parts.length > 0) {
          showNotice(`已自动识别并导入：${parts.join(' · ')}`);
        } else {
          alert('存储空间或条目数量已达上限，请先清理部分项目后再导入。');
        }
      } else if (risumImportedCount === 0) {
        alert('未能解析该文件，请确保是标准的 SillyTavern / 像素酒馆 PNG / JSON / CHARX / ZIP 角色包、世界书、正则或预设 JSON。');
      }
    } catch (err) {
      console.error(err);
      alert('导入出错，请重试。');
    } finally {
      setIsImporting(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  return (
    <div className="space-y-4">
      {actionNotice && (
        <div className="fixed top-[calc(max(3.75rem,env(safe-area-inset-top)+3rem))] left-1/2 -translate-x-1/2 z-[140] max-w-[90vw] flex items-center gap-2 rounded-2xl border border-emerald-200 bg-white/95 backdrop-blur-md px-4 py-2.5 text-xs font-bold text-emerald-800 shadow-xl shadow-emerald-500/10 pointer-events-none transition-all">
          <Check className="h-4 w-4 text-emerald-600 shrink-0" />
          <span className="truncate">{actionNotice}</span>
        </div>
      )}
      {/* 顶部导入与说明横幅 (Apple Liquid Card，移动端全宽 2x2 按钮网格，绝不裁切) */}
      <section className="liquid-card relative overflow-hidden p-4 space-y-3">
        <div className="flex items-center gap-3 min-w-0">
          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl border border-white/90 bg-pink-50/80 text-2xl shadow-xs">
            🎴
          </div>
          <div className="min-w-0 flex-1">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-xs font-black text-slate-800 flex items-center gap-1.5">
                <span>本地角色卡工坊</span>
              </h3>
              <div className="flex shrink-0 items-center gap-1">
                <button
                  type="button"
                  data-open-card-cleanup="true"
                  onClick={() => setShowCardCleanupDrawer((v) => !v)}
                  className={`shrink-0 rounded-xl border px-2 py-0.5 text-[9.5px] font-black active:scale-95 transition ${
                    showCardCleanupDrawer
                      ? 'border-teal-500 bg-teal-600 text-white'
                      : 'border-teal-200 bg-teal-50/80 text-teal-700 hover:bg-teal-100'
                  }`}
                >
                  🧹 大扫除
                </button>
                <button
                  type="button"
                  data-open-lifetime-stats="true"
                  onClick={() => setShowLifetimeStatsModal(true)}
                  className="shrink-0 rounded-xl border border-pink-200 bg-pink-50/80 px-2 py-0.5 text-[9.5px] font-black text-pink-700 hover:bg-pink-100 active:scale-95 transition"
                >
                  📊 生涯统计
                </button>
              </div>
            </div>
            <p className="mt-0.5 text-[10px] leading-relaxed text-slate-500">
              兼容 SillyTavern V2/V3 PNG / JSON / .charx / .zip 角色包；内置世界书自动同步，支持多选附带世界书一起导入
            </p>
          </div>
        </div>

        {showCardCleanupDrawer && (
          <Suspense fallback={<div className="rounded-2xl border border-teal-200 bg-teal-50/40 p-3 text-center text-[10px] text-slate-400">正在加载角色库大扫除工具…</div>}>
            <TavernCardCleanupDrawer
              cards={cards}
              tagStyles={tagStyles}
              onTagStylesChange={setTagStyles}
              onDeleteDuplicateCard={(dupCard) => {
                if (bulkWriteRef.current || !window.confirm('确定删除疑似重复角色卡「' + dupCard.name + '」？')) return;
                void withBulkCardWrite(async () => {
                  if (!await store.deleteCardAsync(dupCard.id)) { showNotice('未能确认删卡，保留原聊天与存档'); return; }
                  const nextActive = store.getActiveCard();
                  setCards([...store.getCards()]);
                  setActiveCardId(nextActive.id);
                  onSelectCard(nextActive);
                  showNotice('🗑️ 已清理重复角色卡「' + dupCard.name + '」');
                });
              }}
              onClose={() => setShowCardCleanupDrawer(false)}
              onNotice={showNotice}
            />
          </Suspense>
        )}

        <input
          type="file"
          ref={fileInputRef}
          multiple
          accept=".png,.json,.charx,.byaf,.risum,.zip,.txt,image/png,application/json,application/zip,text/plain"
          onChange={handleFileChange}
          className="hidden"
        />

        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={handleCreateNewCard}
            className="px-3 py-2.5 rounded-2xl bg-gradient-to-r from-pink-500 to-rose-500 hover:from-pink-600 hover:to-rose-600 text-white text-[11.5px] font-black shadow-sm shadow-pink-500/20 flex items-center justify-center gap-1.5 active:scale-95 transition-all"
          >
            <Plus className="w-3.5 h-3.5 shrink-0" />
            <span>手动添加角色</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setShowAiWriter((current) => !current);
              setWriterError(null);
            }}
            className="px-3 py-2.5 rounded-2xl border border-pink-200 bg-pink-50/80 hover:bg-pink-100 text-pink-700 text-[11.5px] font-bold shadow-xs flex items-center justify-center gap-1.5 active:scale-95 transition-all"
          >
            <WandSparkles className="w-3.5 h-3.5 shrink-0" />
            <span>AI 全自动写卡</span>
          </button>
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            disabled={isImporting}
            className="px-3 py-2.5 rounded-2xl border border-pink-200 bg-white/95 hover:bg-pink-50/80 text-pink-700 text-[11.5px] font-bold shadow-xs flex items-center justify-center gap-1.5 active:scale-95 transition-all disabled:opacity-50"
          >
            <Upload className="w-3.5 h-3.5 shrink-0" />
            <span>{isImporting ? '解析中...' : '导入文件'}</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setShowJsonPaste((current) => !current);
              setShowUrlImport(false);
              setJsonPasteError(null);
            }}
            disabled={isImporting}
            className={`px-3 py-2.5 rounded-2xl border text-[11.5px] font-bold shadow-xs flex items-center justify-center gap-1.5 active:scale-95 transition-all disabled:opacity-50 ${
              showJsonPaste
                ? 'border-indigo-400 bg-indigo-600 text-white'
                : 'border-indigo-200 bg-indigo-50/80 hover:bg-indigo-100 text-indigo-700'
            }`}
          >
            <ClipboardPaste className="w-3.5 h-3.5 shrink-0" />
            <span>粘贴 JSON 导入</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setShowUrlImport((current) => !current);
              setShowJsonPaste(false);
              setCardUrlError(null);
            }}
            disabled={isImporting}
            className={`px-3 py-2.5 rounded-2xl border text-[11.5px] font-bold shadow-xs flex items-center justify-center gap-1.5 active:scale-95 transition-all disabled:opacity-50 ${
              showUrlImport
                ? 'border-sky-400 bg-sky-600 text-white'
                : 'border-sky-200 bg-sky-50/80 hover:bg-sky-100 text-sky-700'
            }`}
          >
            <Link2 className="w-3.5 h-3.5 shrink-0" />
            <span>URL 导入</span>
          </button>
        </div>
      </section>

      {(showUrlImport || showJsonPaste || showAiWriter) && (
        <Suspense fallback={<div className="rounded-3xl border border-pink-100 bg-white/80 p-4 text-center text-xs text-slate-400">正在加载导入与写卡面板…</div>}>
          <TavernCardImportPanels
            showUrlImport={showUrlImport}
            setShowUrlImport={setShowUrlImport}
            cardUrlInput={cardUrlInput}
            setCardUrlInput={setCardUrlInput}
            cardUrlError={cardUrlError}
            setCardUrlError={setCardUrlError}
            isImporting={isImporting}
            handleImportCardFromUrl={handleImportCardFromUrl}
            showJsonPaste={showJsonPaste}
            setShowJsonPaste={setShowJsonPaste}
            pastedJsonText={pastedJsonText}
            setPastedJsonText={setPastedJsonText}
            jsonPasteError={jsonPasteError}
            setJsonPasteError={setJsonPasteError}
            handleImportPastedJson={handleImportPastedJson}
            showAiWriter={showAiWriter}
            setShowAiWriter={setShowAiWriter}
            aiBrief={aiBrief}
            setAiBrief={setAiBrief}
            isGenerating={isGenerating}
            writerError={writerError}
            generatedCard={generatedCard}
            handleGenerateCard={handleGenerateCard}
            updateGeneratedCard={updateGeneratedCard}
            handleExportCard={handleExportCard}
            handleSaveGeneratedCard={handleSaveGeneratedCard}
          />
        </Suspense>
      )}

      {editingCard && typeof document !== 'undefined' && createPortal(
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
                    setEditingCard(forked);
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
                      {studioLockOptions.connProfiles.map((p) => (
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
                      {studioLockOptions.jbPresets.map((p) => (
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
                            <input
                              type="text"
                              value={(entry.personaFilter?.names || []).join(', ')}
                              onChange={(event) => {
                                const names = event.target.value.split(/[,，]/).map((s) => s.trim()).filter(Boolean);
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
            <button type="button" onClick={() => void TTSManager.getInstance().speak(`你好，我是${editingCard.name}，这是我的角色语音试听。`, resolveTavernVoiceConfig(editingCard.voiceSettings, safetyConfig.ttsEngine), undefined, undefined, undefined, undefined, { force: true }).catch((err) => console.warn('TTS preview error:', err))} className="flex w-full items-center justify-center gap-1.5 rounded-xl border border-pink-200 bg-pink-50/70 py-2.5 text-[10px] font-black text-pink-700 hover:bg-pink-100 transition active:scale-95"><Volume2 className="h-3.5 w-3.5" />试听当前实际音色</button>

            {/* 单聊角色专属通道覆盖：连接方案 / 破甲预设 / 自定义 TTS 音色 */}
            {(() => {
              const cardOverride: TavernCardOverride = getTavernCardOverride(editingCard.id) || {};
              const savedProfiles = loadTavernConnectionProfiles();
              const jbPresets = loadTavernJailbreakConfig().presets;
              const patchOverride = (patch: Partial<TavernCardOverride>) => {
                saveTavernCardOverride(editingCard.id, { ...cardOverride, ...patch });
                setCards([...store.getCards()]);
                showNotice('角色专属模型/预设/音色覆盖已保存');
              };
              return (
                <div className="space-y-2 rounded-2xl border border-indigo-100 bg-indigo-50/40 p-3">
                  <div>
                    <p className="text-[10.5px] font-black text-indigo-900">⚡ 单聊专属联动覆盖（切卡自动生效，不改全局）</p>
                    <p className="text-[8.5px] text-slate-500">可为本角色单独绑定模型连接方案、破甲预设及自定义 TTS 音色 ID。</p>
                  </div>
                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                    <label className="block text-[9.5px] font-bold text-slate-700">
                      专属模型连接方案
                      <select
                        value={cardOverride.profileId || ''}
                        onChange={(e) => patchOverride({ profileId: e.target.value || undefined })}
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
                        value={cardOverride.presetId || ''}
                        onChange={(e) => patchOverride({ presetId: e.target.value || undefined })}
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
                      value={cardOverride.customTtsVoiceId || ''}
                      onChange={(e) => patchOverride({ customTtsVoiceId: e.target.value || undefined })}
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
                        value={cardOverride.negativePrompt || ''}
                        onChange={(e) => patchOverride({ negativePrompt: e.target.value || undefined })}
                        placeholder="如：不要跳出人设、不要使用现代网络梗"
                        className="mt-1 w-full rounded-xl border border-indigo-200 bg-white px-2.5 py-1.5 text-[10px]"
                      />
                    </label>
                  </div>
                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                    <label className="block text-[9.5px] font-bold text-slate-700">
                      GPT-SoVITS 参考音频路径（可选）
                      <input
                        value={cardOverride.customTtsRefAudioPath || ''}
                        onChange={(e) => patchOverride({ customTtsRefAudioPath: e.target.value || undefined })}
                        placeholder="如 ref/char.wav"
                        className="mt-1 w-full rounded-xl border border-indigo-200 bg-white px-2.5 py-1.5 font-mono text-[10px]"
                      />
                    </label>
                    <label className="block text-[9.5px] font-bold text-slate-700">
                      GPT-SoVITS 参考台词（可选）
                      <input
                        value={cardOverride.customTtsPromptText || ''}
                        onChange={(e) => patchOverride({ customTtsPromptText: e.target.value || undefined })}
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
                  <input
                    value={(script.trimStrings || []).join(' | ')}
                    onChange={(e) => {
                      const next = [...(editingCard.regexScripts || [])];
                      next[idx] = { ...script, trimStrings: e.target.value ? e.target.value.split(/\s*\|\s*/).filter(Boolean) : [] };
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
      )}

      {/* 角色卡展厅列表 */}
      <section className="space-y-3">
        <div className="flex items-center justify-between px-1">
          <span className="text-xs font-black text-slate-800">
            酒馆名录 ({filteredCards.length}/{cards.length})
          </span>
          <span className="text-[10px] text-pink-600 font-mono">
            导入卡默认关闭硬件联动
          </span>
        </div>

        {/* Wave 51: 合并后的唯一「最近对话 & 快速续聊」折叠条（无双条重复） */}
        {(() => {
          const fallbackRecentCards = recentChatItems.length === 0
            ? [...cards]
                .filter((c) => Boolean(c.lastChattedAt) || Boolean(c.pinned))
                .sort((a, b) => (b.lastChattedAt || 0) - (a.lastChattedAt || 0))
                .slice(0, 8)
            : [];
          if (recentChatItems.length === 0 && fallbackRecentCards.length < 2) return null;
          return (
            <div className="rounded-2xl border border-pink-100/90 bg-white/90 px-3 py-2.5 shadow-xs space-y-2" data-testid="tavern-unified-recent-strip">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5">
                  <span className="text-[10px] font-black text-pink-700">📌 最近对话 &amp; 快速续聊</span>
                  <span className="rounded-full bg-pink-50 px-1.5 py-0.5 font-mono text-[8.5px] font-bold text-pink-600">
                    {recentChatItems.length > 0 ? recentChatItems.length : fallbackRecentCards.length}
                  </span>
                </div>
                {recentChatItems.length > 3 && (
                  <button
                    type="button"
                    onClick={() => setRecentChatsExpanded((v) => !v)}
                    className="text-[9px] font-bold text-slate-500 hover:text-pink-600"
                  >
                    {recentChatsExpanded ? '收起' : `展开全部 (${recentChatItems.length})`}
                  </button>
                )}
              </div>
              {recentChatItems.length > 0 ? (
                <div className="space-y-1.5">
                  {(recentChatsExpanded ? recentChatItems : recentChatItems.slice(0, 3)).map((item) => {
                    const targetCard = cards.find((c) => c.id === item.cardId);
                    if (!targetCard) return null;
                    return (
                      <div
                        key={item.cardId}
                        className={`flex items-center gap-2 rounded-xl border px-2.5 py-1.5 transition ${
                          item.pinned
                            ? 'border-amber-200/90 bg-amber-50/45'
                            : 'border-pink-100/80 bg-pink-50/30 hover:border-pink-200 hover:bg-pink-50/60'
                        }`}
                      >
                        <button
                          type="button"
                          onClick={() => onSelectCardAndChat(targetCard)}
                          className="flex min-w-0 flex-1 items-center gap-2 text-left active:scale-[0.99]"
                        >
                          <span className="flex h-8 w-8 shrink-0 items-center justify-center overflow-hidden rounded-xl border border-white bg-white text-base shadow-2xs">
                            <TavernAvatar avatar={item.avatar} name={item.cardName} />
                          </span>
                          <span className="min-w-0 flex-1">
                            <span className="flex items-center gap-1.5">
                              <span className="truncate text-[11px] font-black text-slate-800">{item.cardName}</span>
                              {item.pinned && (
                                <span className="shrink-0 rounded bg-amber-100 px-1 py-0.2 text-[8px] font-black text-amber-800">置顶</span>
                              )}
                              <span className="shrink-0 font-mono text-[8.5px] text-slate-400">
                                {item.messageCount}条 · {formatRelativeChatTime(item.lastTimestamp)}
                              </span>
                            </span>
                            <span className="mt-0.5 block truncate text-[9.5px] text-slate-500">
                              {item.lastMessageRole === 'user' ? '我：' : ''}{item.lastMessagePreview}
                            </span>
                          </span>
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            const res = togglePinnedTavernChatCard(item.cardId, store.hasHydratedCards() ? store.getCards().map((card) => card.id) : undefined);
                            setPinVersion((version) => version + 1);
                            showNotice(res.error || (res.pinned ? `📌 已置顶「${item.cardName}」会话` : `已取消置顶「${item.cardName}」`));
                          }}
                          title={item.pinned ? '取消置顶会话' : '置顶会话'}
                          className={`shrink-0 rounded-lg border px-2 py-1 text-[9px] font-bold transition ${
                            item.pinned
                              ? 'border-amber-300 bg-amber-100 text-amber-800'
                              : 'border-slate-200 bg-white text-slate-500 hover:border-amber-300 hover:text-amber-700'
                          }`}
                        >
                          {item.pinned ? '已顶' : '置顶'}
                        </button>
                      </div>
                    );
                  })}
                </div>
              ) : (
                <div className="flex gap-1.5 overflow-x-auto pb-0.5 scrollbar-none">
                  {fallbackRecentCards.map((rc) => (
                    <button
                      key={rc.id}
                      type="button"
                      onClick={() => onSelectCardAndChat(rc)}
                      className="flex shrink-0 items-center gap-1.5 rounded-full border border-pink-100 bg-pink-50/50 py-1 pl-1 pr-2.5 text-[10px] font-bold text-slate-700 transition hover:border-pink-300 hover:bg-pink-100/70 active:scale-95"
                    >
                      <span className="flex h-5 w-5 items-center justify-center overflow-hidden rounded-full bg-white text-xs shadow-2xs">
                        <TavernAvatar avatar={rc.avatar} name={rc.name} />
                      </span>
                      <span className="max-w-[76px] truncate">{rc.nickname || rc.name}</span>
                    </button>
                  ))}
                </div>
              )}
            </div>
          );
        })()}

        {/* 搜索 / 排序 / 标签筛选工具栏 */}
        <div className="space-y-2 rounded-2xl border border-pink-100/90 bg-white/85 p-3 shadow-xs">
          <div className="flex flex-wrap items-center gap-2 sm:flex-nowrap">
            <div className="relative min-w-[160px] flex-1">
              <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
              <input
                value={cardQuery}
                onChange={(e) => setCardQuery(e.target.value)}
                placeholder="搜索角色名、标签、简介或作者..."
                className="w-full rounded-xl border border-pink-100 bg-slate-50/70 py-1.5 pl-8 pr-3 text-[11px] text-slate-700 outline-none focus:border-pink-300 focus:bg-white"
              />
            </div>
            <div className="flex w-full items-center gap-1.5 sm:w-auto sm:shrink-0">
              <select
                value={sortMode}
                onChange={(e) => setSortMode(e.target.value as 'pinned_recent' | 'rating_desc' | 'created_desc' | 'tokens_desc' | 'name' | 'default')}
                aria-label="角色卡排序方式"
                className="min-w-0 flex-1 rounded-xl border border-pink-100 bg-white px-2.5 py-1.5 text-[10px] font-bold text-slate-700 outline-none focus:border-pink-300 sm:flex-initial"
              >
                <option value="pinned_recent">置顶+最近聊天</option>
                <option value="rating_desc">⭐ 按星级降序</option>
                <option value="created_desc">📅 最新创建/导入</option>
                <option value="tokens_desc">按体量 (Token↓)</option>
                <option value="name">名称排序</option>
                <option value="default">默认顺序</option>
              </select>
              <div className="inline-flex shrink-0 items-center rounded-xl border border-pink-100 bg-slate-50/80 p-0.5" role="group" aria-label="视图密度切换" data-testid="tavern-card-density-toggle">
                {([
                  { id: 'detailed', label: '详卡' },
                  { id: 'gallery', label: '画廊' },
                  { id: 'compact', label: '紧凑' },
                ] as const).map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setCardViewDensity(opt.id)}
                    className={`rounded-lg px-2 py-1 text-[9.5px] font-bold transition ${
                      cardViewDensity === opt.id
                        ? 'bg-pink-500 text-white shadow-2xs'
                        : 'text-slate-500 hover:text-pink-700'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
              <button
                type="button"
                onClick={() => setShowGlobalSearchModal(true)}
                className="shrink-0 whitespace-nowrap rounded-xl border border-indigo-200 bg-indigo-50 px-2.5 py-1.5 text-[10px] font-black text-indigo-700 hover:bg-indigo-100 transition"
                title="跨全部角色卡与历史存档搜索对话内容"
              >
                🔍 搜全站对话
              </button>
              <button
                type="button"
                onClick={() => {
                  setBulkMode((prev) => !prev);
                  setBulkSelectedIds(new Set());
                }}
                className={`shrink-0 whitespace-nowrap rounded-xl border px-2.5 py-1.5 text-[10px] font-black transition ${
                  bulkMode
                    ? 'border-pink-500 bg-pink-500 text-white'
                    : 'border-pink-200 bg-pink-50 text-pink-700 hover:bg-pink-100'
                }`}
              >
                {bulkMode ? '退出批量' : '批量管理'}
              </button>
            </div>
          </div>
          {allCardTags.length > 0 && (
            <div className="space-y-1">
              <div className="flex flex-wrap gap-1.5">
                <button
                  type="button"
                  onClick={() => { setIncludedTags([]); setExcludedTags([]); setFilterUntaggedOnly(false); }}
                  className={`rounded-full px-2.5 py-0.5 text-[9px] font-bold transition ${
                    !filterUntaggedOnly && includedTags.length === 0 && excludedTags.length === 0
                      ? 'bg-pink-500 text-white'
                      : 'border border-pink-100 bg-pink-50/60 text-pink-700 hover:bg-pink-100'
                  }`}
                >
                  全部
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setFilterUntaggedOnly((prev) => {
                      const next = !prev;
                      if (next) {
                        setIncludedTags([]);
                        setExcludedTags([]);
                      }
                      return next;
                    });
                  }}
                  title="仅显示尚未打标签的角色卡 (ST Untagged)"
                  className={`rounded-full px-2.5 py-0.5 text-[9px] font-bold transition ${
                    filterUntaggedOnly
                      ? 'bg-amber-500 text-white'
                      : 'border border-amber-200 bg-amber-50/70 text-amber-800 hover:bg-amber-100'
                  }`}
                >
                  🏷️ 无标签
                </button>
                {includedTags.length >= 2 && !filterUntaggedOnly && (
                  <button
                    type="button"
                    onClick={() => setTagMatchMode((m) => (m === 'and' ? 'or' : 'and'))}
                    title="切换多标签包含逻辑：AND（同时拥有全部已选标签）或 OR（拥有任一已选标签）"
                    className="rounded-full border border-indigo-200 bg-indigo-50 px-2 py-0.5 text-[9px] font-black text-indigo-700 hover:bg-indigo-100"
                  >
                    {tagMatchMode === 'and' ? '逻辑: 全部满足 (AND)' : '逻辑: 任一满足 (OR)'}
                  </button>
                )}
                {allCardTags.map((tag) => {
                  const isInc = !filterUntaggedOnly && includedTags.includes(tag);
                  const isExc = !filterUntaggedOnly && excludedTags.includes(tag);
                  return (
                    <button
                      key={tag}
                      type="button"
                      onClick={() => {
                        if (filterUntaggedOnly) setFilterUntaggedOnly(false);
                        cycleTagFilter(tag);
                      }}
                      title="点1次包含 (+)，点2次排除 (-)，点3次取消"
                      className={`rounded-full px-2.5 py-0.5 text-[9px] font-bold transition ${
                        isInc
                          ? 'bg-pink-500 text-white'
                          : isExc
                            ? 'bg-rose-100 text-rose-700 line-through border border-rose-300'
                            : 'border border-slate-200 bg-white text-slate-600 hover:border-pink-200 hover:text-pink-700'
                      }`}
                    >
                      {isInc ? `+${tag}` : isExc ? `-${tag}` : tag}
                    </button>
                  );
                })}
              </div>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-[8.5px] text-slate-400">多标签组合：点1次包含(+)、点2次排除(-)、点3次清除</p>
                <div className="flex items-center gap-1.5">
                  {trashedCards.length > 0 && (
                    <button
                      type="button"
                      onClick={() => setShowCardTrash((v) => !v)}
                      className={`inline-flex items-center gap-1 rounded-lg border px-2 py-0.5 text-[9px] font-bold transition ${
                        showCardTrash
                          ? 'border-rose-400 bg-rose-500 text-white'
                          : 'border-rose-200 bg-rose-50 text-rose-700 hover:bg-rose-100'
                      }`}
                    >
                      <Trash2 className="h-3 w-3" />
                      回收站 ({trashedCards.length})
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setShowTagManager((v) => !v)}
                    className={`inline-flex items-center gap-1 rounded-lg border px-2 py-0.5 text-[9px] font-bold transition ${
                      showTagManager
                        ? 'border-violet-400 bg-violet-500 text-white'
                        : 'border-violet-200 bg-violet-50 text-violet-700 hover:bg-violet-100'
                    }`}
                  >
                    <Tags className="h-3 w-3" />
                    {showTagManager ? '收起标签管理' : '管理标签'}
                  </button>
                </div>
              </div>
              {showCardTrash && trashedCards.length > 0 && (
                <div data-card-trash-drawer="true" className="space-y-2 rounded-2xl border border-rose-200 bg-rose-50/45 p-3">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[10px] font-black text-rose-900">🗑️ 角色卡回收站（近 {trashedCards.length} 张 · 只恢复卡片设定）</span>
                    <button
                      type="button"
                      onClick={() => {
                        if (!window.confirm('确定彻底清空角色卡回收站吗？清空后无法再恢复。')) return;
                        const remaining = clearTavernCardTrash();
                        setTrashedCards(remaining);
                        if (remaining.length) { showNotice('回收站清空失败，已保留条目'); return; }
                        setShowCardTrash(false);
                        showNotice('已清空角色卡回收站');
                      }}
                      className="rounded-lg border border-rose-200 bg-white px-2 py-0.5 text-[9px] font-bold text-rose-600 hover:bg-rose-100"
                    >
                      清空回收站
                    </button>
                  </div>
                  <div className="max-h-48 space-y-1.5 overflow-y-auto">
                    {trashedCards.map((entry) => (
                      <div key={entry.trashId} className="flex items-center justify-between gap-2 rounded-xl border border-rose-100 bg-white px-2.5 py-1.5 text-[10px]">
                        <div className="min-w-0 flex-1">
                          <div className="truncate font-black text-slate-800">{entry.card.name}</div>
                          <div className="text-[8.5px] text-slate-400">
                            删除于 {new Date(entry.deletedAt).toLocaleString('zh-CN', { month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' })}
                          </div>
                        </div>
                        <div className="flex shrink-0 items-center gap-1">
                          <button
                            type="button"
                            onClick={async () => {
                              if (restoringTrashRef.current) return;
                              if (store.getCards().some((card) => card.id === entry.card.id)) {
                                showNotice('已有相同 ID 的角色卡，未覆盖，也未移除回收站条目');
                                return;
                              }
                              restoringTrashRef.current = true;
                              try {
                                const result = await restoreCardFromTavernTrash(entry.trashId, (card) => store.addCardAsync(card));
                                setTrashedCards(result.entries);
                                if (!result.ok) { showNotice('恢复未落盘，回收站条目已保留'); return; }
                                setCards(store.getCards());
                                if (!result.entries.length) setShowCardTrash(false);
                                showNotice(result.removed ? '已恢复角色卡设定' : '角色卡已恢复，但回收站条目未能清理');
                              } finally { restoringTrashRef.current = false; }
                            }}
                            className="rounded-lg bg-emerald-600 px-2 py-0.5 text-[9px] font-black text-white hover:bg-emerald-700"
                          >
                            ♻️ 恢复
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              if (typeof window !== 'undefined' && typeof window.confirm === 'function' && !window.confirm(`确定彻底删除回收站中的角色卡「${entry.card.name}」吗？删除后将无法恢复。`)) return;
                              const nextTrash = removeCardFromTavernTrash(entry.trashId);
                              setTrashedCards(nextTrash);
                              if (nextTrash.length === 0) setShowCardTrash(false);
                            }}
                            className="rounded-lg border border-slate-200 bg-white px-1.5 py-0.5 text-[9px] font-bold text-slate-500 hover:text-rose-600"
                          >
                            彻底删除
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}
              {showTagManager && (
                <Suspense fallback={<div className="rounded-xl border border-violet-200 bg-violet-50/40 p-2.5 text-center text-[10px] text-slate-400">正在加载标签管理器…</div>}>
                  <TavernCardTagManagerPanel
                    allCardTagEntries={allCardTagEntries}
                    tagStyles={tagStyles}
                    setTagStyles={setTagStyles}
                    editingTagSource={editingTagSource}
                    setEditingTagSource={setEditingTagSource}
                    editingTagTarget={editingTagTarget}
                    setEditingTagTarget={setEditingTagTarget}
                    handleApplyGlobalTagChange={handleApplyGlobalTagChange}
                    onClose={() => setShowTagManager(false)}
                    showNotice={showNotice}
                  />
                </Suspense>
              )}
            </div>
          )}
          {bulkMode && (
            <div className="space-y-2 rounded-xl border border-pink-200 bg-pink-50/60 p-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2 text-[10px]">
                <span className="font-black text-pink-800">已勾选 {bulkSelectedIds.size} / {filteredCards.length} 张角色卡</span>
                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => setBulkSelectedIds(new Set(filteredCards.map((c) => c.id)))}
                    className="rounded-lg border border-pink-200 bg-white px-2 py-0.5 font-bold text-pink-700"
                  >
                    全选当前
                  </button>
                  <button
                    type="button"
                    onClick={() => setBulkSelectedIds((prev) => new Set(filteredCards.filter((c) => !prev.has(c.id)).map((c) => c.id)))}
                    className="rounded-lg border border-pink-200 bg-white px-2 py-0.5 font-bold text-slate-600"
                  >
                    反选
                  </button>
                  <button
                    type="button"
                    disabled={bulkWriting || bulkSelectedIds.size === 0}
                    onClick={() => setBulkSelectedIds(new Set())}
                    className="rounded-lg border border-slate-200 bg-white px-2 py-0.5 font-bold text-slate-500 disabled:opacity-40"
                  >
                    清空
                  </button>
                  <button
                    type="button"
                    disabled={bulkWriting || bulkSelectedIds.size === 0}
                    onClick={() => {
                      const allPinned = store.getCards().filter((card) => bulkSelectedIds.has(card.id)).every((card) => card.pinned);
                      void runBulkCardPatch({ pinned: !allPinned }, allPinned ? '批量取消星标' : '批量星标');
                    }}
                    className="rounded-lg border border-amber-300 bg-amber-50 px-2 py-0.5 font-bold text-amber-800 disabled:opacity-40"
                  >
                    ⭐ 批量星标
                  </button>
                  <button
                    type="button"
                    disabled={bulkWriting || bulkSelectedIds.size === 0}
                    onClick={() => void runBulkCardPatch({ linkedWorldbookId: undefined }, '批量解绑专属世界书')}
                    className="rounded-lg border border-indigo-200 bg-indigo-50 px-2 py-0.5 font-bold text-indigo-700 disabled:opacity-40"
                    title="解除所选角色卡的专属世界书绑定（不会删除世界书）"
                  >
                    🧹 解绑世界书
                  </button>
                  <button
                    type="button"
                    disabled={bulkWriting || bulkSelectedIds.size === 0}
                    onClick={() => void runBulkCardPatch({ hardwareEnchanted: true }, '批量开启硬件联动授权')}
                    className="rounded-lg border border-amber-200 bg-amber-50 px-2 py-0.5 font-bold text-amber-800 disabled:opacity-40"
                  >
                    ⚡ 批量开硬件
                  </button>
                  <button
                    type="button"
                    disabled={bulkWriting || bulkSelectedIds.size === 0}
                    onClick={() => void runBulkCardPatch({ hardwareEnchanted: false }, '批量关闭硬件联动授权')}
                    className="rounded-lg border border-slate-200 bg-slate-100 px-2 py-0.5 font-bold text-slate-700 disabled:opacity-40"
                  >
                    🔒 批量关硬件
                  </button>
                  <button
                    type="button"
                    disabled={bulkWriting || bulkSelectedIds.size === 0}
                    onClick={handleBulkExportCards}
                    className="rounded-lg border border-cyan-200 bg-cyan-50 px-2 py-0.5 font-bold text-cyan-700 disabled:opacity-40"
                  >
                    导出 JSON
                  </button>
                  <button
                    type="button"
                    disabled={bulkWriting || bulkSelectedIds.size === 0}
                    onClick={() => { void handleBulkExportZip(); }}
                    className="rounded-lg border border-indigo-200 bg-indigo-50 px-2 py-0.5 font-bold text-indigo-700 disabled:opacity-40"
                  >
                    📦 导出选中 ZIP ({bulkSelectedIds.size})
                  </button>
                  <button
                    type="button"
                    disabled={bulkWriting || bulkSelectedIds.size === 0}
                    onClick={handleBulkDeleteCards}
                    className="rounded-lg bg-rose-500 px-2 py-0.5 font-bold text-white disabled:opacity-40"
                  >
                    批量删除
                  </button>
                </div>
              </div>
              <div className="flex items-center gap-1.5">
                <input
                  value={bulkTagDraft}
                  onChange={(e) => setBulkTagDraft(e.target.value)}
                  placeholder="输入要批量追加的标签名…"
                  className="flex-1 rounded-lg border border-pink-200 bg-white px-2 py-1 text-[10px] outline-none"
                />
                <button
                  type="button"
                  disabled={bulkWriting || !bulkTagDraft.trim() || bulkSelectedIds.size === 0}
                  onClick={handleBulkAddTag}
                  className="rounded-lg bg-pink-500 px-2.5 py-1 text-[10px] font-bold text-white disabled:opacity-40"
                >
                  批量打标签
                </button>
                <button
                  type="button"
                  disabled={bulkWriting || !bulkTagDraft.trim() || bulkSelectedIds.size === 0}
                  onClick={handleBulkRemoveTag}
                  className="rounded-lg border border-rose-200 bg-rose-50 px-2 py-1 text-[10px] font-bold text-rose-600 disabled:opacity-40"
                >
                  批量删标签
                </button>
              </div>
              {worldbooks.length > 0 && (
                <div className="flex items-center gap-1.5">
                  <select
                    value={bulkWorldbookId}
                    onChange={(e) => setBulkWorldbookId(e.target.value)}
                    aria-label="选择要批量绑定的世界书"
                    className="flex-1 rounded-lg border border-violet-200 bg-white px-2 py-1 text-[10px] text-slate-700 outline-none"
                  >
                    <option value="">选择世界书进行批量绑定…</option>
                    {worldbooks.map((wb) => (
                      <option key={wb.id} value={wb.id}>
                        📚 {wb.name} ({wb.entries.length}条)
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    disabled={bulkWriting || !bulkWorldbookId || bulkSelectedIds.size === 0}
                    onClick={() => {
                      const targetIds = [...bulkSelectedIds];
                      const nextBooks = worldbooks.map((wb) => {
                        if (wb.id !== bulkWorldbookId) return wb;
                        const merged = [...new Set([...(wb.boundCardIds || []), ...targetIds])];
                        return { ...wb, boundCardIds: merged, updatedAt: Date.now() };
                      });
                      saveTavernWorldbooks(nextBooks);
                      setWorldbooks(loadTavernWorldbooks());
                      const wbName = worldbooks.find((w) => w.id === bulkWorldbookId)?.name || '世界书';
                      showNotice(`📚 已将「${wbName}」批量绑定到 ${targetIds.length} 张角色卡`);
                    }}
                    className="rounded-lg bg-violet-600 px-2.5 py-1 text-[10px] font-bold text-white disabled:opacity-40"
                  >
                    批量绑世界书
                  </button>
                </div>
              )}
            </div>
          )}
        </div>

        {(() => {
          const { folders: tagFolders, ungroupedCards } = memoizedCardFolders;
          const visibleUngrouped = ungroupedCards.slice(0, visibleCardLimit);
          const remainingUngroupedCount = Math.max(0, ungroupedCards.length - visibleUngrouped.length);
          const cardGridLayoutClass = cardViewDensity === 'gallery'
            ? 'grid grid-cols-2 md:grid-cols-3 gap-2.5'
            : cardViewDensity === 'compact'
              ? 'grid grid-cols-1 md:grid-cols-2 gap-2'
              : 'grid grid-cols-1 gap-3';
          const renderCardGridItem = (card: TavernCharacterCard) => {
            const isSelected = activeCardId === card.id;
            const isBulkChecked = bulkSelectedIds.has(card.id);
            const moreOpen = openCardMoreMenuId === card.id;

            if (cardViewDensity === 'gallery') {
              return (
                <div
                  key={card.id}
                  onClick={bulkMode ? () => handleBulkToggleCard(card.id) : () => onSelectCardAndChat(card)}
                  className={`group cursor-pointer rounded-2xl p-2.5 transition-all relative flex flex-col gap-2 ${
                    bulkMode && isBulkChecked
                      ? 'ring-2 ring-pink-500 bg-pink-50/40'
                      : isSelected
                        ? 'liquid-card-selected'
                        : 'liquid-card'
                  }`}
                >
                  <div className="relative aspect-[4/3] w-full overflow-hidden rounded-xl border border-white/90 bg-pink-50/70 flex items-center justify-center text-4xl">
                    {/^(?:https:|data:image\/)/i.test(card.avatar) ? (
                      <img src={card.avatar} alt={card.name} loading="lazy" decoding="async" referrerPolicy="no-referrer" className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105" />
                    ) : (
                      <span>{card.avatar}</span>
                    )}
                    {bulkMode && (
                      <input
                        type="checkbox"
                        checked={isBulkChecked}
                        onChange={() => handleBulkToggleCard(card.id)}
                        onClick={(e) => e.stopPropagation()}
                        className="absolute top-1.5 left-1.5 h-4 w-4 accent-pink-500"
                      />
                    )}
                    <button
                      onClick={(event) => handleTogglePin(event, card.id)}
                      type="button"
                      aria-label={`${card.pinned ? '取消置顶' : '置顶收藏'} ${card.name}`}
                      className={`absolute top-1.5 right-1.5 rounded-full bg-white/85 p-1 shadow-xs backdrop-blur-xs transition ${card.pinned ? 'text-amber-500' : 'text-slate-300 hover:text-amber-500'}`}
                    >
                      <Star className={`h-3 w-3 ${card.pinned ? 'fill-amber-400' : ''}`} />
                    </button>
                  </div>
                  <div className="min-w-0 space-y-1">
                    <div className="flex items-center justify-between gap-1">
                      <h4 className="truncate text-[11px] font-black text-slate-800">{card.name}</h4>
                      {card.rating ? <span className="shrink-0 text-[9px] text-amber-500">★{card.rating}</span> : null}
                    </div>
                    <p className="line-clamp-1 text-[9px] text-slate-500">{card.tag?.split('/')[0]?.trim() || card.description || '点击直达对谈'}</p>
                    <div className="flex items-center justify-between gap-1 pt-0.5">
                      <button
                        type="button"
                        onClick={(event) => openStudioEditor(event, card)}
                        className="rounded-lg border border-pink-100 bg-white px-2 py-0.5 text-[9px] font-bold text-slate-600 hover:text-pink-600"
                      >
                        编辑
                      </button>
                      <button
                        type="button"
                        onClick={(event) => { event.stopPropagation(); onSelectCardAndChat(card); }}
                        className="rounded-lg bg-gradient-to-r from-pink-500 to-rose-500 px-2.5 py-0.5 text-[9px] font-black text-white shadow-2xs"
                      >
                        对谈 ➔
                      </button>
                    </div>
                  </div>
                </div>
              );
            }

            return (
              <div
                key={card.id}
                onClick={bulkMode ? () => handleBulkToggleCard(card.id) : undefined}
                className={`${cardViewDensity === 'compact' ? 'p-3 rounded-2xl' : 'p-4 rounded-3xl'} transition-all relative ${
                  bulkMode && isBulkChecked
                    ? 'ring-2 ring-pink-500 bg-pink-50/40'
                    : isSelected
                      ? 'liquid-card-selected'
                      : 'liquid-card'
                }`}
              >
                <div className={`flex items-start ${cardViewDensity === 'compact' ? 'gap-2.5' : 'gap-3.5'}`}>
                  {bulkMode && (
                    <input
                      type="checkbox"
                      checked={isBulkChecked}
                      onChange={() => handleBulkToggleCard(card.id)}
                      onClick={(e) => e.stopPropagation()}
                      className="mt-4 h-4 w-4 shrink-0 accent-pink-500"
                    />
                  )}
                  {/* 头像展示 */}
                  <div className={`${cardViewDensity === 'compact' ? 'w-11 h-11 rounded-xl text-2xl' : 'w-14 h-14 rounded-2xl text-3xl'} bg-pink-50/70 border border-white/90 flex items-center justify-center shrink-0 overflow-hidden shadow-xs`}>
                    {/^(?:https:|data:image\/)/i.test(card.avatar) ? (
                      <img src={card.avatar} alt={card.name} loading="lazy" decoding="async" referrerPolicy="no-referrer" className="w-full h-full object-cover" />
                    ) : (
                      <span>{card.avatar}</span>
                    )}
                  </div>

                  {/* 角色信息 */}
                  <div className="flex-1 min-w-0 space-y-1.5">
                    {/* 第 1 行：角色名 + 置顶星标 + 当前/选中状态，窄屏绝不互相挤压重叠 */}
                    <div className="flex items-center justify-between gap-1.5 min-w-0">
                      <h4 className="min-w-0 flex-1 truncate text-xs font-black text-slate-800">{card.name}</h4>
                      <div className="flex shrink-0 items-center gap-1">
                        <button
                          onClick={(event) => handleTogglePin(event, card.id)}
                          type="button"
                          aria-label={`${card.pinned ? '取消置顶' : '置顶收藏'} ${card.name}`}
                          title={card.pinned ? '已置顶（点击取消）' : '置顶收藏'}
                          className={`p-1 transition ${card.pinned ? 'text-amber-500' : 'text-slate-300 hover:text-amber-500'}`}
                        >
                          <Star className={`h-3.5 w-3.5 ${card.pinned ? 'fill-amber-400' : ''}`} />
                        </button>
                        <button
                          onClick={(event) => {
                            event.stopPropagation();
                            handleSelectCard(card);
                          }}
                          type="button"
                          aria-pressed={isSelected}
                          aria-label={`选择角色 ${card.name}`}
                          className={`shrink-0 whitespace-nowrap rounded-xl px-2.5 py-0.5 text-[9.5px] font-bold transition active:scale-95 ${
                            isSelected
                              ? 'liquid-pill-active'
                              : 'liquid-btn border border-pink-100 bg-white text-slate-600 hover:text-pink-600 hover:bg-pink-50/60'
                          }`}
                        >
                          {isSelected ? '当前' : '选中'}
                        </button>
                      </div>
                    </div>

                    {/* 第 2 行：主标签 + 精简主操作 + 更多菜单 */}
                    <div className="flex flex-wrap items-center justify-between gap-1">
                      {card.tag?.split('/')[0]?.trim() ? (
                        <span className="liquid-chip max-w-[140px] truncate text-[9px] font-mono text-pink-700 px-2 py-0.5">
                          {card.tag.split('/')[0].trim()}
                        </span>
                      ) : <span />}
                      <div className="relative flex flex-wrap items-center gap-0.5">
                        {card.creatorNotes?.trim() && (
                          <button
                            onClick={(event) => {
                              event.stopPropagation();
                              setViewingNotesCard(card);
                            }}
                            type="button"
                            aria-label={`查看 ${card.name} 作者说明`}
                            title="查看角色卡作者说明 / 使用指南 (Creator Notes)"
                            className="rounded-md p-1 text-amber-500 hover:bg-amber-50 hover:text-amber-600 transition"
                          >
                            <StickyNote className="h-3.5 w-3.5" />
                          </button>
                        )}
                        <span
                          className="inline-flex items-center gap-0.5 rounded-md border border-amber-100 bg-amber-50/50 px-1 py-0.5"
                          onClick={(event) => event.stopPropagation()}
                          title="点击为角色卡评定 1–5 星（支持按星级排序）"
                        >
                          {[1, 2, 3, 4, 5].map((star) => {
                            const active = (card.rating || 0) >= star;
                            return (
                              <button
                                key={star}
                                type="button"
                                aria-label={`给 ${card.name} 评 ${star} 星`}
                                onClick={(event) => {
                                  event.stopPropagation();
                                  const nextRating = card.rating === star ? undefined : star;
                                  void store.patchCardInPlaceAsync(card.id, (cur) => ({ ...cur, rating: nextRating })).then(() => {
                                    setCards(store.getCards());
                                  });
                                }}
                                className={`text-[10px] leading-none transition ${active ? 'text-amber-400 hover:text-amber-500' : 'text-slate-300 hover:text-amber-300'}`}
                              >
                                ★
                              </button>
                            );
                          })}
                        </span>
                        <button
                          onClick={(event) => openStudioEditor(event, card)}
                          type="button"
                          aria-label={`编辑角色 ${card.name}`}
                          title="DZMM Studio 兼容编辑"
                          className="rounded-md p-1 text-slate-400 hover:bg-pink-50 hover:text-pink-600 transition"
                        >
                          <Pencil className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={(event) => {
                            event.stopPropagation();
                            setOpenCardMoreMenuId((cur) => (cur === card.id ? null : card.id));
                          }}
                          aria-label={`更多操作 ${card.name}`}
                          title="导出 / 克隆 / 修订历史 / 转人设 / 删除"
                          className={`rounded-md px-1.5 py-0.5 text-[11px] font-black transition ${
                            moreOpen ? 'bg-pink-100 text-pink-700' : 'text-slate-400 hover:bg-slate-100 hover:text-slate-700'
                          }`}
                        >
                          ⋯
                        </button>
                        {moreOpen && (
                          <div
                            onClick={(e) => e.stopPropagation()}
                            className="absolute right-0 top-full z-30 mt-1 w-44 rounded-2xl border border-pink-200/90 bg-white/[0.98] p-1.5 shadow-xl backdrop-blur-md space-y-0.5 text-[10px]"
                          >
                            <button
                              type="button"
                              onClick={(event) => { setOpenCardMoreMenuId(null); void handleExportCardPng(event, card); }}
                              aria-label={`导出 PNG 角色卡 ${card.name}`}
                              className="flex w-full items-center gap-2 rounded-xl px-2.5 py-1.5 text-left font-bold text-slate-700 hover:bg-violet-50 hover:text-violet-700"
                            >
                              <FileImage className="h-3.5 w-3.5 shrink-0" />导出 ST PNG 卡
                            </button>
                            <button
                              type="button"
                              onClick={(event) => { setOpenCardMoreMenuId(null); void handleExportCard(event, card); }}
                              aria-label={`导出角色 ${card.name}`}
                              className="flex w-full items-center gap-2 rounded-xl px-2.5 py-1.5 text-left font-bold text-slate-700 hover:bg-pink-50 hover:text-pink-700"
                            >
                              <Download className="h-3.5 w-3.5 shrink-0" />导出 V2 JSON
                            </button>
                            <button
                              type="button"
                              onClick={(event) => { setOpenCardMoreMenuId(null); void handleExportCardCharx(event, card); }}
                              aria-label={`导出 .charx 角色卡 ${card.name}`}
                              className="flex w-full items-center gap-2 rounded-xl px-2.5 py-1.5 text-left font-bold text-slate-700 hover:bg-violet-50 hover:text-violet-700"
                            >
                              <span className="w-3.5 text-center text-[9px] font-black">V3</span>导出 .charx 容器包
                            </button>
                            <button
                              type="button"
                              onClick={(event) => { event.stopPropagation(); setOpenCardMoreMenuId(null); setRevisionsCard(card); }}
                              aria-label={`查看 ${card.name} 修订时光机`}
                              className="flex w-full items-center gap-2 rounded-xl px-2.5 py-1.5 text-left font-bold text-slate-700 hover:bg-amber-50 hover:text-amber-700"
                            >
                              <History className="h-3.5 w-3.5 shrink-0" />修订时光机
                            </button>
                            <button
                              type="button"
                              onClick={(event) => {
                                event.stopPropagation();
                                setOpenCardMoreMenuId(null);
                                const preset = buildPersonaPresetFromCard(card);
                                const saved = store.upsertPlayerPreset(preset);
                                if (!saved) {
                                  alert('转换为玩家人设失败（可能已达人设上限或存储空间不足）。');
                                  return;
                                }
                                showNotice(`已将「${card.name}」转为玩家人设预设（可在人设页启用）`);
                              }}
                              aria-label={`将角色 ${card.name} 转为玩家人设`}
                              className="flex w-full items-center gap-2 rounded-xl px-2.5 py-1.5 text-left font-bold text-slate-700 hover:bg-emerald-50 hover:text-emerald-700"
                            >
                              <UserRoundPlus className="h-3.5 w-3.5 shrink-0" />转为玩家人设
                            </button>
                            <button
                              type="button"
                              onClick={(event) => {
                                event.stopPropagation();
                                setOpenCardMoreMenuId(null);
                                const cloned = cloneTavernCharacterCard(card);
                                void store.addCardAsync(cloned).then((ok) => {
                                  if (!ok) {
                                    alert('克隆角色卡失败，请检查本地存储空间。');
                                    return;
                                  }
                                  setCards(store.getCards());
                                  showNotice(`已克隆角色卡「${cloned.name}」`);
                                });
                              }}
                              aria-label={`克隆角色 ${card.name}`}
                              className="flex w-full items-center gap-2 rounded-xl px-2.5 py-1.5 text-left font-bold text-slate-700 hover:bg-sky-50 hover:text-sky-700"
                            >
                              <Copy className="h-3.5 w-3.5 shrink-0" />克隆角色卡
                            </button>
                            <div className="my-0.5 border-t border-slate-100" />
                            <button
                              type="button"
                              disabled={cards.length <= 1}
                              onClick={(event) => { setOpenCardMoreMenuId(null); handleDeleteCard(event, card); }}
                              aria-label={`删除角色 ${card.name}`}
                              className="flex w-full items-center gap-2 rounded-xl px-2.5 py-1.5 text-left font-bold text-rose-600 hover:bg-rose-50 disabled:cursor-not-allowed disabled:opacity-35"
                            >
                              <Trash2 className="h-3.5 w-3.5 shrink-0" />删除角色卡
                            </button>
                          </div>
                        )}
                      </div>
                    </div>

                    {cardViewDensity !== 'compact' && (
                      spoilerFreeMode && !revealedSpoilerIds.has(card.id) ? (
                        <button
                          type="button"
                          onClick={(event) => {
                            event.stopPropagation();
                            setRevealedSpoilerIds((prev) => {
                              const next = new Set(prev);
                              next.add(card.id);
                              return next;
                            });
                          }}
                          className="w-full rounded-xl border border-dashed border-amber-300 bg-amber-50/70 px-2.5 py-1.5 text-left text-[9.5px] font-bold text-amber-800 hover:bg-amber-100 transition"
                        >
                          🙈 防剧透模式已隐藏角色设定 · 点击临时揭开
                        </button>
                      ) : (
                        <p className="text-[10px] text-slate-600 line-clamp-2 font-sans leading-relaxed">
                          {card.description}
                        </p>
                      )
                    )}

                    {cardViewDensity !== 'compact' && (() => {
                      const boundBooks = boundBooksByCardId.get(card.id) || [];
                      const boundEntryCount = boundBooks.reduce((sum, b) => sum + b.entries.length, 0);
                      const embeddedCount = card.worldBookEntries?.length || 0;
                      const altGreetingCount = card.alternateGreetings?.length || 0;
                      const hasAnyMeta = boundBooks.length > 0 || embeddedCount > 0 || altGreetingCount > 0 || Boolean(card.depthPrompt?.prompt) || Boolean(card.regexScripts?.length) || Boolean(card.pixelTavernPresets?.length);
                      if (!hasAnyMeta) return null;
                      return (
                        <div className="flex flex-wrap gap-1 items-center pt-0.5">
                          {boundBooks.length > 0 ? (
                            <span className="text-[8.5px] font-bold text-pink-700 bg-pink-50 px-1.5 py-0.5 rounded border border-pink-100">
                              📚 已同步世界书 {boundBooks.length > 1 ? `${boundBooks.length}本·` : ''}{boundEntryCount} 条
                            </span>
                          ) : embeddedCount > 0 ? (
                            <span className="text-[8.5px] font-bold text-pink-600 bg-pink-50/70 px-1.5 py-0.5 rounded border border-pink-100">
                              📖 内置世界书 {embeddedCount} 条
                            </span>
                          ) : null}
                          {altGreetingCount > 0 && (
                            <span className="text-[8.5px] font-bold text-indigo-700 bg-indigo-50 px-1.5 py-0.5 rounded border border-indigo-100">
                              💬 {1 + altGreetingCount} 个开场白
                            </span>
                          )}
                          {card.depthPrompt?.prompt && (
                            <span className="text-[8.5px] font-bold text-emerald-700 bg-emerald-50 px-1.5 py-0.5 rounded border border-emerald-100">
                              📌 深度指令 @D{card.depthPrompt.depth}
                            </span>
                          )}
                          {card.regexScripts?.length ? (
                            <span className="text-[8.5px] font-bold text-violet-700 bg-violet-50 px-1.5 py-0.5 rounded border border-violet-100">
                              🧩 ST 正则 {card.regexScripts.length} 条
                            </span>
                          ) : null}
                          {card.pixelTavernPresets?.length ? (
                            <button
                              type="button"
                              onClick={(e) => handleImportCardPixelPresets(e, card)}
                              title={`点击将随卡预设导入「破限与编排」：${card.pixelTavernPresets.map((p) => p.name).join(' / ')}`}
                              className="text-[8.5px] font-bold text-amber-800 bg-amber-50 hover:bg-amber-100 px-1.5 py-0.5 rounded border border-amber-200 transition active:scale-95"
                            >
                              ⚙️ 随卡预设 ({card.pixelTavernPresets.length}) · 点此导入
                            </button>
                          ) : null}
                        </div>
                      );
                    })()}

                    {(card.sceneWallpaper || (card.expressions && Object.keys(card.expressions).length > 0)) && (
                      <div className="flex flex-wrap gap-1 items-center pt-0.5">
                        {card.sceneWallpaper && (
                          <span className="text-[8.5px] font-bold text-sky-700 bg-sky-50 px-1.5 py-0.5 rounded border border-sky-100 flex items-center gap-0.5">
                            <ImageIcon className="w-2.5 h-2.5" />专属壁纸
                          </span>
                        )}
                        {card.expressions && Object.keys(card.expressions).length > 0 && (
                          <span className="text-[8.5px] font-bold text-pink-700 bg-pink-50 px-1.5 py-0.5 rounded border border-pink-100">
                            🎭 差分 ({Object.keys(card.expressions).length})
                          </span>
                        )}
                      </div>
                    )}

                    <div className="pt-1.5 flex flex-wrap items-center justify-between gap-2">
                      {/* 硬件附魔开关 */}
                      <button
                        onClick={(e) => handleToggleEnchant(e, card.id)}
                        type="button"
                        aria-pressed={card.hardwareEnchanted}
                        aria-label={`${card.name}：${card.hardwareEnchanted ? '关闭' : '开启'}硬件联动`}
                        className={`shrink-0 whitespace-nowrap text-[9.5px] font-bold px-2 py-0.5 rounded-lg border flex items-center gap-1 transition-all ${
                          card.hardwareEnchanted
                            ? 'bg-amber-50 text-amber-800 border-amber-300 shadow-xs'
                            : 'bg-slate-50 text-slate-500 border-slate-200 hover:bg-slate-100'
                        }`}
                      >
                        <Zap className="w-3 h-3 text-amber-500 shrink-0" />
                        <span>{card.hardwareEnchanted ? '⚡ 硬件已附魔' : '纯文字模式'}</span>
                      </button>

                      <button
                        onClick={(e) => {
                          e.stopPropagation();
                          onSelectCardAndChat(card);
                        }}
                        type="button"
                        className="shrink-0 whitespace-nowrap px-3 py-1 rounded-xl bg-gradient-to-r from-pink-500 to-rose-500 text-white text-[10px] font-bold shadow-sm shadow-pink-500/20 active:scale-95"
                      >
                        进入酒馆对谈 ➔
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            );
          };

          return (
            <div className="space-y-3" data-tag-folders-enabled={tagFolders.length > 0 ? 'true' : 'false'}>
              {tagFolders.map((folder) => {
                const isOpen = folderExpandOverrides[folder.tag] ?? (folder.folderType === 'open');
                const colorCls = TAVERN_TAG_COLOR_CLASSES[folder.style.color || 'pink'] || TAVERN_TAG_COLOR_CLASSES.pink;
                return (
                  <div
                    key={`folder_${folder.tag}`}
                    data-card-tag-folder={folder.tag}
                    className="rounded-3xl border border-pink-200/80 bg-white/85 p-3 shadow-sm backdrop-blur-sm space-y-2.5"
                  >
                    <button
                      type="button"
                      onClick={() => setFolderExpandOverrides((prev) => ({ ...prev, [folder.tag]: !isOpen }))}
                      className="flex w-full items-center justify-between gap-2 text-left"
                    >
                      <div className="flex min-w-0 items-center gap-2">
                        <span className={`inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-xl text-sm ${colorCls.chip}`}>
                          {isOpen ? '📂' : '📁'}
                        </span>
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5">
                            <span className="truncate text-xs font-black text-slate-800">{folder.tag}</span>
                            <span className="rounded-full bg-slate-100 px-1.5 py-0.5 font-mono text-[9.5px] font-bold text-slate-600">
                              {folder.cards.length} 张
                            </span>
                            {folder.folderType === 'closed' && (
                              <span className="rounded-full bg-indigo-50 px-1.5 py-0.5 text-[9px] font-bold text-indigo-700">
                                归档夹
                              </span>
                            )}
                          </div>
                          <div className="mt-0.5 text-[9.5px] text-slate-500">
                            {isOpen ? '点击收起文件夹' : '点击展开查看夹内角色卡'}
                          </div>
                        </div>
                      </div>
                      <div className="flex shrink-0 items-center gap-2">
                        <div className="flex -space-x-2">
                          {folder.cards.slice(0, 4).map((c) => (
                            <span
                              key={c.id}
                              className="inline-flex h-6 w-6 items-center justify-center overflow-hidden rounded-full border-2 border-white bg-pink-50 text-[10px] shadow-xs"
                            >
                              {typeof c.avatar === 'string' && /^(?:data:image\/|https?:\/\/|\/)/i.test(c.avatar) ? (
                                <img src={c.avatar} alt={c.name} loading="lazy" decoding="async" className="h-full w-full object-cover" />
                              ) : (
                                c.avatar || '🎭'
                              )}
                            </span>
                          ))}
                        </div>
                        <span className="text-[11px] font-black text-slate-400">{isOpen ? '▾' : '▸'}</span>
                      </div>
                    </button>
                    {isOpen && (
                      <div className={`${cardGridLayoutClass} border-t border-pink-100/80 pt-2.5`}>
                        {folder.cards.map(renderCardGridItem)}
                      </div>
                    )}
                  </div>
                );
              })}
              {visibleUngrouped.length > 0 && (
                <div className={cardGridLayoutClass}>
                  {visibleUngrouped.map(renderCardGridItem)}
                </div>
              )}
              {remainingUngroupedCount > 0 && (
                <div className="flex justify-center pt-1">
                  <button
                    type="button"
                    onClick={() => setVisibleCardLimit((limit) => limit + 36)}
                    className="rounded-full border border-pink-200 bg-white/95 px-4 py-1.5 text-[10.5px] font-black text-pink-700 shadow-xs hover:bg-pink-50 active:scale-95"
                  >
                    展开更多角色卡（剩余 {remainingUngroupedCount} 张）
                  </button>
                </div>
              )}
            </div>
          );
        })()}
      </section>
      {Boolean(viewingNotesCard) && (
        <Suspense fallback={null}>
          <TavernCreatorNotesModal
            open={Boolean(viewingNotesCard)}
            cardName={viewingNotesCard?.nickname || viewingNotesCard?.name || ''}
            creator={viewingNotesCard?.creator}
            version={viewingNotesCard?.characterVersion}
            notes={viewingNotesCard?.creatorNotes || ''}
            onClose={() => setViewingNotesCard(null)}
          />
        </Suspense>
      )}
      {showGlobalSearchModal && (
        <Suspense fallback={null}>
          <TavernGlobalSearchModal
            open={showGlobalSearchModal}
            onSelectHit={(hit) => {
              setShowGlobalSearchModal(false);
              const target = cards.find((c) => c.id === hit.cardId);
              if (target) {
                onSelectCardAndChat(target);
                showNotice(`已打开「${hit.cardName}」· 命中楼层 #${hit.floorIndex}`);
              }
            }}
            onClose={() => setShowGlobalSearchModal(false)}
          />
        </Suspense>
      )}
      {pendingDuplicateImport && typeof document !== 'undefined' && createPortal(
        <div
          className="fixed inset-0 z-[98] flex items-center justify-center bg-black/55 p-4 backdrop-blur-sm"
          onClick={() => setPendingDuplicateImport(null)}
        >
          <div
            className="w-full max-w-sm rounded-3xl border border-pink-200 bg-white p-4 shadow-2xl space-y-3"
            onClick={(e) => e.stopPropagation()}
          >
            <div>
              <h4 className="text-sm font-black text-slate-800">⚠️ 检测到重名角色卡</h4>
              <p className="mt-1 text-[10.5px] leading-relaxed text-slate-600">
                本地已存在角色 <strong>「{pendingDuplicateImport.existing.name}」</strong>，请选择本次导入策略：
              </p>
            </div>
            <div className="space-y-2">
              {([
                ['overwrite_keep_chat', '🔄 覆盖设定（100% 保留聊天记录与记忆）', '保留原角色 ID、会话历史、存档和记忆库，仅更新最新角色设定与资产', 'border-pink-300 bg-pink-50 text-pink-900 hover:bg-pink-100'],
                ['merge_assets_only', '🎨 仅合并立绘 / 图集 / 多开场白', '完全保留现有文字人设与调教内容，仅增量补齐新卡的表情立绘、相册和开场白', 'border-violet-200 bg-violet-50 text-violet-900 hover:bg-violet-100'],
                ['save_as_copy', '📄 另存为独立新卡副本', '自动分配全新 ID 并加 (新导入) 后缀，与旧角色互不干扰', 'border-slate-200 bg-slate-50 text-slate-800 hover:bg-slate-100'],
              ] as Array<[TavernDuplicateCardMergeMode, string, string, string]>).map(([mode, title, desc, cls]) => (
                <button
                  key={mode}
                  type="button"
                  onClick={async () => {
                    const pending = pendingDuplicateImport;
                    setPendingDuplicateImport(null);
                    if (mode === 'overwrite_keep_chat') {
                      recordCardRevision(pending.existing, '重名覆盖导入前自动快照');
                    }
                    const merged = mergeDuplicateTavernCard(pending.existing, pending.incoming, mode);
                    if (merged.regexScripts?.length) {
                      merged.regexScripts = merged.regexScripts.map((s) => ({ ...s, cardId: merged.id }));
                    }
                    if (mode !== 'save_as_copy' && pending.existing.linkedWorldbookId && !merged.linkedWorldbookId) {
                      merged.linkedWorldbookId = pending.existing.linkedWorldbookId;
                    }
                    await commitImportedCard(merged, pending.companionWorldbooks, {
                      silentNotice: pending.silentNotice,
                      skipDuplicatePrompt: true,
                    });
                  }}
                  className={`w-full rounded-2xl border p-2.5 text-left transition ${cls}`}
                >
                  <div className="text-[11px] font-black">{title}</div>
                  <div className="mt-0.5 text-[9.5px] opacity-80">{desc}</div>
                </button>
              ))}
            </div>
            <button
              type="button"
              onClick={() => setPendingDuplicateImport(null)}
              className="w-full rounded-xl border border-slate-200 py-1.5 text-[10.5px] font-bold text-slate-500 hover:bg-slate-50"
            >
              取消导入
            </button>
          </div>
        </div>,
        document.body,
      )}
      {showLifetimeStatsModal && (
        <Suspense fallback={null}>
          <TavernLifetimeStatsModal
            open={true}
            cards={cards}
            getMessagesForCard={(cid) => store.getSession(cid) || []}
            onSelectCard={(cid) => {
              const target = cards.find((c) => c.id === cid);
              if (target) {
                setActiveCardId(target.id);
                onSelectCard(target);
              }
            }}
            onClose={() => setShowLifetimeStatsModal(false)}
          />
        </Suspense>
      )}
      {revisionsCard && (
        <Suspense fallback={null}>
          <TavernCardRevisionsModal
            open={true}
            card={revisionsCard}
            onRollback={async (targetCard, rev: TavernCardRevisionEntry) => {
              recordCardRevision(targetCard, '回滚历史版本前自动备份');
              const restored = applyCardRevisionToCard(targetCard, rev);
              const ok = await store.updateCardInPlaceAsync(restored);
              if (!ok) {
                showNotice('角色卡回滚保存失败，请检查存储空间');
                return;
              }
              setCards(store.getCards());
              setRevisionsCard(restored);
              if (activeCardId === restored.id) onSelectCard(restored);
              showNotice(`⏪ 已回滚「${restored.name}」至历史快照（${rev.reason}）`);
            }}
            onClose={() => setRevisionsCard(null)}
          />
        </Suspense>
      )}
      {showV3AssetsModal && editingCard?.v3Assets && (
        <Suspense fallback={null}>
          <TavernV3AssetsModal
            open={true}
            onClose={() => setShowV3AssetsModal(false)}
            cardName={editingCard.name}
            v3Assets={editingCard.v3Assets}
            onSetWallpaper={(url, assetName) => {
              setEditingCard((prev) => (prev ? { ...prev, sceneWallpaper: url } : prev));
              showNotice(`🖼️ 已将 V3 资产「${assetName}」设为场景壁纸（记得保存角色卡）`);
            }}
            onSetAvatar={(url, assetName) => {
              setEditingCard((prev) => (prev ? { ...prev, avatar: url } : prev));
              showNotice(`👤 已将 V3 资产「${assetName}」设为角色头像（记得保存角色卡）`);
            }}
            onBindEmotion={(emotion, url, assetName) => {
              setEditingCard((prev) => (prev
                ? { ...prev, expressions: { ...(prev.expressions || {}), [emotion]: url } }
                : prev));
              showNotice(`✨ 已将 V3 资产「${assetName}」绑定到 [${emotion}] 表情槽（记得保存角色卡）`);
            }}
          />
        </Suspense>
      )}
    </div>
  );
};
