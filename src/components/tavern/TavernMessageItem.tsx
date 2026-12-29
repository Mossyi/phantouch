import { blocksTavernMessageGesture } from './tavernMessageGestures';
import React from 'react';
import {
  X,
  Bookmark,
  Camera,
  Download,
  EyeOff,
  Eye,
  Play,
  RefreshCw,
  RotateCcw,
  Copy,
  Volume2,
  GitBranch,
  ImageIcon,
  ChevronLeft,
  ChevronRight,
  ChevronDown,
  Brain,
  Languages,
  Trash2,
  Sparkles,
  Scissors,
  Pencil,
  Check,
  LayoutGrid,
  MoreHorizontal,
} from 'lucide-react';
import { TavernCharacterCard, type TavernEmotionKey } from '../../core/tavern/tavernTypes';
import { extractPlainTextFromHtml } from '../../core/tavern/tavernVoice';
import { estimateTavernTokenCount } from '../../core/tavern/tavernMemory';
import { deduceTavernEmotion, resolveActiveCardSprite } from '../../core/tavern/tavernEmotions';
import { applyCollapseNewlines, applyMarkdownEscapeStrings, fixGeneratedMarkdown, type TavernChatDisplayMode } from '../../core/tavern/tavernGeneration';
import { extractCleanStoryCopy, extractScopedInlineStyles, isSentenceTruncated } from '../../core/tavern/tavernTextSanitizer';
import { TavernMessageContent, cleanTavernDisplayMarkup } from './TavernMessageContent';
import { extractInlineSceneImageDirectives } from '../../core/tavern/tavernInlineSceneImg';
import { extractInlineQrButtons, stripInlineQrButtonTokens } from '../../core/tavern/tavernQrInlineButtons';
import { splitImMultiBubbleSegments } from '../../core/tavern/tavernMessageSplitMerge';
import type { TavernSandboxContextSnapshot } from './TavernSandboxFrame';
const ImmersiveStoryCard = React.lazy(() =>
  import('./ImmersiveStoryCard').then((m) => ({ default: m.ImmersiveStoryCard })),
);
const TavernSandboxFrame = React.lazy(() =>
  import('./TavernSandboxFrame').then((m) => ({ default: m.TavernSandboxFrame })),
);
const TavernAudioPlayer = React.lazy(() =>
  import('./TavernAudioPlayer').then((m) => ({ default: m.TavernAudioPlayer })),
);
import {
  applyStRegexScripts,
  getStRegexScriptsForStoredMessage,
  detectRichHtmlCardMarkup,
  splitMixedProseAndHtmlSandboxes,
  type SillyTavernRegexScript,
} from '../../core/tavern/tavernRegexScripts';
import { parseImmersiveStory, type ImmersiveCastContext, type ImmersiveMemoryFacts } from '../../core/tavern/immersiveStory';
import { analyzeLogprobsHeatmap } from '../../core/tavern/tavernLogprobsHeatmap';
import type { ImmersiveTemplate } from '../../core/tavern/immersiveTemplates';
import { TavernAvatar } from './TavernAvatar';
import { formatShockBadgeLabel, isShockHardwareToolName } from '../../core/tavern/tavernShockTagBridge';
import { blockExternalMediaInMarkup, isRemoteExternalMediaUrl } from '../../core/tavern/tavernExternalMedia';
import type { ChatMsg } from './TavernChatTab';

export const isTavernErrorMessage = (msg: Pick<ChatMsg, 'id' | 'role'>): boolean => (
  msg.role === 'assistant' && (msg.id.startsWith('msg_err') || msg.id.startsWith('scene_error'))
);

export interface TavernMessageItemProps {
  msg: ChatMsg;
  isUser: boolean;
  messageSpeaker: TavernCharacterCard;
  activeCostumeKey?: string;
  isGroupScene: boolean;
  isLocated: boolean;
  fontSize: number;
  narrativeHighlight: boolean;
  searchQuery: string;
  isBookmarked: boolean;
  continuingMessageId: string | null;
  regeneratingMessageId: string | null;
  isLoading: boolean;
  aiImageGeneratingId: string | null;
  suggestionPanel: {
    messageId: string;
    loading: boolean;
    items: string[];
    batch: number;
  } | null;
  onNodeRef: (id: string, node: HTMLDivElement | null) => void;
  onTouchStart: (event: React.TouchEvent<HTMLDivElement>, msg: ChatMsg) => void;
  onTouchMove: (event?: React.TouchEvent<HTMLDivElement>) => void;
  onTouchEnd: (event: React.TouchEvent<HTMLDivElement>, msgId: string, hasCandidates: boolean) => void;
  onTouchCancel: () => void;
  canSwipeMessage?: () => boolean;
  onContextMenu: (event: React.MouseEvent, msg: ChatMsg) => void;
  onPreviewImage: (img: string) => void;
  onRemoveImage: (msgId: string, index: number) => void;
  onViewFlashImage: (params: { url: string; saveUrl?: string; msgId: string; ephemeral: boolean }) => void;
  onDownloadSceneCard: (url: string) => void;
  onContinueMessage: (msg: ChatMsg) => void;
  onRegenerateMessage: (msg: ChatMsg) => void;
  onRequestSuggestions: (msg: ChatMsg, batch?: number) => void;
  onCloseSuggestions: () => void;
  onSelectSuggestion: (suggestion: string) => void;
  onCopyMessage: (content: string) => void;
  onSpeak: (content: string, speakerCardId?: string) => void;
  onSaveCheckpoint: (msg: ChatMsg) => void;
  onGenerateAiImage: (msg: ChatMsg) => void;
  onSwitchCandidate: (msgId: string, direction: -1 | 1) => void;
  onDeleteCandidate: (msgId: string) => void;
  immersive?: {
    enabled: boolean;
    template: ImmersiveTemplate;
    context: ImmersiveCastContext;
    memory: ImmersiveMemoryFacts;
    onPickMove: (text: string) => void;
    onOpenGroupSettings?: () => void;
  } | null;
  stRegexScripts?: SillyTavernRegexScript[];
  sandboxContext?: TavernSandboxContextSnapshot;
  autoExpandSandbox?: boolean;
  messageDepth?: number;
  translationDisplayMode?: 'bilingual' | 'translated_only';
  translatingMessageId?: string | null;
  onTranslateMessage?: (msg: ChatMsg) => void;
  onSandboxTriggerSlash?: (command: string) => void;
  onSandboxUpdateVariables?: (patch: Record<string, unknown>, replace?: boolean) => void;
  onSandboxSetInputText?: (text: string) => void;
  onPickNativeOption?: (text: string) => void;
  onSandboxSetChatMessages?: (updates: Array<{ message_id?: number; id?: string; message: string }>) => void;
  onSandboxCreateChatMessages?: (items: Array<{ role?: 'user' | 'assistant' | 'system'; message: string }>) => void;
  onSandboxDeleteChatMessages?: (targets: Array<number | string>) => void;
  onSandboxInjectPrompt?: (payload: {
    id: string;
    text: string;
    position?: 'before' | 'after' | 'in_chat' | 'none';
    depth?: number;
    role?: 'system' | 'user' | 'assistant';
    ephemeral?: boolean;
    scan?: boolean;
  }) => void;
  onEditThinking?: (msgId: string, nextThinking: string) => Promise<boolean>;
  onCutFromMessage?: (msg: ChatMsg) => void;
  onDismissErrorMessage?: (msgId: string) => void;
  bulkSelectMode?: boolean;
  isBulkSelected?: boolean;
  onToggleBulkSelect?: (msgId: string) => void;
  onOpenSwipeGrid?: (msg: ChatMsg) => void;
  onCompareSwipes?: (msg: ChatMsg) => void;
  onEditPrivateNote?: (msg: ChatMsg) => void;
  onRewriteMessage?: (msg: ChatMsg) => void;
  onToggleContextPin?: (msg: ChatMsg) => void;
  onToggleHideMessage?: (msgId: string) => void;
  collapseNewlines?: boolean;
  autoFixMarkdown?: boolean;
  chatDisplayMode?: TavernChatDisplayMode;
  showMessageIds?: boolean;
  hideChatAvatars?: boolean;
  floorIndex?: number;
  markdownEscapeStrings?: string;
  showTimestamps?: boolean;
  reasoningAutoExpand?: boolean;
  showHiddenReasoning?: boolean;
  showMessageTokenCount?: boolean;
  ttsNarrateTranslatedOnly?: boolean;
  sandboxWritesAllowed?: boolean;
  onRequestAllowSandboxWrites?: () => void;
  forbidExternalMedia?: boolean;
  onAllowExternalMedia?: () => void;
  onDoubleClickEdit?: (msg: ChatMsg) => void;
  doubleTapEditEnabled?: boolean;
  collapseLongOldMessages?: boolean;
  touchSwipeGestures?: boolean;
  isLastAssistantMessage?: boolean;
  multiBubbleImMode?: boolean;
  onTriggerInlineSceneImage?: (prompt: string, msgId: string) => void;
  captioningImageKey?: string | null;
  onCaptionMessageImage?: (msg: ChatMsg, imageIndex: number) => void;
  /** 该楼层绑定的静默存档点标题（存在时在气泡旁显示可点击的 🚩 存档点徽章） */
  checkpointLabel?: string;
  onOpenCheckpoint?: () => void;
  /** 点击热力图词元时打开 Logprobs 分歧词重续弹窗 */
  onOpenLogprobsModal?: (msg: ChatMsg) => void;
  /** Wave 38: 绑定在该消息上的剧情章节分割线标题 */
  chapterTitle?: string;
  /** Wave 38: 是否满足按段落拆分/与上一条同角色合并条件 */
  canSplit?: boolean;
  canMergePrev?: boolean;
  onSplitMessage?: (msg: ChatMsg) => void;
  onMergeWithPrevious?: (msg: ChatMsg) => void;
  onMarkChapter?: (msg: ChatMsg) => void;
  /** Wave 43: ST power-user 长代码块默认折叠与常驻操作栏 + 社区 [QR: ...] 交互胶囊 */
  collapseCodeBlocks?: boolean;
  expandMessageActions?: boolean;
  onTriggerInlineQr?: (target: string, label: string) => void;
  /** Wave 55: 脱离 sandboxContext 独立传入轻量用户名/角色名/正则宏变量，保障纯文本正则宏与文档模式玩家名始终有效 */
  displayUserName?: string;
  displayCharName?: string;
  regexVariables?: Record<string, string>;
}

export const areTavernMessageItemPropsEqual = (
  prev: TavernMessageItemProps,
  next: TavernMessageItemProps,
): boolean => {
  if (
    prev.msg !== next.msg
    || prev.isUser !== next.isUser
    || (
      prev.messageSpeaker !== next.messageSpeaker
      && (
        prev.messageSpeaker.id !== next.messageSpeaker.id
        || prev.messageSpeaker.name !== next.messageSpeaker.name
        || prev.messageSpeaker.nickname !== next.messageSpeaker.nickname
        || prev.messageSpeaker.avatar !== next.messageSpeaker.avatar
        || prev.messageSpeaker.expressions !== next.messageSpeaker.expressions
      )
    )
    || prev.activeCostumeKey !== next.activeCostumeKey
    || prev.isGroupScene !== next.isGroupScene
    || prev.isLocated !== next.isLocated
    || prev.fontSize !== next.fontSize
    || prev.narrativeHighlight !== next.narrativeHighlight
    || prev.searchQuery !== next.searchQuery
    || prev.isBookmarked !== next.isBookmarked
    || prev.checkpointLabel !== next.checkpointLabel
    || prev.isLoading !== next.isLoading
    || prev.continuingMessageId !== next.continuingMessageId
    || prev.regeneratingMessageId !== next.regeneratingMessageId
    || prev.aiImageGeneratingId !== next.aiImageGeneratingId
    || prev.translatingMessageId !== next.translatingMessageId
    || prev.suggestionPanel !== next.suggestionPanel
    || prev.stRegexScripts !== next.stRegexScripts
    || prev.autoExpandSandbox !== next.autoExpandSandbox
    || prev.messageDepth !== next.messageDepth
    || prev.translationDisplayMode !== next.translationDisplayMode
    || prev.bulkSelectMode !== next.bulkSelectMode
    || prev.isBulkSelected !== next.isBulkSelected
    || prev.collapseNewlines !== next.collapseNewlines
    || prev.autoFixMarkdown !== next.autoFixMarkdown
    || prev.chatDisplayMode !== next.chatDisplayMode
    || prev.showMessageIds !== next.showMessageIds
    || prev.hideChatAvatars !== next.hideChatAvatars
    || prev.floorIndex !== next.floorIndex
    || prev.markdownEscapeStrings !== next.markdownEscapeStrings
    || prev.showTimestamps !== next.showTimestamps
    || prev.reasoningAutoExpand !== next.reasoningAutoExpand
    || prev.showHiddenReasoning !== next.showHiddenReasoning
    || prev.showMessageTokenCount !== next.showMessageTokenCount
    || prev.ttsNarrateTranslatedOnly !== next.ttsNarrateTranslatedOnly
    || prev.sandboxWritesAllowed !== next.sandboxWritesAllowed
    || prev.forbidExternalMedia !== next.forbidExternalMedia
    || prev.doubleTapEditEnabled !== next.doubleTapEditEnabled
    || prev.collapseLongOldMessages !== next.collapseLongOldMessages
    || prev.touchSwipeGestures !== next.touchSwipeGestures
    || prev.isLastAssistantMessage !== next.isLastAssistantMessage
    || prev.multiBubbleImMode !== next.multiBubbleImMode
    || prev.captioningImageKey !== next.captioningImageKey
    || prev.chapterTitle !== next.chapterTitle
    || prev.canSplit !== next.canSplit
    || prev.canMergePrev !== next.canMergePrev
    || prev.collapseCodeBlocks !== next.collapseCodeBlocks
    || prev.expandMessageActions !== next.expandMessageActions
    || prev.displayUserName !== next.displayUserName
    || prev.displayCharName !== next.displayCharName
    || prev.regexVariables !== next.regexVariables
  ) {
    return false;
  }

  // 浅比对 immersive 与 sandboxContext 字段，避免父级重建壳对象触发整屏 50 条历史气泡重渲染
  if (prev.immersive !== next.immersive) {
    if (!prev.immersive || !next.immersive) return false;
    if (
      prev.immersive.enabled !== next.immersive.enabled
      || prev.immersive.template !== next.immersive.template
      || prev.immersive.context !== next.immersive.context
      || prev.immersive.memory !== next.immersive.memory
    ) {
      return false;
    }
  }

  if (prev.sandboxContext !== next.sandboxContext) {
    if (!prev.sandboxContext || !next.sandboxContext) return false;
    if (
      prev.sandboxContext.cardId !== next.sandboxContext.cardId
      || prev.sandboxContext.branchId !== next.sandboxContext.branchId
      || prev.sandboxContext.charName !== next.sandboxContext.charName
      || prev.sandboxContext.userName !== next.sandboxContext.userName
      || prev.sandboxContext.messageId !== next.sandboxContext.messageId
      || prev.sandboxContext.messageIndex !== next.sandboxContext.messageIndex
      || prev.sandboxContext.variables !== next.sandboxContext.variables
      || prev.sandboxContext.messages !== next.sandboxContext.messages
      || prev.sandboxContext.lorebookEntries !== next.sandboxContext.lorebookEntries
    ) {
      return false;
    }
  }

  return true;
};

export const TavernMessageItem: React.FC<TavernMessageItemProps> = React.memo(({
  msg,
  isUser,
  messageSpeaker,
  isGroupScene,
  isLocated,
  fontSize,
  narrativeHighlight,
  searchQuery,
  isBookmarked,
  continuingMessageId,
  regeneratingMessageId,
  isLoading,
  aiImageGeneratingId,
  suggestionPanel,
  onNodeRef,
  onTouchStart,
  onTouchMove,
  onTouchEnd,
  onTouchCancel,
  canSwipeMessage,
  onContextMenu,
  onPreviewImage,
  onRemoveImage,
  onViewFlashImage,
  onDownloadSceneCard,
  onContinueMessage,
  onRegenerateMessage,
  onRequestSuggestions,
  onCloseSuggestions,
  onSelectSuggestion,
  onCopyMessage,
  onSpeak,
  onSaveCheckpoint,
  onGenerateAiImage,
  onSwitchCandidate,
  onDeleteCandidate,
  immersive = null,
  stRegexScripts,
  sandboxContext,
  autoExpandSandbox = true,
  messageDepth,
  translationDisplayMode = 'bilingual',
  translatingMessageId = null,
  onTranslateMessage,
  onSandboxTriggerSlash,
  onSandboxUpdateVariables,
  onSandboxSetInputText,
  onPickNativeOption,
  onSandboxSetChatMessages,
  onSandboxCreateChatMessages,
  onSandboxDeleteChatMessages,
  onSandboxInjectPrompt,
  onEditThinking,
  onCutFromMessage,
  onDismissErrorMessage,
  bulkSelectMode = false,
  isBulkSelected = false,
  onToggleBulkSelect,
  onOpenSwipeGrid,
  onCompareSwipes,
  onEditPrivateNote,
  onRewriteMessage,
  onToggleContextPin,
  onToggleHideMessage,
  collapseNewlines = false,
  autoFixMarkdown = true,
  chatDisplayMode = 'bubbles',
  showMessageIds = false,
  hideChatAvatars = false,
  floorIndex,
  markdownEscapeStrings,
  showTimestamps = false,
  reasoningAutoExpand = false,
  showHiddenReasoning = false,
  showMessageTokenCount = true,
  ttsNarrateTranslatedOnly = false,
  sandboxWritesAllowed = false,
  onRequestAllowSandboxWrites,
  forbidExternalMedia = false,
  onAllowExternalMedia,
  onDoubleClickEdit,
  doubleTapEditEnabled = true,
  collapseLongOldMessages = true,
  touchSwipeGestures = true,
  isLastAssistantMessage = false,
  multiBubbleImMode = false,
  onTriggerInlineSceneImage,
  captioningImageKey = null,
  onCaptionMessageImage,
  checkpointLabel,
  onOpenCheckpoint,
  onOpenLogprobsModal,
  chapterTitle,
  canSplit = false,
  canMergePrev = false,
  onSplitMessage,
  onMergeWithPrevious,
  onMarkChapter,
  collapseCodeBlocks = false,
  expandMessageActions = false,
  onTriggerInlineQr,
  displayUserName,
  displayCharName,
  regexVariables,
}) => {
  const [thinkingOpen, setThinkingOpen] = React.useState(reasoningAutoExpand);
  React.useEffect(() => {
    setThinkingOpen(reasoningAutoExpand);
  }, [reasoningAutoExpand]);
  React.useEffect(() => {
    const onFoldEvent = (ev: Event) => {
      const detail = (ev as CustomEvent<{ open?: boolean }>).detail;
      if (typeof detail?.open === 'boolean') setThinkingOpen(detail.open);
    };
    window.addEventListener('ycy:tavern-reasoning-fold', onFoldEvent);
    return () => window.removeEventListener('ycy:tavern-reasoning-fold', onFoldEvent);
  }, []);
  const [editingThinking, setEditingThinking] = React.useState(false);
  const [thinkingDraft, setThinkingDraft] = React.useState('');
  const [savingThinking, setSavingThinking] = React.useState(false);
  const [copiedThinking, setCopiedThinking] = React.useState(false);
  const [manualSandboxOpen, setManualSandboxOpen] = React.useState(false);
  const [showOriginalToggle, setShowOriginalToggle] = React.useState(false);
  const [showMoreActions, setShowMoreActions] = React.useState(false);
  const [showLogprobHeatmap, setShowLogprobHeatmap] = React.useState(false);
  const logprobHeatmap = React.useMemo(
    () => (!isUser && Array.isArray(msg.logprobs) && msg.logprobs.length > 0 ? analyzeLogprobsHeatmap(msg.logprobs) : null),
    [isUser, msg.logprobs],
  );
  const [longExpanded, setLongExpanded] = React.useState(false);
  const [swipeOffsetX, setSwipeOffsetX] = React.useState(0);
  const localTouchOriginRef = React.useRef<{ x: number; y: number } | null>(null);
  const estimatedMsgTokens = React.useMemo(
    () => (msg.usage?.completionTokens ?? estimateTavernTokenCount(msg.content)),
    [msg.content, msg.usage?.completionTokens],
  );
  const sandboxExpanded = autoExpandSandbox || manualSandboxOpen;
  const immersiveView = !isUser
    ? parseImmersiveStory(msg.content, { ...(immersive?.context || { protagonist: messageSpeaker.name, playerName: '', cardText: '' }), stored: true })
    : null;
  const baseVisibleText = immersiveView ? immersiveView.body : msg.content;
  const canRenderImmersiveFallback = Boolean(
    immersive?.enabled
    && !isUser
    && !msg.isOOC
    && !baseVisibleText.trim().startsWith('【旁白】')
    && !detectRichHtmlCardMarkup(baseVisibleText),
  );
  const showImmersive = Boolean(immersive?.enabled && immersiveView && (immersiveView.structured || canRenderImmersiveFallback));
  const isImmersiveUserBubble = Boolean(isUser && !msg.isOOC && immersive?.enabled);
  const sandboxCharName = sandboxContext?.charName ?? displayCharName;
  const sandboxUserName = sandboxContext?.userName ?? displayUserName;
  const sandboxVariables = sandboxContext?.variables ?? regexVariables;
  const visibleText = React.useMemo(() => {
    let next = !stRegexScripts || stRegexScripts.length === 0
      ? baseVisibleText
      : applyStRegexScripts(baseVisibleText, getStRegexScriptsForStoredMessage(stRegexScripts, msg), {
          placement: isUser ? 'user_input' : 'ai_output',
          mode: 'display',
          depth: messageDepth,
          macroContext: sandboxCharName !== undefined || sandboxUserName !== undefined || sandboxVariables !== undefined
            ? {
                char: sandboxCharName || '',
                user: sandboxUserName || '',
                variables: sandboxVariables || {},
              }
            : undefined,
        });
    const isRichHtml = detectRichHtmlCardMarkup(next);
    if (!isRichHtml && autoFixMarkdown && !isUser) {
      next = fixGeneratedMarkdown(next, true);
    }
    if (!isRichHtml && markdownEscapeStrings) {
      next = applyMarkdownEscapeStrings(next, markdownEscapeStrings);
    }
    if (!isRichHtml && collapseNewlines) {
      next = applyCollapseNewlines(next);
    }
    return next;
  }, [baseVisibleText, stRegexScripts, msg.content, msg.persistentRegexContentKey, msg.persistentRegexRuleKeys, isUser, messageDepth, sandboxCharName, sandboxUserName, sandboxVariables, collapseNewlines, autoFixMarkdown, markdownEscapeStrings]);
  const showSandboxHtml = !isUser && !showImmersive && Boolean(sandboxContext) && detectRichHtmlCardMarkup(visibleText);
  const msgScopeId = React.useMemo(() => msg.id.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 48) || 'msg', [msg.id]);
  const scopedStyleResult = React.useMemo(
    () => (!showSandboxHtml && !isUser ? extractScopedInlineStyles(visibleText, msgScopeId) : { cleanedText: visibleText, scopedCss: '' }),
    [showSandboxHtml, isUser, visibleText, msgScopeId],
  );
  const displayProseText = scopedStyleResult.cleanedText;
  const scopedInlineCss = scopedStyleResult.scopedCss;
  const copyPlainText = React.useMemo(
    () => (showSandboxHtml ? (extractPlainTextFromHtml(displayProseText) || displayProseText) : displayProseText),
    [showSandboxHtml, displayProseText],
  );
  const mixedSegments = React.useMemo(
    () => (showSandboxHtml ? splitMixedProseAndHtmlSandboxes(visibleText) : []),
    [showSandboxHtml, visibleText],
  );
  const sandboxHtmlCount = React.useMemo(
    () => mixedSegments.filter((seg) => seg.kind === 'sandbox_html').length,
    [mixedSegments],
  );
  const isLocalGeneratedImage = msg.flashImage?.kind === 'generated';
  const isAiGeneratedImage = msg.flashImage?.kind === 'ai';
  const isPersistentImage = isLocalGeneratedImage || isAiGeneratedImage;
  const formatCompactTokens = (n?: number) => (typeof n === 'number' ? (n >= 1000 ? `${(n / 1000).toFixed(1)}k` : String(n)) : '');
  const actionBtnClass = showImmersive
    ? 'inline-flex items-center justify-center rounded-full p-2 min-h-[32px] min-w-[32px] text-rose-200/75 hover:bg-white/10 hover:text-amber-200 transition-colors disabled:cursor-wait disabled:opacity-40'
    : 'inline-flex items-center justify-center rounded-full p-2 min-h-[32px] min-w-[32px] hover:bg-pink-50 hover:text-pink-600 transition-colors disabled:cursor-wait disabled:opacity-50';

  const isDocumentMode = chatDisplayMode === 'document' && !showImmersive;
  const wrapOldProse = (prose: React.ReactNode, length: number) => {
    const canCollapse = collapseLongOldMessages && typeof messageDepth === 'number'
      && messageDepth >= 2 && !searchQuery.trim() && length > 1200;
    if (!canCollapse) return prose;
    return (
      <div>
        <div className="relative">
          <div className={longExpanded ? undefined : 'max-h-72 overflow-hidden'}>{prose}</div>
          {!longExpanded && (
            <div className={`pointer-events-none absolute inset-x-0 bottom-0 h-14 bg-gradient-to-t ${showImmersive ? 'from-slate-950/80' : 'from-[var(--surface-strong,#ffffff)]/90'} to-transparent`} />
          )}
        </div>
        <button type="button" data-no-double-tap="true" aria-expanded={longExpanded}
          onClick={() => setLongExpanded((value) => !value)}
          className="mt-1.5 inline-flex items-center gap-1 rounded-full border border-pink-200/90 bg-pink-50/85 px-2.5 py-0.5 text-[9.5px] font-bold text-pink-700 hover:bg-pink-100">
          {longExpanded ? '收起长楼层' : `📖 展开全文（约 ${length} 字）`}
        </button>
      </div>
    );
  };

  const messageRow = (
    <div
      ref={chapterTitle ? undefined : ((node) => onNodeRef(msg.id, node))}
      style={{ contain: 'layout style' }}
      className={`flex ${isDocumentMode ? 'justify-stretch w-full' : (isUser ? 'justify-end' : 'justify-start')} ${showImmersive || isDocumentMode ? 'w-full' : 'gap-2'} ${isLocated ? 'ring-2 ring-amber-500 rounded-2xl' : ''} ${bulkSelectMode && isBulkSelected ? 'rounded-2xl bg-pink-50/70 ring-1 ring-pink-300 p-1' : ''}`}
    >
      {bulkSelectMode && onToggleBulkSelect && (
        <button
          type="button"
          onClick={() => onToggleBulkSelect(msg.id)}
          aria-label={isBulkSelected ? '取消选中消息' : '选中消息'}
          className={`mt-2 flex h-5 w-5 shrink-0 items-center justify-center rounded-md border transition ${
            isBulkSelected ? 'border-pink-500 bg-pink-500 text-white' : 'border-slate-300 bg-white text-transparent hover:border-pink-400'
          }`}
        >
          <Check className="h-3.5 w-3.5" />
        </button>
      )}
      {!isUser && !showImmersive && !hideChatAvatars && !isDocumentMode && (
        <div className="tavern-msg-avatar w-8 h-8 rounded-full bg-pink-50 border border-white/90 flex items-center justify-center text-lg shrink-0 overflow-hidden shadow-xs">
          <TavernAvatar avatar={resolveActiveCardSprite(messageSpeaker, msg.emotion)} name={messageSpeaker.name} />
        </div>
      )}

      <div
        onTouchStart={(event) => {
          if (event.touches.length !== 1 || blocksTavernMessageGesture(event.target, event.currentTarget)) { localTouchOriginRef.current = null; onTouchCancel(); return; }
          const t = event.touches[0];
          if (t && !isUser && touchSwipeGestures && (canSwipeMessage?.() ?? !isLoading) && (isLastAssistantMessage || Boolean(msg.candidateReplies && msg.candidateReplies.length > 1))) {
            localTouchOriginRef.current = { x: t.clientX, y: t.clientY };
          }
          onTouchStart(event, msg);
        }}
        onTouchMove={(event) => {
          onTouchMove(event);
          const origin = localTouchOriginRef.current;
          const t = event.touches[0];
          if (event.touches.length !== 1 || blocksTavernMessageGesture(event.target, event.currentTarget) || !(canSwipeMessage?.() ?? !isLoading)) {
            onTouchCancel();
            localTouchOriginRef.current = null;
            setSwipeOffsetX(0);
          } else if (origin && t) {
            const dx = t.clientX - origin.x;
            const dy = t.clientY - origin.y;
            if (Math.abs(dx) > 14 && Math.abs(dx) > Math.abs(dy) * 1.5) {
              setSwipeOffsetX(Math.max(-26, Math.min(26, Math.round(dx * 0.32))));
            } else if (Math.abs(dy) > 18) {
              onTouchCancel();
              localTouchOriginRef.current = null;
              setSwipeOffsetX(0);
            }
          }
        }}
        onTouchEnd={(event) => {
          localTouchOriginRef.current = null;
          if (swipeOffsetX !== 0) setSwipeOffsetX(0);
          if (blocksTavernMessageGesture(event.target, event.currentTarget)) { onTouchCancel(); return; }
          onTouchEnd(event, msg.id, Boolean(msg.candidateReplies && msg.candidateReplies.length > 1));
        }}
        onTouchCancel={() => {
          localTouchOriginRef.current = null;
          if (swipeOffsetX !== 0) setSwipeOffsetX(0);
          onTouchCancel();
        }}
        onDoubleClick={(event) => {
          if (!doubleTapEditEnabled || !onDoubleClickEdit || isLoading) return;
          if (blocksTavernMessageGesture(event.target, event.currentTarget, true)) return;
          onDoubleClickEdit(msg);
        }}
        onContextMenu={(event) => {
          event.preventDefault();
          onContextMenu(event, msg);
        }}
        style={swipeOffsetX !== 0 ? { transform: `translateX(${swipeOffsetX}px)`, transition: 'transform 60ms ease-out' } : undefined}
        className={`${
          showImmersive
            ? 'w-full max-w-full border story-template-message rounded-xl px-3.5 py-3'
            : isDocumentMode
              ? 'w-full max-w-full rounded-xl border-b border-pink-100/80 px-3.5 py-2.5'
              : 'max-w-[85%] rounded-2xl p-3'
        } min-w-0 text-xs leading-relaxed space-y-2 relative ${msg.hiddenFromAi ? 'opacity-60 ring-1 ring-dashed ring-slate-400/70' : ''} ${
          showImmersive
            ? 'shadow-[0_14px_34px_rgba(18,5,10,.38)]'
            : isDocumentMode
              ? isUser
                ? 'tavern-document-user bg-pink-50/45 border-l-2 border-l-pink-400 text-slate-800'
                : 'tavern-document-ai bg-white/85 border-l-2 border-l-slate-300 text-slate-800'
              : isUser
            ? msg.isOOC
              ? 'bg-slate-100/95 text-slate-700 border border-slate-300/80 italic shadow-sm'
              : isImmersiveUserBubble
                ? 'border story-template-user shadow-[0_8px_20px_rgba(24,6,14,.32)]'
                : 'liquid-bubble-user shadow-md'
            : msg.isSeseBoosted
            ? 'liquid-bubble-sese text-slate-900 shadow-md'
            : 'liquid-bubble-ai text-slate-800 shadow-md'
        }`}
      >
        {Math.abs(swipeOffsetX) >= 14 && (
          <div
            data-testid="tavern-swipe-hint-pill"
            className={`pointer-events-none absolute top-2 z-20 rounded-full border px-2 py-0.5 text-[9.5px] font-black shadow-sm backdrop-blur-sm ${
              swipeOffsetX > 0
                ? 'left-2 border-indigo-200 bg-indigo-50/95 text-indigo-700'
                : 'right-2 border-pink-200 bg-pink-50/95 text-pink-700'
            }`}
          >
            {swipeOffsetX > 0
              ? '← 上一候选'
              : (msg.candidateReplies && msg.candidateReplies.length > 1 && (msg.activeCandidateIndex ?? 0) < msg.candidateReplies.length - 1
                ? '下一候选 →'
                : '✨ 松手重摇')}
          </div>
        )}
        {(isDocumentMode || (showMessageIds && typeof floorIndex === 'number') || (showTimestamps && Boolean(msg.timestamp)) || (showMessageTokenCount && isUser)) && !showImmersive && (
          <div className="flex items-center justify-between gap-2 text-[9.5px] text-slate-500">
            <div className="flex items-center gap-1.5 min-w-0">
              {isDocumentMode && !hideChatAvatars && !isUser && (
                <div className="w-5 h-5 rounded-md bg-pink-50 border border-pink-100 flex items-center justify-center text-xs shrink-0 overflow-hidden">
                  <TavernAvatar avatar={resolveActiveCardSprite(messageSpeaker, msg.emotion)} name={messageSpeaker.name} />
                </div>
              )}
              {isDocumentMode && (
                <span className={`tavern-document-name font-black truncate ${isUser ? 'text-pink-600' : 'text-slate-700'}`}>
                  {isUser ? (sandboxContext?.userName || displayUserName || '你') : messageSpeaker.name}
                </span>
              )}
            </div>
            <div className="flex shrink-0 items-center gap-1.5">
              {showTimestamps && Boolean(msg.timestamp) && (
                <span className="font-mono text-[8.5px] text-slate-400">
                  {new Date(msg.timestamp!).toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit', hour12: false })}
                </span>
              )}
              {showMessageTokenCount && isUser && (
                <span title="本条消息估算 Token 数" className="font-mono text-[8.5px] text-slate-400">
                  ~{formatCompactTokens(estimatedMsgTokens)} tok
                </span>
              )}
              {showMessageIds && typeof floorIndex === 'number' && (
                <span className="rounded-md bg-slate-100 px-1.5 py-0.5 font-mono text-[8.5px] font-bold text-slate-500">
                  #{floorIndex}
                </span>
              )}
            </div>
          </div>
        )}
        {showImmersive && (
          <div className="flex items-center justify-between gap-2 border-b border-rose-200/15 pb-2">
            <div className="flex items-center gap-2 min-w-0">
              <div className="w-6 h-6 rounded-lg bg-rose-950/80 border border-amber-200/30 flex items-center justify-center text-sm shrink-0 overflow-hidden shadow-xs">
                <TavernAvatar avatar={resolveActiveCardSprite(messageSpeaker, msg.emotion)} name={messageSpeaker.name} />
              </div>
              <span className="truncate text-[11px] font-bold tracking-wide text-amber-200/95">
                {messageSpeaker.name}
              </span>
            </div>
            <span className="shrink-0 text-[9px] font-mono tracking-widest text-rose-200/55 uppercase">
              IMMERSIVE
            </span>
          </div>
        )}
        {msg.hiddenFromAi && (
          onToggleHideMessage ? (
            <button
              type="button"
              onClick={() => onToggleHideMessage(msg.id)}
              title="点击恢复本楼层对 AI 可见"
              data-msg-unhide-badge="true"
              className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[8.5px] font-bold transition ${showImmersive ? 'bg-white/10 text-rose-200 border border-white/15 hover:bg-white/20' : 'bg-slate-100 text-slate-600 border border-slate-200 hover:bg-emerald-50 hover:border-emerald-200 hover:text-emerald-700'}`}
            >
              <EyeOff className="h-2.5 w-2.5" />已对 AI 隐藏 · 点击恢复
            </button>
          ) : (
            <span className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[8.5px] font-bold ${showImmersive ? 'bg-white/10 text-rose-200 border border-white/15' : 'bg-slate-100 text-slate-600 border border-slate-200'}`}>
              <EyeOff className="h-2.5 w-2.5" />已对 AI 隐藏（不计入上下文）
            </span>
          )
        )}
        {msg.isOOC && <span className="text-[9px] font-mono text-cyan-700 block mb-0.5">[OOC 戏外发言]</span>}
        {msg.isSeseBoosted && <span className="text-[9px] font-mono text-pink-600 font-bold block mb-0.5">🔥 [狂暴瑟瑟增强回复]</span>}
        {!isUser && isGroupScene && <span className="text-[9px] font-mono text-violet-700 block mb-0.5">{messageSpeaker.name} 发言</span>}

        {!isUser && (Boolean(msg.thinking?.trim()) || editingThinking || (!isTavernErrorMessage(msg) && showHiddenReasoning)) && (
          <div className={`rounded-xl border text-[10px] overflow-hidden ${showImmersive ? 'border-rose-300/25 bg-black/25 text-rose-100/90' : 'border-purple-200/80 bg-purple-50/50 text-slate-600'}`}>
            <div className="flex items-center justify-between gap-1 px-2.5 py-1.5">
              <button
                type="button"
                aria-expanded={thinkingOpen}
                onClick={() => setThinkingOpen((open) => !open)}
                className="flex min-w-0 flex-1 items-center justify-between gap-2 text-left font-bold hover:opacity-80 transition-opacity"
              >
                <span className="flex shrink-0 items-center gap-1.5 whitespace-nowrap">
                  <Brain className={`h-3 w-3 shrink-0 ${showImmersive ? 'text-amber-300' : 'text-purple-500'}`} />
                  <span>思考过程</span>
                </span>
                <span className="flex min-w-0 items-center gap-1.5">
                  <span
                    data-thinking-meta-chip="true"
                    className={`truncate rounded-full px-1.5 py-0.5 font-mono text-[9px] font-bold whitespace-nowrap ${
                      showImmersive ? 'bg-white/10 text-amber-200' : 'bg-purple-100/80 text-purple-700'
                    }`}
                  >
                    {msg.thinking?.trim()
                      ? `${msg.thinking.trim().length}字${typeof msg.thinkingDurationMs === 'number' && msg.thinkingDurationMs > 0 ? ` · ${(msg.thinkingDurationMs / 1000).toFixed(1)}s` : ''}`
                      : '已隐藏 / 无内容'}
                  </span>
                  <ChevronDown className={`h-3 w-3 shrink-0 transition-transform ${thinkingOpen ? 'rotate-180' : ''}`} />
                </span>
              </button>
              {thinkingOpen && !editingThinking && Boolean(msg.thinking?.trim()) && (
                <button
                  type="button"
                  data-copy-thinking-btn="true"
                  title="复制思考过程"
                  onClick={() => {
                    const text = msg.thinking?.trim() || '';
                    if (!text || typeof navigator === 'undefined' || !navigator.clipboard) return;
                    void navigator.clipboard.writeText(text).then(() => {
                      setCopiedThinking(true);
                      window.setTimeout(() => setCopiedThinking(false), 1600);
                    }).catch(() => {});
                  }}
                  className="rounded-md p-1 opacity-70 hover:opacity-100 hover:bg-black/5"
                >
                  {copiedThinking ? <Check className="h-3 w-3 text-emerald-500" /> : <Copy className="h-3 w-3" />}
                </button>
              )}
              {onEditThinking && thinkingOpen && !editingThinking && (
                <button
                  type="button"
                  title="编辑或清空思维链"
                  onClick={() => {
                    setThinkingDraft(msg.thinking || '');
                    setEditingThinking(true);
                  }}
                  className="rounded-md p-1 opacity-70 hover:opacity-100 hover:bg-black/5"
                >
                  <Pencil className="h-3 w-3" />
                </button>
              )}
            </div>
            {thinkingOpen && (
              editingThinking && onEditThinking ? (
                <div className={`border-t p-2 space-y-1.5 ${showImmersive ? 'border-rose-300/20 bg-black/30' : 'border-purple-200/60 bg-white/90'}`}>
                  <textarea
                    value={thinkingDraft}
                    onChange={(e) => setThinkingDraft(e.target.value)}
                    rows={5}
                    className={`w-full rounded-lg border p-1.5 font-mono text-[9.5px] leading-relaxed focus:outline-none ${showImmersive ? 'border-rose-300/30 bg-black/40 text-rose-100' : 'border-purple-200 bg-white text-slate-700'}`}
                    placeholder="编辑思维链内容（留空保存即移除）"
                  />
                  <div className="flex items-center justify-end gap-1.5">
                    <button
                      type="button"
                      onClick={() => setEditingThinking(false)}
                      className="rounded-lg px-2 py-0.5 text-[9px] font-bold opacity-75 hover:opacity-100"
                    >
                      取消
                    </button>
                    <button
                      type="button"
                      disabled={savingThinking}
                      onClick={async () => {
                        if (savingThinking) return;
                        setSavingThinking(true);
                        try {
                          if (await onEditThinking(msg.id, thinkingDraft.trim())) setEditingThinking(false);
                        } finally {
                          setSavingThinking(false);
                        }
                      }}
                      className="inline-flex items-center gap-1 rounded-lg bg-purple-600 px-2 py-0.5 text-[9px] font-bold text-white hover:bg-purple-700"
                    >
                      <Check className="h-2.5 w-2.5" />保存
                    </button>
                  </div>
                </div>
              ) : (
                <div className={`border-t px-2.5 py-2 whitespace-pre-wrap font-mono text-[9.5px] leading-relaxed max-h-60 overflow-y-auto space-y-2 ${showImmersive ? 'border-rose-300/20 text-rose-100/80' : 'border-purple-200/60 text-slate-600 bg-white/70'}`}>
                  <div>{msg.thinking}</div>
                  {msg.translatedThinking && (
                    <div className={`rounded-lg border px-2 py-1.5 font-sans text-[10px] leading-relaxed ${showImmersive ? 'border-amber-300/30 bg-amber-950/30 text-amber-100' : 'border-sky-200/80 bg-sky-50/75 text-slate-700'}`}>
                      <div className="mb-0.5 flex items-center gap-1 text-[8.5px] font-bold text-sky-700">
                        <Languages className="h-2.5 w-2.5" />思考过程译文
                      </div>
                      {msg.translatedThinking}
                    </div>
                  )}
                </div>
              )
            )}
          </div>
        )}

        {!isUser && Array.isArray(msg.toolCalls) && msg.toolCalls.length > 0 && (() => {
          const shockTraces = msg.toolCalls.filter((t: any) => isShockHardwareToolName(t?.name));
          const otherTraces = msg.toolCalls.filter((t: any) => !isShockHardwareToolName(t?.name));
          return (
            <div className="mb-2 space-y-1.5">
              {shockTraces.length > 0 && (
                <div className="flex flex-wrap items-center gap-1.5">
                  {shockTraces.map((trace: any, idx: number) => {
                    const isStop = trace?.name === 'emergency_stop';
                    const failed = trace?.success === false;
                    return (
                      <span
                        key={`shock_badge_${trace?.name || 'hw'}_${idx}`}
                        title={String(trace?.summary || '')}
                        className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[9.5px] font-black shadow-xs ${
                          failed
                            ? 'border-rose-300 bg-rose-50 text-rose-700'
                            : isStop
                              ? 'border-amber-300 bg-amber-50 text-amber-800'
                              : showImmersive
                                ? 'border-pink-400/50 bg-pink-950/60 text-pink-100'
                                : 'border-pink-200 bg-gradient-to-r from-pink-50 to-fuchsia-50 text-pink-800'
                        }`}
                      >
                        <span>{formatShockBadgeLabel(String(trace?.name || ''), trace?.args)}</span>
                        {failed && <span className="rounded bg-rose-200/80 px-1 text-[8px]">已拦截</span>}
                      </span>
                    );
                  })}
                </div>
              )}
              {otherTraces.length > 0 && (
                <details className={`rounded-xl border text-[10px] overflow-hidden ${showImmersive ? 'border-teal-300/30 bg-black/25 text-teal-100/90' : 'border-teal-200/80 bg-teal-50/60 text-teal-900'}`}>
                  <summary className="flex cursor-pointer list-none items-center justify-between gap-2 px-2.5 py-1.5 font-bold select-none">
                    <span className="inline-flex items-center gap-1.5">
                      <span>🔧 工具调用轨迹（{otherTraces.length} 次）</span>
                      <span className="font-mono text-[9px] opacity-75">
                        {otherTraces.map((t: any) => String(t?.name || 'tool')).slice(0, 3).join(' · ')}
                        {otherTraces.length > 3 ? '…' : ''}
                      </span>
                    </span>
                    <ChevronDown className="h-3 w-3 shrink-0 opacity-70" />
                  </summary>
                  <div className={`space-y-1.5 border-t px-2.5 py-2 ${showImmersive ? 'border-teal-300/20' : 'border-teal-200/60 bg-white/75'}`}>
                    {otherTraces.map((trace: any, idx: number) => (
                      <div key={`${trace?.name || 'tool'}_${idx}`} className="rounded-lg border border-teal-100/80 bg-white/80 p-1.5 text-[9.5px] text-slate-700 space-y-0.5">
                        <div className="flex flex-wrap items-center justify-between gap-1 font-bold">
                          <span className="font-mono text-teal-700">{String(trace?.name || 'tool')}</span>
                          <span className={`rounded px-1.5 py-0.5 text-[8.5px] ${trace?.success === false ? 'bg-rose-100 text-rose-700' : 'bg-emerald-100 text-emerald-700'}`}>
                            {trace?.source === 'mcp' ? 'MCP · ' : ''}{trace?.success === false ? '失败' : '成功'}
                          </span>
                        </div>
                        {trace?.args && Object.keys(trace.args).length > 0 && (
                          <div className="truncate font-mono text-[8.5px] text-slate-500">
                            入参：{JSON.stringify(trace.args).slice(0, 140)}
                          </div>
                        )}
                        {trace?.summary && (
                          <div className="whitespace-pre-wrap text-[9px] leading-relaxed text-slate-700 max-h-24 overflow-y-auto">
                            {String(trace.summary).slice(0, 400)}
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                </details>
              )}
            </div>
          );
        })()}

        {Array.isArray((msg as any).audios) && (msg as any).audios.length > 0 ? (
          <React.Suspense fallback={<div className="my-1.5 h-10 rounded-xl bg-pink-50/60 animate-pulse" />}>
            <div className="my-1.5 space-y-1.5">
              {((msg as any).audios as Array<{ name?: string; dataUrl?: string }>).map((audio, aIdx) => (
                audio?.dataUrl ? (
                  <TavernAudioPlayer
                    key={`msg_audio_${aIdx}_${audio.name || 'clip'}`}
                    src={audio.dataUrl}
                    title={audio.name || `语音附件 ${aIdx + 1}`}
                    isDark={showImmersive}
                  />
                ) : null
              ))}
            </div>
          </React.Suspense>
        ) : Array.isArray((msg as any).audioLabels) && (msg as any).audioLabels.length > 0 ? (
          <div className="my-1.5 flex flex-wrap gap-1.5">
            {((msg as any).audioLabels as string[]).map((label, aIdx) => (
              <span
                key={`msg_audio_lbl_${aIdx}`}
                className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[9.5px] font-bold ${
                  showImmersive
                    ? 'border-white/25 bg-black/35 text-white'
                    : isUser
                      ? 'border-white/40 bg-white/20 text-white'
                      : 'border-pink-200 bg-pink-50 text-pink-700'
                }`}
              >
                🎵 {label}
              </span>
            ))}
          </div>
        ) : null}

        {msg.images && msg.images.length > 0 && (
          <div className="flex flex-wrap gap-2 my-1.5">
            {msg.images.map((img: string, i: number) => {
              if (!isUser && forbidExternalMedia && isRemoteExternalMediaUrl(img)) {
                return (
                  <div
                    key={i}
                    className="flex items-center gap-2 rounded-xl border border-amber-200 bg-amber-50/80 px-2.5 py-1.5 text-[10.5px] text-amber-900"
                  >
                    <span>🔒 已拦截外部图片</span>
                    {onAllowExternalMedia && (
                      <button
                        type="button"
                        onClick={onAllowExternalMedia}
                        className="rounded-md border border-amber-300 bg-white px-1.5 py-0.5 text-[9.5px] font-bold text-amber-800 hover:bg-amber-100"
                      >
                        信任本卡
                      </button>
                    )}
                  </div>
                );
              }
              return (
                <div key={i} className="relative group/img inline-block">
                  <img
                    src={img}
                    alt={isUser ? '发送的图片' : '模型生成的内联插图'}
                    loading="lazy"
                    onClick={() => onPreviewImage(img)}
                    className={`${isUser ? 'max-h-36 max-w-48 border-white/20' : 'max-h-72 max-w-full border-pink-200/70 shadow-sm'} rounded-xl object-contain border cursor-pointer hover:opacity-90 transition-opacity`}
                  />
                  {onCaptionMessageImage && (
                    <button
                      type="button"
                      disabled={captioningImageKey === `${msg.id}::${i}`}
                      onClick={(e) => {
                        e.stopPropagation();
                        onCaptionMessageImage(msg, i);
                      }}
                      title={msg.imageCaptions?.[i] ? '重新识图并更新此图记忆' : '为此历史图片补配 AI 画面描述'}
                      className="absolute bottom-1.5 right-1.5 rounded-full border border-white/25 bg-slate-950/75 px-2 py-0.5 text-[9px] font-bold text-white shadow-sm backdrop-blur-md transition hover:bg-indigo-600 disabled:opacity-60"
                    >
                      {captioningImageKey === `${msg.id}::${i}`
                        ? '识图中…'
                        : (msg.imageCaptions?.[i] ? '🔍 重配识图' : '🔍 识图')}
                    </button>
                  )}
                  {isUser && (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onRemoveImage(msg.id, i);
                      }}
                      title="移除此图片附件"
                      aria-label="移除此图片附件"
                      className="absolute -top-1.5 -right-1.5 bg-rose-600/90 hover:bg-rose-500 text-white rounded-full p-1 shadow-md opacity-80 hover:opacity-100 transition-opacity"
                    >
                      <X className="w-2.5 h-2.5" />
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        )}

        {showImmersive && immersiveView && immersive ? (
          <div className="space-y-2">
            <React.Suspense fallback={<div className="h-24 rounded-2xl bg-slate-900/35 animate-pulse" />}>
              <ImmersiveStoryCard
                view={immersiveView}
                wrapProse={wrapOldProse}
                memory={immersive.memory}
                template={immersive.template}
                onPickMove={immersive.onPickMove}
                onOpenGroupSettings={immersive.onOpenGroupSettings}
                fontSize={fontSize}
                searchQuery={searchQuery}
                forbidExternalMedia={!isUser && forbidExternalMedia}
                onAllowExternalMedia={onAllowExternalMedia}
              />
            </React.Suspense>
            {msg.translatedContent && (
              <div className="rounded-xl border border-amber-300/25 bg-black/30 px-3 py-2 text-rose-100">
                <div className="mb-1 flex items-center gap-1 text-[9px] font-bold text-amber-200/90">
                  <Languages className="h-3 w-3" />译文
                </div>
                <div className="whitespace-pre-wrap font-sans leading-relaxed" style={{ fontSize, lineHeight: 1.7 }}>
                  <TavernMessageContent
                    content={msg.translatedContent}
                    searchQuery={searchQuery}
                    enabled={narrativeHighlight}
                    isUser={false}
                    isDark={true}
                    forbidExternalMedia={!isUser && forbidExternalMedia}
                    onAllowExternalMedia={onAllowExternalMedia}
                  />
                </div>
              </div>
            )}
          </div>
        ) : showSandboxHtml && sandboxContext ? (
          <div className="space-y-2">
            {mixedSegments.map((seg, segIdx) => {
              if (seg.kind === 'prose') {
                if (!cleanTavernDisplayMarkup(seg.content)) return null;
                return (
                  <div
                    key={`prose_${segIdx}`}
                    data-tavern-original-prose
                    className="whitespace-pre-wrap [overflow-wrap:anywhere]"
                    style={{
                      fontSize: `var(--tavern-prose-size, ${fontSize}px)`,
                      lineHeight: 'var(--tavern-prose-lh, 1.65)',
                      fontFamily: 'var(--tavern-prose-font, inherit)',
                    }}
                  >
                    <TavernMessageContent
                      content={seg.content}
                      searchQuery={searchQuery}
                      enabled={narrativeHighlight}
                      isUser={false}
                      isDark={false}
                      onSelectOption={onPickNativeOption}
                      forbidExternalMedia={forbidExternalMedia}
                      onAllowExternalMedia={onAllowExternalMedia}
                      onPreviewImage={onPreviewImage}
                    />
                  </div>
                );
              }
              if (seg.kind === 'inline_image') {
                if (forbidExternalMedia && isRemoteExternalMediaUrl(seg.src)) {
                  return (
                    <div key={`img_${segIdx}`} className="my-1 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-200 bg-amber-50/80 px-3 py-2 text-[11px] text-amber-900">
                      <span>🔒 已拦截外部图片（防止追踪与 IP 泄露）</span>
                      {onAllowExternalMedia && (
                        <button
                          type="button"
                          onClick={onAllowExternalMedia}
                          className="rounded-lg border border-amber-300 bg-white px-2 py-0.5 text-[10px] font-bold text-amber-800 hover:bg-amber-100"
                        >
                          信任本角色卡外链
                        </button>
                      )}
                    </div>
                  );
                }
                return (
                  <div key={`img_${segIdx}`} className="flex justify-center my-1">
                    <img
                      src={seg.src}
                      alt={seg.alt}
                      loading="lazy"
                      onClick={() => onPreviewImage(seg.src)}
                      className="max-h-80 w-auto max-w-full rounded-xl border border-pink-200/60 object-contain shadow-sm cursor-pointer hover:opacity-95 transition-opacity"
                    />
                  </div>
                );
              }
              if (!sandboxExpanded) return null;
              const safeSandboxHtml = forbidExternalMedia
                ? blockExternalMediaInMarkup(seg.html, true).content
                : seg.html;
              return (
                <React.Suspense
                  key={`sb_${segIdx}`}
                  fallback={<div className="h-20 rounded-xl border border-pink-100 bg-pink-50/40 animate-pulse" />}
                >
                  <TavernSandboxFrame
                    html={safeSandboxHtml}
                    context={sandboxContext}
                    allowWrites={sandboxWritesAllowed}
                    onRequestAllowWrites={onRequestAllowSandboxWrites}
                    forbidExternalMedia={forbidExternalMedia}
                    onTriggerSlash={onSandboxTriggerSlash}
                    onUpdateVariables={onSandboxUpdateVariables}
                    onSetInputText={onSandboxSetInputText}
                    onSetChatMessages={onSandboxSetChatMessages}
                    onCreateChatMessages={onSandboxCreateChatMessages}
                    onDeleteChatMessages={onSandboxDeleteChatMessages}
                    onInjectPrompt={onSandboxInjectPrompt}
                  />
                </React.Suspense>
              );
            })}
            {sandboxHtmlCount > 0 && !sandboxExpanded && (
              <button
                type="button"
                onClick={() => setManualSandboxOpen(true)}
                className="flex w-full items-center justify-between gap-2 rounded-xl border border-pink-200/80 bg-pink-50/60 px-3 py-2 text-left text-[10.5px] font-bold text-pink-800 hover:bg-pink-100/70 transition"
              >
                <span>🧩 历史前端交互组件（共 {sandboxHtmlCount} 块，已折叠省内存）</span>
                <span className="shrink-0 rounded-lg bg-white px-2 py-0.5 text-[9.5px] text-pink-600 shadow-xs">点击展开</span>
              </button>
            )}
            {sandboxHtmlCount > 0 && sandboxExpanded && !autoExpandSandbox && (
              <button
                type="button"
                onClick={() => setManualSandboxOpen(false)}
                className="rounded-lg border border-slate-200 bg-white/80 px-2 py-0.5 text-[9px] font-bold text-slate-500 hover:text-slate-700"
              >
                收起历史交互组件（释放内存）
              </button>
            )}
            {isBookmarked && (
              <span className="inline-flex items-center text-amber-400 align-middle" title="已收藏">
                <Bookmark className="h-3 w-3 fill-amber-400/80" />
              </span>
            )}
            {checkpointLabel && (
              <button
                type="button"
                onClick={(e) => { e.stopPropagation(); onOpenCheckpoint?.(); }}
                title={`静默存档点：${checkpointLabel}（点击打开时间线）`}
                className="ml-1 inline-flex items-center gap-0.5 rounded-full border border-emerald-200 bg-emerald-50 px-1.5 py-0.5 text-[9px] font-bold text-emerald-700 align-middle hover:bg-emerald-100"
              >
                <span>🚩</span>
                <span className="max-w-[96px] truncate">{checkpointLabel}</span>
              </button>
            )}
            {logprobHeatmap && logprobHeatmap.tokenCount > 0 && (
              <button
                type="button"
                onClick={(e) => { e.stopPropagation(); setShowLogprobHeatmap((v) => !v); }}
                title={`ST 词元置信度热力图 · 平均确信 ${logprobHeatmap.avgConfidencePct}% · 困惑度 PPL ${logprobHeatmap.perplexity}（${logprobHeatmap.qualityLabel}）`}
                className={`ml-1 inline-flex items-center gap-1 rounded-full border px-1.5 py-0.5 text-[9px] font-bold align-middle transition ${
                  showLogprobHeatmap
                    ? 'border-violet-400 bg-violet-100 text-violet-800'
                    : 'border-slate-200 bg-white/85 text-slate-600 hover:border-violet-300 hover:text-violet-700'
                }`}
              >
                <span>🌡️ {logprobHeatmap.avgConfidencePct}%</span>
                <span className="font-mono text-[8px] opacity-80">PPL {logprobHeatmap.perplexity}</span>
              </button>
            )}
            {showLogprobHeatmap && logprobHeatmap && logprobHeatmap.tokenCount > 0 && (
              <div className="mt-1.5 rounded-xl border border-violet-200/80 bg-white/95 p-2 text-[10.5px] leading-relaxed shadow-xs">
                <div className="mb-1.5 flex flex-wrap items-center justify-between gap-1 text-[9px] text-slate-500">
                  <span className="font-bold text-violet-700">
                    🌡️ 词元概率热力图 · {logprobHeatmap.qualityLabel}（低确信 {logprobHeatmap.lowConfidenceCount} 词）
                  </span>
                  <div className="flex items-center gap-1.5">
                    <span className="rounded bg-emerald-100 px-1 text-emerald-800">高</span>
                    <span className="rounded bg-amber-100 px-1 text-amber-800">中</span>
                    <span className="rounded bg-rose-200 px-1 text-rose-900">疑/幻觉</span>
                    {onOpenLogprobsModal && (
                      <button
                        type="button"
                        onClick={(e) => { e.stopPropagation(); onOpenLogprobsModal(msg); }}
                        className="rounded border border-violet-300 bg-violet-50 px-1.5 py-0.5 font-bold text-violet-700 hover:bg-violet-100"
                      >
                        分歧词重续
                      </button>
                    )}
                  </div>
                </div>
                <div className="flex flex-wrap gap-0.5 font-sans">
                  {logprobHeatmap.tokens.slice(0, 260).map((tk) => (
                    <button
                      key={tk.index}
                      type="button"
                      onClick={(e) => { e.stopPropagation(); onOpenLogprobsModal?.(msg); }}
                      title={`#${tk.index + 1} "${tk.token}" · 概率 ${tk.pct}% (logprob ${tk.logprob.toFixed(2)})${tk.topAlternatives.length > 0 ? ` · Top: ${tk.topAlternatives.map((a) => `${a.token}(${a.pct}%)`).join(', ')}` : ''}`}
                      className={`rounded border px-0.5 leading-snug transition hover:ring-1 hover:ring-violet-400 ${tk.chipClass}`}
                    >
                      {tk.token.replace(/\n/g, '↵')}
                    </button>
                  ))}
                  {logprobHeatmap.tokens.length > 260 && (
                    <span className="text-[9px] text-slate-400">…共 {logprobHeatmap.tokens.length} 词，点击「分歧词重续」查看全部</span>
                  )}
                </div>
              </div>
            )}
            {msg.translatedContent && (
              <div data-tavern-translation className="tavern-translation rounded-xl border px-2.5 py-2">
                <div className="mb-1 flex items-center gap-1 text-[9px] font-bold text-sky-700">
                  <Languages className="h-3 w-3" />译文
                </div>
                <div
                  className="whitespace-pre-wrap"
                  style={{
                    fontSize: `var(--tavern-prose-size, ${fontSize}px)`,
                    lineHeight: 'var(--tavern-prose-lh, 1.65)',
                    fontFamily: 'var(--tavern-prose-font, inherit)',
                  }}
                >
                  <TavernMessageContent
                    content={msg.translatedContent}
                    searchQuery={searchQuery}
                    enabled={narrativeHighlight}
                    isUser={false}
                    isDark={false}
                    forbidExternalMedia={!isUser && forbidExternalMedia}
                    onAllowExternalMedia={onAllowExternalMedia}
                  />
                </div>
              </div>
            )}
          </div>
        ) : msg.content ? (
          <div className="space-y-1.5" data-tavern-msg-scope={scopedInlineCss ? msgScopeId : undefined}>
            {scopedInlineCss && <style data-tavern-inline-style="">{scopedInlineCss}</style>}
            {(!msg.translatedContent || translationDisplayMode === 'bilingual' || showOriginalToggle) && (() => {
              const sceneImgParsed = !isUser
                ? extractInlineSceneImageDirectives(displayProseText)
                : { cleanedText: displayProseText, directives: [] };
              const inlineQrButtons = !isUser ? extractInlineQrButtons(sceneImgParsed.cleanedText) : [];
              const proseBody = inlineQrButtons.length > 0
                ? stripInlineQrButtonTokens(sceneImgParsed.cleanedText)
                : sceneImgParsed.cleanedText;
              const imBubbles = multiBubbleImMode && !isUser && !isLoading
                ? splitImMultiBubbleSegments(proseBody)
                : [proseBody];
              const proseNode = imBubbles.length >= 2 ? (
                <div data-tavern-original-prose data-tavern-multi-bubble="true" className="space-y-1.5">
                  {imBubbles.map((seg, segIdx) => (
                    <div
                      key={segIdx}
                      className="rounded-2xl border border-pink-100/80 bg-white/85 px-3 py-2 whitespace-pre-wrap [overflow-wrap:anywhere] shadow-2xs"
                      style={{
                        fontSize: `var(--tavern-prose-size, ${fontSize}px)`,
                        lineHeight: 'var(--tavern-prose-lh, 1.65)',
                        fontFamily: 'var(--tavern-prose-font, inherit)',
                      }}
                    >
                      <TavernMessageContent
                        content={seg}
                        searchQuery={searchQuery}
                        enabled={narrativeHighlight}
                        isUser={false}
                        isDark={false}
                        onSelectOption={segIdx === imBubbles.length - 1 ? onPickNativeOption : undefined}
                        forbidExternalMedia={forbidExternalMedia}
                        onAllowExternalMedia={onAllowExternalMedia}
                        collapseCodeBlocks={collapseCodeBlocks}
                        onPreviewImage={onPreviewImage}
                      />
                      {segIdx === imBubbles.length - 1 && isBookmarked && (
                        <span className="ml-1.5 inline-flex items-center text-amber-400 align-middle" title="已收藏">
                          <Bookmark className="h-3 w-3 fill-amber-400/80" />
                        </span>
                      )}
                    </div>
                  ))}
                </div>
              ) : (
                <div
                  data-tavern-original-prose
                  className="whitespace-pre-wrap [overflow-wrap:anywhere]"
                  style={{
                    fontSize: `var(--tavern-prose-size, ${fontSize}px)`,
                    lineHeight: 'var(--tavern-prose-lh, 1.65)',
                    fontFamily: 'var(--tavern-prose-font, inherit)',
                  }}
                >
                  <TavernMessageContent
                    content={proseBody}
                    searchQuery={searchQuery}
                    enabled={narrativeHighlight}
                    isUser={isUser && !msg.isOOC}
                    isDark={isImmersiveUserBubble}
                    onSelectOption={!isUser ? onPickNativeOption : undefined}
                    forbidExternalMedia={!isUser && forbidExternalMedia}
                    onAllowExternalMedia={onAllowExternalMedia}
                    collapseCodeBlocks={collapseCodeBlocks}
                    onPreviewImage={onPreviewImage}
                  />
                  {isBookmarked && (
                    <span className="ml-1.5 inline-flex items-center text-amber-400 align-middle" title="已收藏">
                      <Bookmark className="h-3 w-3 fill-amber-400/80" />
                    </span>
                  )}
                </div>
              );
              return (
                <>
                  {Boolean(proseBody) && wrapOldProse(proseNode, proseBody.length)}
                  {inlineQrButtons.length > 0 && (
                    <div data-tavern-inline-qr-btns="true" className="mt-1.5 flex flex-wrap gap-1.5">
                      {inlineQrButtons.map((btn, bi) => (
                        <button
                          key={`${btn.target}_${bi}`}
                          type="button"
                          onClick={() => onTriggerInlineQr?.(btn.target, btn.label)}
                          className="inline-flex items-center gap-1 rounded-full border border-violet-200/90 bg-gradient-to-r from-violet-50 to-pink-50 px-2.5 py-1 text-[10px] font-black text-violet-800 shadow-2xs transition hover:border-violet-300 hover:from-violet-100 hover:to-pink-100 active:scale-95"
                        >
                          <span>⚡</span>
                          <span>{btn.label}</span>
                        </button>
                      ))}
                    </div>
                  )}
                  {sceneImgParsed.directives.length > 0 && (
                    <div data-tavern-inline-scene-imgs="true" className="mt-1.5 space-y-1.5">
                      {sceneImgParsed.directives.map((dir) => (
                        <div
                          key={dir.id}
                          className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-pink-200/80 bg-gradient-to-r from-pink-50/80 to-violet-50/70 px-2.5 py-1.5 text-[10px]"
                        >
                          <div className="min-w-0 flex-1">
                            <div className="font-black text-pink-800">🎨 场景插画指令</div>
                            <p className="mt-0.5 line-clamp-2 break-words text-[10px] text-slate-600">{dir.prompt}</p>
                          </div>
                          {onTriggerInlineSceneImage && (
                            <button
                              type="button"
                              onClick={() => onTriggerInlineSceneImage(dir.prompt, msg.id)}
                              className="shrink-0 rounded-lg bg-gradient-to-r from-pink-500 to-violet-500 px-2.5 py-1 text-[10px] font-black text-white shadow-xs hover:opacity-95 active:scale-95"
                            >
                              生成插画
                            </button>
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                </>
              );
            })()}
            {msg.translatedContent && (
              <div data-tavern-translation className="tavern-translation rounded-xl border px-2.5 py-2">
                <div className="mb-1 flex items-center justify-between gap-2 text-[9px] font-bold text-sky-700">
                  <span className="flex items-center gap-1"><Languages className="h-3 w-3" />译文</span>
                  {translationDisplayMode === 'translated_only' && (
                    <button
                      type="button"
                      onClick={() => setShowOriginalToggle((v) => !v)}
                      className="rounded-md bg-sky-100/80 px-1.5 py-0.5 text-[8.5px] font-bold text-sky-700 hover:bg-sky-200/70"
                    >
                      {showOriginalToggle ? '隐藏原文' : '查看原文'}
                    </button>
                  )}
                </div>
                <div
                  className="whitespace-pre-wrap"
                  style={{
                    fontSize: `var(--tavern-prose-size, ${fontSize}px)`,
                    lineHeight: 'var(--tavern-prose-lh, 1.65)',
                    fontFamily: 'var(--tavern-prose-font, inherit)',
                  }}
                >
                  <TavernMessageContent
                    content={msg.translatedContent}
                    searchQuery={searchQuery}
                    enabled={narrativeHighlight}
                    isUser={false}
                    isDark={false}
                    forbidExternalMedia={!isUser && forbidExternalMedia}
                    onAllowExternalMedia={onAllowExternalMedia}
                  />
                </div>
              </div>
            )}
          </div>
        ) : (
          isBookmarked && (
            <div className="mt-1 flex items-center text-amber-400" title="已收藏">
              <Bookmark className="h-3 w-3 fill-amber-400/80" />
            </div>
          )
        )}

        {/* ST 1.19 联网搜索引用来源 */}
        {(() => {
          const safeCitations = !isUser && msg.citations
            ? msg.citations
                .filter((c) => typeof c?.url === 'string' && /^https?:\/\//i.test(c.url.trim()))
                .slice(0, 6)
            : [];
          if (safeCitations.length === 0) return null;
          return (
            <div className="mt-2 flex flex-wrap gap-1 border-t border-slate-100 pt-1.5">
              {safeCitations.map((c, idx) => {
                const safeUrl = c.url.trim();
                return (
                  <a
                    key={`${safeUrl}_${idx}`}
                    href={safeUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex max-w-[200px] items-center gap-1 truncate rounded-full border border-sky-200 bg-sky-50/80 px-2 py-0.5 text-[9.5px] font-bold text-sky-700 hover:bg-sky-100"
                    title={safeUrl}
                  >
                    <span>🔗</span>
                    <span className="truncate">{c.title}</span>
                  </a>
                );
              })}
            </div>
          );
        })()}

        {/* ST 1.19 自动识图描述标签 */}
        {msg.imageCaptions && msg.imageCaptions.length > 0 && (
          <div className="mt-1.5 rounded-lg border border-pink-100 bg-pink-50/70 px-2 py-1 text-[9.5px] text-slate-600">
            🖼️ 识图记忆：{msg.imageCaptions.join('；')}
          </div>
        )}

        {/* 限时氛围图卡片 */}
        {msg.flashImage && (
          <div className="mt-2 p-2.5 bg-slate-950/80 rounded-xl border border-pink-500/50 space-y-1.5">
            <div className="flex items-center justify-between">
              <span className="text-[10px] font-bold text-pink-300 flex items-center gap-1">
                <Camera className="w-3.5 h-3.5 text-pink-400" />
                <span>{msg.flashImage.caption}</span>
              </span>
              <span className="text-[9px] font-mono text-amber-400">
                {isAiGeneratedImage ? 'AI 生成' : isLocalGeneratedImage ? '本地图卡' : msg.flashImage.isBurned ? '已过期' : '5秒限时查看'}
              </span>
            </div>

            {isPersistentImage ? (
              forbidExternalMedia && isRemoteExternalMediaUrl(msg.flashImage.url) ? (
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-amber-400/40 bg-amber-950/50 px-2.5 py-2 text-[10.5px] text-amber-200">
                  <span>🔒 已拦截外部图片（防 IP 泄露）</span>
                  {onAllowExternalMedia && (
                    <button
                      type="button"
                      onClick={onAllowExternalMedia}
                      className="rounded-md bg-amber-400/20 px-2 py-0.5 text-[9.5px] font-bold text-amber-100 hover:bg-amber-400/30"
                    >
                      信任本角色卡外链
                    </button>
                  )}
                </div>
              ) : (
              <div className="space-y-2">
                <button
                  onClick={() => onViewFlashImage({ url: msg.flashImage!.url, saveUrl: msg.flashImage!.downloadUrl, msgId: msg.id, ephemeral: false })}
                  className="block w-full overflow-hidden rounded-lg border border-pink-500/40"
                >
                  <img src={msg.flashImage.url} alt={msg.flashImage.caption} className="max-h-56 w-full object-cover" />
                </button>
                <button
                  onClick={() => void onDownloadSceneCard(msg.flashImage!.downloadUrl || msg.flashImage!.url)}
                  className="flex w-full items-center justify-center gap-1 rounded-lg bg-slate-800 py-2 text-[10px] font-bold text-cyan-300"
                >
                  <Download className="h-3.5 w-3.5" />保存图片
                </button>
              </div>
              )
            ) : msg.flashImage.isBurned ? (
              <div className="h-20 rounded-lg bg-slate-900 flex items-center justify-center text-slate-500 text-xs gap-1">
                <EyeOff className="w-4 h-4" />
                <span>图片引用已移除</span>
              </div>
            ) : forbidExternalMedia && isRemoteExternalMediaUrl(msg.flashImage.url) ? (
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-amber-400/40 bg-amber-950/50 px-2.5 py-2 text-[10.5px] text-amber-200">
                <span>🔒 已拦截外部闪照链接（防 IP 泄露）</span>
                {onAllowExternalMedia && (
                  <button
                    type="button"
                    onClick={onAllowExternalMedia}
                    className="rounded-md bg-amber-400/20 px-2 py-0.5 text-[9.5px] font-bold text-amber-100 hover:bg-amber-400/30"
                  >
                    信任本角色卡外链
                  </button>
                )}
              </div>
            ) : (
              <button
                onClick={() => onViewFlashImage({ url: msg.flashImage!.url, msgId: msg.id, ephemeral: true })}
                className="w-full py-3 rounded-lg bg-gradient-to-r from-pink-600 to-purple-600 text-white text-xs font-bold flex items-center justify-center gap-1.5 shadow-lg active:scale-95 transition-all"
              >
                <Eye className="w-4 h-4" />
                <span>点击查看氛围图（限时 5 秒）</span>
              </button>
            )}
          </div>
        )}

        {!isUser && !isPersistentImage && isTavernErrorMessage(msg) && (
          <div
            data-testid="tavern-error-recovery-bar"
            className="mt-2 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-rose-200/90 bg-rose-50/90 px-2.5 py-2 text-[10px] text-rose-800"
          >
            <span className="font-bold">⚠️ 本轮生成未成功（不会污染上下文与候选）</span>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => void onRegenerateMessage(msg)}
                disabled={Boolean(regeneratingMessageId) || Boolean(continuingMessageId) || isLoading}
                className="inline-flex items-center gap-1 rounded-lg bg-rose-500 px-2.5 py-1 text-[9.5px] font-black text-white shadow-2xs hover:bg-rose-600 active:scale-95 disabled:opacity-50"
              >
                <RefreshCw className={`h-3 w-3 ${regeneratingMessageId === msg.id ? 'animate-spin' : ''}`} />
                <span>{regeneratingMessageId === msg.id ? '重试中…' : '立即重试'}</span>
              </button>
              {onDismissErrorMessage && (
                <button
                  type="button"
                  onClick={() => onDismissErrorMessage(msg.id)}
                  className="rounded-lg border border-rose-200 bg-white px-2 py-1 text-[9.5px] font-bold text-rose-600 hover:bg-rose-100"
                >
                  移除报错
                </button>
              )}
            </div>
          </div>
        )}

        {!isUser && !isPersistentImage && !isTavernErrorMessage(msg) && (
          <div className={`mt-1.5 border-t pt-1.5 ${showImmersive ? 'border-rose-300/20' : 'border-pink-100/90'}`}>
            {showMessageTokenCount && (
            <div className={`mb-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 font-mono text-[8.5px] ${showImmersive ? 'text-rose-200/70' : 'text-slate-400'}`}>
              {typeof msg.usage?.latencyMs === 'number' && <span>⏱ {(msg.usage.latencyMs / 1000).toFixed(1)}s</span>}
              {(msg.usage?.promptTokens !== undefined || msg.usage?.completionTokens !== undefined) ? (
                <span>
                  {msg.usage.promptTokens !== undefined ? `↑${formatCompactTokens(msg.usage.promptTokens)}` : ''}
                  {msg.usage.promptTokens !== undefined && msg.usage.completionTokens !== undefined ? ' ' : ''}
                  {msg.usage.completionTokens !== undefined ? `↓${formatCompactTokens(msg.usage.completionTokens)}` : ''}
                </span>
              ) : (
                <span title="本条消息估算 Token 数">~{formatCompactTokens(estimatedMsgTokens)} tok</span>
              )}
              {typeof msg.usage?.cachedTokens === 'number' && msg.usage.cachedTokens > 0 && (
                <span className={showImmersive ? 'text-emerald-300' : 'text-emerald-600 font-bold'} title="Prompt Cache 命中读取 Token">
                  ⚡缓存 {formatCompactTokens(msg.usage.cachedTokens)}
                </span>
              )}
              {typeof msg.usage?.cacheCreationTokens === 'number' && msg.usage.cacheCreationTokens > 0 && (
                <span className={showImmersive ? 'text-teal-200/90' : 'text-teal-600 font-semibold'} title="Prompt Cache 新建写入 Token">
                  📝写缓存 {formatCompactTokens(msg.usage.cacheCreationTokens)}
                </span>
              )}
              {typeof msg.usage?.reasoningTokens === 'number' && msg.usage.reasoningTokens > 0 && (
                <span className={showImmersive ? 'text-violet-200/90' : 'text-violet-600 font-semibold'} title="模型推理 Token 消耗">
                  🧠推理 {formatCompactTokens(msg.usage.reasoningTokens)}
                </span>
              )}
              {typeof msg.thinkingDurationMs === 'number' && msg.thinkingDurationMs > 0 && (
                <span className={showImmersive ? 'text-amber-200/90' : 'text-purple-600 font-semibold'} title="思维链耗时">
                  🧠 {(msg.thinkingDurationMs / 1000).toFixed(1)}s
                </span>
              )}
              {typeof msg.usage?.tokensPerSec === 'number' && msg.usage.tokensPerSec > 0 && (
                <span>{msg.usage.tokensPerSec} t/s</span>
              )}
              {typeof msg.usage?.model === 'string' && msg.usage.model.trim() && (
                <span
                  data-msg-model-badge="true"
                  title={`生成模型：${msg.usage.model}`}
                  className={`max-w-[140px] truncate rounded px-1 py-0.2 ${showImmersive ? 'bg-white/10 text-rose-100/85' : 'bg-slate-100 text-slate-500'}`}
                >
                  🤖 {msg.usage.model.replace(/^[^/]+\//, '')}
                </span>
              )}
              {msg.usage?.finishReason === 'length' && (
                <span className={`rounded px-1 py-0.5 font-sans font-bold ${showImmersive ? 'bg-amber-500/25 text-amber-200' : 'bg-amber-100 text-amber-700'}`}>
                  ✂️ 触达长度上限
                </span>
              )}
              {msg.usage?.finishReason === 'content_filter' && (
                <span className={`rounded px-1 py-0.5 font-sans font-bold ${showImmersive ? 'bg-rose-500/30 text-rose-200' : 'bg-rose-100 text-rose-700'}`}>
                  🛡️ 安全拦截
                </span>
              )}
            </div>
            )}
            <div className={`flex flex-wrap items-center gap-1 ${showImmersive ? 'text-rose-200/75' : 'text-slate-400'}`}>
              {(msg.usage?.finishReason === 'length' || isSentenceTruncated(msg.content)) && (
                <button
                  onClick={() => void onContinueMessage(msg)}
                  disabled={Boolean(continuingMessageId) || Boolean(regeneratingMessageId) || isLoading}
                  aria-label="继续续写未完回复"
                  title="检测到该回复未写完整，点击让角色接着写完"
                  className="flex items-center gap-1 rounded-full bg-gradient-to-r from-pink-500 to-rose-500 px-2.5 py-1 text-[9px] font-black text-white shadow-sm shadow-pink-500/25 hover:from-pink-600 hover:to-rose-600 active:scale-95 disabled:opacity-50"
                >
                  <Play className={`h-2.5 w-2.5 fill-current ${continuingMessageId === msg.id ? 'animate-pulse' : ''}`} />
                  <span>{continuingMessageId === msg.id ? '正在续写…' : '继续'}</span>
                </button>
              )}
              <button
                onClick={() => void onRegenerateMessage(msg)}
                disabled={Boolean(regeneratingMessageId) || Boolean(continuingMessageId) || isLoading}
                aria-label={regeneratingMessageId === msg.id ? '正在重新生成' : '重新生成回复'}
                title="重新生成回复（仅文本，不重放硬件动作）"
                className={actionBtnClass}
              >
                <RefreshCw className={`h-3.5 w-3.5 ${regeneratingMessageId === msg.id ? 'animate-spin' : ''}`} />
              </button>
              <button
                onClick={() => {
                  if (suggestionPanel && suggestionPanel.messageId === msg.id) {
                    onCloseSuggestions();
                  } else {
                    void onRequestSuggestions(msg);
                  }
                }}
                aria-label="帮我想想"
                className={`flex items-center gap-1 rounded-full px-2 py-1 text-[9px] font-bold transition-colors ${
                  showImmersive
                    ? (suggestionPanel && suggestionPanel.messageId === msg.id
                      ? 'border border-amber-300/45 bg-amber-400/20 text-amber-200'
                      : 'text-rose-200/80 hover:bg-white/10 hover:text-amber-200')
                    : (suggestionPanel && suggestionPanel.messageId === msg.id
                      ? 'bg-pink-100 text-pink-700 border border-pink-200'
                      : 'hover:bg-pink-50 hover:text-pink-600 text-slate-500')
                }`}
              >
                <RotateCcw className="h-3 w-3" />
                <span>帮我想想</span>
              </button>
              <button onClick={() => void onCopyMessage(copyPlainText)} aria-label="复制回复" title="复制回复" className={actionBtnClass}><Copy className="h-3.5 w-3.5" /></button>
              {onTranslateMessage && (
                <button
                  onClick={() => void onTranslateMessage(msg)}
                  disabled={Boolean(translatingMessageId) || isLoading}
                  aria-label={translatingMessageId === msg.id ? '正在翻译' : '翻译本条回复'}
                  title={msg.translatedContent ? '重新翻译本条回复' : '翻译本条回复为中文'}
                  className={`rounded-full p-1.5 transition-colors disabled:opacity-50 ${
                    showImmersive
                      ? (msg.translatedContent ? 'bg-amber-400/20 text-amber-200' : 'text-rose-200/75 hover:bg-white/10 hover:text-amber-200')
                      : (msg.translatedContent ? 'text-sky-600 bg-sky-50' : 'hover:bg-sky-50 hover:text-sky-600')
                  }`}
                >
                  <Languages className={`h-3.5 w-3.5 ${translatingMessageId === msg.id ? 'animate-pulse' : ''}`} />
                </button>
              )}
              <button onClick={() => onSpeak(ttsNarrateTranslatedOnly && msg.translatedContent ? msg.translatedContent : displayProseText, msg.speakerCardId)} aria-label="朗读回复" title="朗读回复" className={actionBtnClass}><Volume2 className="h-3.5 w-3.5" /></button>
              <button
                type="button"
                onClick={() => setShowMoreActions((v) => !v)}
                aria-label={showMoreActions ? '收起更多消息操作' : '展开更多消息操作'}
                aria-expanded={showMoreActions}
                title="更多操作（分支、润色、钉上下文、私人批注、裁剪、AI 配图）"
                className={`rounded-full p-1.5 transition-colors ${
                  showMoreActions || msg.pinnedToContext || msg.privateNote
                    ? (showImmersive ? 'bg-amber-400/20 text-amber-200' : 'bg-pink-50 text-pink-600')
                    : actionBtnClass
                }`}
              >
                <MoreHorizontal className="h-3.5 w-3.5" />
              </button>
            </div>
            {(expandMessageActions || showMoreActions) && (
              <div className={`mt-1 flex flex-wrap items-center gap-1 rounded-xl border px-2 py-1 ${showImmersive ? 'border-rose-300/25 bg-black/35 text-rose-200/85' : 'border-pink-100/90 bg-pink-50/40 text-slate-500'}`}>
                <button
                  type="button"
                  onClick={() => {
                    setShowMoreActions(false);
                    const clean = extractCleanStoryCopy(displayProseText || msg.content) || copyPlainText;
                    void onCopyMessage(clean);
                  }}
                  aria-label="纯净小说复制"
                  title="自动剥离思考块、状态栏、变量与 HTML 脏标签后复制纯净正文"
                  className={`rounded-lg px-1.5 py-0.5 text-[9px] font-bold transition-colors ${showImmersive ? 'hover:bg-white/10 hover:text-amber-200' : 'hover:bg-white hover:text-pink-600'}`}
                >
                  📋 纯净复制
                </button>
                <button onClick={() => { setShowMoreActions(false); onSaveCheckpoint(msg); }} aria-label="保存消息检查点" title="保存到这条回复并创建分支检查点" className={`flex items-center gap-1 rounded-lg px-1.5 py-0.5 text-[9px] font-bold transition-colors ${showImmersive ? 'hover:bg-white/10 hover:text-amber-200' : 'hover:bg-white hover:text-pink-600'}`}><GitBranch className="h-3 w-3" /><span>分支</span></button>
                {onRewriteMessage && (
                  <button
                    type="button"
                    disabled={isLoading}
                    onClick={() => { setShowMoreActions(false); onRewriteMessage(msg); }}
                    aria-label="润色改写本条回复"
                    title="无损润色 / 扩写 / 精简本条回复（存为新候选 Swipe）"
                    className={`rounded-lg px-1.5 py-0.5 text-[9px] font-bold transition-colors disabled:opacity-50 ${showImmersive ? 'hover:bg-white/10 hover:text-amber-200' : 'hover:bg-white hover:text-pink-600'}`}
                  >
                    🪄 润色
                  </button>
                )}
                {onToggleContextPin && (
                  <button
                    type="button"
                    onClick={() => { setShowMoreActions(false); onToggleContextPin(msg); }}
                    aria-label={msg.pinnedToContext ? '取消钉入上下文' : '优先钉入上下文'}
                    title={msg.pinnedToContext ? '已钉入上下文（点击取消）' : '钉选楼层优先进入上下文，仍受容量与钉选数量限制'}
                    className={`rounded-lg px-1.5 py-0.5 text-[9px] font-bold transition-colors ${
                      msg.pinnedToContext
                        ? (showImmersive ? 'bg-emerald-400/25 text-emerald-200' : 'bg-emerald-50 text-emerald-700')
                        : (showImmersive ? 'hover:bg-white/10 hover:text-amber-200' : 'hover:bg-white hover:text-emerald-700')
                    }`}
                  >
                    📌 {msg.pinnedToContext ? '已钉' : '钉记忆'}
                  </button>
                )}
                {onToggleHideMessage && (
                  <button
                    type="button"
                    data-msg-hide-toggle="true"
                    onClick={() => { setShowMoreActions(false); onToggleHideMessage(msg.id); }}
                    aria-label={msg.hiddenFromAi ? '恢复对 AI 可见' : '对 AI 隐藏本楼'}
                    title={msg.hiddenFromAi ? '恢复本楼层对 AI 可见（重新纳入上下文）' : '对 AI 隐藏本楼层（本地保留展示，但不发给模型省 Token）'}
                    className={`rounded-lg px-1.5 py-0.5 text-[9px] font-bold transition-colors ${
                      msg.hiddenFromAi
                        ? (showImmersive ? 'bg-amber-400/25 text-amber-200' : 'bg-amber-50 text-amber-700')
                        : (showImmersive ? 'hover:bg-white/10 hover:text-amber-200' : 'hover:bg-white hover:text-slate-700')
                    }`}
                  >
                    {msg.hiddenFromAi ? '👁️ 恢复可见' : '🙈 隐藏楼层'}
                  </button>
                )}
                {!isUser && onEditThinking && (
                  <button
                    type="button"
                    onClick={() => {
                      setShowMoreActions(false);
                      setThinkingDraft(msg.thinking || '');
                      setThinkingOpen(true);
                      setEditingThinking(true);
                    }}
                    aria-label={msg.thinking ? '编辑思维链' : '补写思维链'}
                    title="在线编辑、补写或清空本楼层的 <think> 思维链（配合思维链回传 Prompt 纠正推理方向）"
                    className={`rounded-lg px-1.5 py-0.5 text-[9px] font-bold transition-colors ${
                      msg.thinking
                        ? (showImmersive ? 'bg-purple-400/20 text-purple-200' : 'bg-purple-50 text-purple-700')
                        : (showImmersive ? 'hover:bg-white/10 hover:text-purple-200' : 'hover:bg-white hover:text-purple-700')
                    }`}
                  >
                    🧠 {msg.thinking ? '改思考' : '补思考'}
                  </button>
                )}
                {onEditPrivateNote && (
                  <button
                    type="button"
                    onClick={() => { setShowMoreActions(false); onEditPrivateNote(msg); }}
                    aria-label="编辑私人批注"
                    title={msg.privateNote ? '编辑本地私人批注（不发给 AI）' : '添加本地私人批注（不发给 AI）'}
                    className={`rounded-lg px-1.5 py-0.5 text-[9px] font-bold transition-colors ${
                      msg.privateNote
                        ? (showImmersive ? 'bg-amber-400/20 text-amber-200' : 'bg-amber-50 text-amber-700')
                        : (showImmersive ? 'hover:bg-white/10 hover:text-amber-200' : 'hover:bg-white hover:text-amber-700')
                    }`}
                  >
                    📝 批注
                  </button>
                )}
                <button
                  onClick={() => { setShowMoreActions(false); void onGenerateAiImage(msg); }}
                  disabled={Boolean(aiImageGeneratingId)}
                  aria-label={aiImageGeneratingId === msg.id ? 'AI 正在生成图片' : 'AI 生成本条回复图片'}
                  title="使用 AI 根据本条回复生成图片"
                  className={`flex items-center gap-1 rounded-lg px-1.5 py-0.5 text-[9px] font-bold transition-colors disabled:opacity-50 ${showImmersive ? 'hover:bg-white/10 hover:text-amber-200' : 'hover:bg-white hover:text-pink-600'}`}
                >
                  {aiImageGeneratingId === msg.id ? <RefreshCw className="h-3 w-3 animate-spin" /> : <ImageIcon className="h-3 w-3" />}
                  <span>配图</span>
                </button>
                {onCutFromMessage && (
                  <button
                    onClick={() => { setShowMoreActions(false); onCutFromMessage(msg); }}
                    disabled={isLoading}
                    aria-label="从此楼向下裁剪"
                    title="删除本条及之后的全部对话（快速回溯剧情）"
                    className={`flex items-center gap-1 rounded-lg px-1.5 py-0.5 text-[9px] font-bold transition-colors disabled:opacity-50 ${showImmersive ? 'hover:bg-rose-500/20 hover:text-rose-200' : 'hover:bg-rose-50 hover:text-rose-600'}`}
                  >
                    <Scissors className="h-3 w-3" />
                    <span>裁剪</span>
                  </button>
                )}
                {canSplit && onSplitMessage && (
                  <button
                    type="button"
                    onClick={() => { setShowMoreActions(false); onSplitMessage(msg); }}
                    disabled={isLoading}
                    title="按空行段落拆分为多条连续气泡（拆前自动备份）"
                    className={`flex items-center gap-1 rounded-lg px-1.5 py-0.5 text-[9px] font-bold transition-colors disabled:opacity-50 ${showImmersive ? 'hover:bg-white/10 hover:text-amber-200' : 'hover:bg-indigo-50 hover:text-indigo-700'}`}
                  >
                    <span>✂️</span>
                    <span>分段拆分</span>
                  </button>
                )}
                {canMergePrev && onMergeWithPrevious && (
                  <button
                    type="button"
                    onClick={() => { setShowMoreActions(false); onMergeWithPrevious(msg); }}
                    disabled={isLoading}
                    title="与上一条同角色消息合并为单条气泡（合前自动备份）"
                    className={`flex items-center gap-1 rounded-lg px-1.5 py-0.5 text-[9px] font-bold transition-colors disabled:opacity-50 ${showImmersive ? 'hover:bg-white/10 hover:text-amber-200' : 'hover:bg-indigo-50 hover:text-indigo-700'}`}
                  >
                    <span>🔗</span>
                    <span>合并上条</span>
                  </button>
                )}
                {onMarkChapter && (
                  <button
                    type="button"
                    onClick={() => { setShowMoreActions(false); onMarkChapter(msg); }}
                    title={chapterTitle ? '修改或移除此处的章节分割线' : '在此条消息上方插入剧情章节分割线'}
                    className={`flex items-center gap-1 rounded-lg px-1.5 py-0.5 text-[9px] font-bold transition-colors ${showImmersive ? 'hover:bg-white/10 hover:text-amber-200' : 'hover:bg-amber-50 hover:text-amber-700'}`}
                  >
                    <span>📖</span>
                    <span>{chapterTitle ? '改章名' : '设章节'}</span>
                  </button>
                )}
              </div>
            )}

            {msg.candidateReplies && msg.candidateReplies.length > 1 && (
              <div className={`mt-2 flex items-center gap-1 rounded-xl px-2 py-1 text-[9px] ${showImmersive ? 'border border-rose-300/25 bg-black/35 text-rose-100' : 'liquid-glass-subtle text-slate-700'}`}>
                <button onClick={() => onSwitchCandidate(msg.id, -1)} aria-label="上一条回复候选" title="上一条候选 (支持触屏左右滑动)" className={`rounded-lg p-1 transition-colors ${showImmersive ? 'hover:bg-white/10 hover:text-amber-200' : 'hover:bg-white/80 hover:text-pink-700'}`}><ChevronLeft className="h-3.5 w-3.5" /></button>
                <button
                  type="button"
                  onClick={() => onOpenSwipeGrid?.(msg)}
                  title="点击展开全部候选回复总览（Swipe Gallery）"
                  className={`min-w-0 flex-1 rounded-lg py-0.5 text-center font-bold select-none transition-colors ${onOpenSwipeGrid ? (showImmersive ? 'hover:bg-white/10 hover:text-amber-200' : 'hover:bg-white/80 hover:text-pink-700') : ''}`}
                >
                  候选 {(msg.activeCandidateIndex ?? Math.max(0, msg.candidateReplies.indexOf(msg.content))) + 1}/{msg.candidateReplies.length}
                </button>
                <button onClick={() => onSwitchCandidate(msg.id, 1)} aria-label="下一条回复候选" title="下一条候选 (支持触屏左右滑动)" className={`rounded-lg p-1 transition-colors ${showImmersive ? 'hover:bg-white/10 hover:text-amber-200' : 'hover:bg-white/80 hover:text-pink-700'}`}><ChevronRight className="h-3.5 w-3.5" /></button>
                {onOpenSwipeGrid && (
                  <button
                    type="button"
                    onClick={() => onOpenSwipeGrid(msg)}
                    aria-label="网格对比全部候选"
                    title="打开网格对比全部候选回复"
                    className={`rounded-lg p-1 transition-colors ${showImmersive ? 'hover:bg-white/10 hover:text-amber-200' : 'text-slate-500 hover:bg-white/80 hover:text-pink-700'}`}
                  >
                    <LayoutGrid className="h-3.5 w-3.5" />
                  </button>
                )}
                {onCompareSwipes && (
                  <button
                    type="button"
                    onClick={() => onCompareSwipes(msg)}
                    aria-label="A/B 差异对比候选"
                    title="打开 A/B 逐句差异对比器"
                    className={`rounded-lg px-1.5 py-0.5 text-[9px] font-black transition-colors ${showImmersive ? 'hover:bg-white/10 hover:text-amber-200' : 'text-slate-500 hover:bg-white/80 hover:text-indigo-700'}`}
                  >
                    ⚖️
                  </button>
                )}
                <button onClick={() => onDeleteCandidate(msg.id)} aria-label="删除此候选" title="删除当前候选回复" className={`rounded-lg p-1 transition-colors ${showImmersive ? 'text-rose-300/70 hover:bg-rose-500/20 hover:text-rose-200' : 'text-slate-400 hover:bg-rose-50 hover:text-rose-500'}`}><Trash2 className="h-3 w-3" /></button>
              </div>
            )}

            {suggestionPanel && suggestionPanel.messageId === msg.id && (
              <div className={`mt-2 space-y-1.5 rounded-xl border p-2 shadow-sm ${showImmersive ? 'border-rose-300/30 bg-[#1a0910]/95 text-rose-100' : 'tavern-floating-panel border-pink-200 bg-white/95'}`}>
                {suggestionPanel.loading ? (
                  <div className={`flex items-center gap-2 px-1 py-2 text-[9px] ${showImmersive ? 'text-amber-200' : 'text-pink-600'}`}>
                    <Sparkles className="h-3.5 w-3.5 animate-spin" />
                    <span>正在结合剧情生成回复建议...</span>
                  </div>
                ) : (
                  <>
                    {suggestionPanel.items.map((suggestion, index) => (
                      <button key={`${suggestionPanel.batch}_${index}`} onClick={() => onSelectSuggestion(suggestion)} className={`flex w-full items-start gap-1.5 rounded-lg px-2 py-1.5 text-left text-[10px] leading-relaxed transition-colors ${showImmersive ? 'text-rose-100 hover:bg-white/10 hover:text-amber-200' : 'text-slate-700 hover:bg-pink-50 hover:text-pink-800'}`}>
                        <span className={`mt-0.5 shrink-0 ${showImmersive ? 'text-amber-300' : 'text-pink-400'}`}>↩</span>
                        <span>{suggestion}</span>
                      </button>
                    ))}
                    <div className={`flex items-center gap-1 border-t pt-1.5 ${showImmersive ? 'border-rose-300/20' : 'border-pink-100'}`}>
                      <button onClick={() => void onRequestSuggestions(msg, suggestionPanel.batch + 1)} className={`flex items-center gap-1 rounded-lg px-2 py-1 text-[9px] transition-colors ${showImmersive ? 'text-rose-200/80 hover:bg-white/10 hover:text-amber-200' : 'text-slate-500 hover:bg-pink-50 hover:text-pink-600'}`}><RefreshCw className="h-3 w-3" />换一批</button>
                      <button onClick={onCloseSuggestions} aria-label="关闭回复建议" className={`rounded-lg p-1 transition-colors ${showImmersive ? 'text-rose-200/70 hover:bg-white/10 hover:text-amber-200' : 'text-slate-400 hover:bg-pink-50 hover:text-pink-600'}`}><X className="h-3 w-3" /></button>
                    </div>
                  </>
                )}
              </div>
            )}
            {msg.pinnedToContext && (
              <div className={`mt-1.5 inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[9px] font-black ${
                showImmersive
                  ? 'border-emerald-300/35 bg-emerald-950/50 text-emerald-200'
                  : 'border-emerald-200 bg-emerald-50 text-emerald-700'
              }`}>
                <span>📌 已钉入上下文（容量内优先保留）</span>
              </div>
            )}
            {msg.privateNote && (
              <div
                onClick={() => onEditPrivateNote?.(msg)}
                title="点击编辑或清空这条本地私人批注（绝不发送给 AI）"
                className={`mt-2 flex cursor-pointer items-start gap-1.5 rounded-xl border px-2.5 py-1.5 text-[10px] leading-relaxed ${
                  showImmersive
                    ? 'border-amber-300/35 bg-amber-950/50 text-amber-100'
                    : 'border-amber-200/90 bg-amber-50/85 text-amber-900'
                }`}
              >
                <span className="shrink-0 font-black">📝 私人批注</span>
                <span className="min-w-0 flex-1 whitespace-pre-wrap break-words opacity-90">{msg.privateNote}</span>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );

  if (!chapterTitle) return messageRow;

  return (
    <div ref={(node) => onNodeRef(msg.id, node)} className="w-full space-y-2">
      <div className="my-1 flex items-center gap-2 px-1">
        <div className={`h-px flex-1 ${showImmersive ? 'bg-gradient-to-r from-transparent via-amber-300/45 to-amber-300/45' : 'bg-gradient-to-r from-transparent via-amber-300/80 to-amber-300/80'}`} />
        <button
          type="button"
          onClick={() => onMarkChapter?.(msg)}
          title="点击修改或移除该剧情章节分割线"
          className={`inline-flex max-w-[78%] items-center gap-1 rounded-full border px-3 py-0.5 text-[10px] font-black tracking-wide transition ${
            showImmersive
              ? 'border-amber-300/40 bg-amber-500/15 text-amber-200 hover:bg-amber-500/25'
              : 'border-amber-200/90 bg-amber-50/95 text-amber-800 shadow-xs hover:bg-amber-100'
          }`}
        >
          <span>📖</span>
          <span className="truncate">{chapterTitle}</span>
        </button>
        <div className={`h-px flex-1 ${showImmersive ? 'bg-gradient-to-l from-transparent via-amber-300/45 to-amber-300/45' : 'bg-gradient-to-l from-transparent via-amber-300/80 to-amber-300/80'}`} />
      </div>
      {messageRow}
    </div>
  );
}, areTavernMessageItemPropsEqual);

export interface TavernStreamingBubbleProps {
  activeCard: TavernCharacterCard;
  speakerCard?: TavernCharacterCard;
  statusLabel?: string;
  chatDisplayMode?: 'bubbles' | 'document' | 'single';
  immersiveStory: boolean;
  hideAvatar?: boolean;
  streamFadeIn?: boolean;
  fontSize: number;
  narrativeHighlight: boolean;
  fallbackEmotion: TavernEmotionKey;
  getText: () => string;
  subscribe: (listener: (text: string) => void) => () => void;
  getThinking?: () => string;
  subscribeThinking?: (listener: (thinking: string) => void) => () => void;
}

/**
 * 隔离式流式吐字气泡：直接订阅 ref 推送的流式文本与思考流，
 * 让父组件 TavernChatTab 在流式吐字期间实现 0 次重渲染，大幅降低手机端掉帧与发热。
 */
export const TavernStreamingBubble = React.memo(({
  activeCard,
  speakerCard,
  statusLabel,
  chatDisplayMode = 'bubbles',
  immersiveStory,
  hideAvatar = false,
  streamFadeIn = false,
  fontSize,
  narrativeHighlight,
  fallbackEmotion,
  getText,
  subscribe,
  getThinking,
  subscribeThinking,
}: TavernStreamingBubbleProps) => {
  const displayCard = speakerCard || activeCard;
  const [text, setText] = React.useState<string>(() => getText());
  const [thinking, setThinking] = React.useState<string>(() => (getThinking ? getThinking() : ''));
  const [thinkingExpanded, setThinkingExpanded] = React.useState<boolean>(true);
  const [elapsedSec, setElapsedSec] = React.useState<number>(0);
  const [emotion, setEmotion] = React.useState<TavernEmotionKey>(fallbackEmotion);
  const lastEmotionAtRef = React.useRef<number>(0);
  const autoCollapsedRef = React.useRef<boolean>(false);

  React.useEffect(() => {
    const started = Date.now();
    setElapsedSec(0);
    const id = window.setInterval(() => {
      setElapsedSec(Math.floor((Date.now() - started) / 1000));
    }, 1000);
    return () => window.clearInterval(id);
  }, [displayCard.id, statusLabel]);

  React.useEffect(() => {
    setText(getText());
    return subscribe((next) => {
      setText(next);
      if (next && !autoCollapsedRef.current) {
        autoCollapsedRef.current = true;
        setThinkingExpanded(false);
      } else if (!next) {
        autoCollapsedRef.current = false;
        setThinkingExpanded(true);
      }
      const now = Date.now();
      if (next && now - lastEmotionAtRef.current >= 400) {
        lastEmotionAtRef.current = now;
        setEmotion(deduceTavernEmotion({ text: next, fallbackEmotion }).emotion);
      } else if (!next) {
        setEmotion(fallbackEmotion);
      }
    });
  }, [subscribe, getText, fallbackEmotion]);

  React.useEffect(() => {
    if (!subscribeThinking) return;
    setThinking(getThinking ? getThinking() : '');
    return subscribeThinking((nextThinking) => {
      setThinking(nextThinking);
    });
  }, [subscribeThinking, getThinking]);

  const streamingEmotionResult = React.useMemo(
    () => (text && /\[(?:emotion|mood|expression):/i.test(text)
      ? deduceTavernEmotion({ text, fallbackEmotion })
      : null),
    [text, fallbackEmotion],
  );
  const displayEmotion = streamingEmotionResult?.emotion || emotion;
  const displayText = streamingEmotionResult?.source === 'tag' && streamingEmotionResult.cleanedReply
    ? streamingEmotionResult.cleanedReply
    : text;

  const liveThinkingCard = thinking ? (
    <div
      data-testid="tavern-streaming-thinking-box"
      className={`mb-2 rounded-xl border px-2.5 py-1.5 text-[10px] ${
        immersiveStory
          ? 'border-amber-300/25 bg-black/30 text-amber-100/90'
          : 'border-violet-200/80 bg-violet-50/75 text-violet-900'
      }`}
    >
      <button
        type="button"
        onClick={() => setThinkingExpanded((v) => !v)}
        className="flex w-full items-center justify-between gap-2 text-left font-black"
      >
        <span className="flex items-center gap-1.5">
          <Sparkles className={`h-3 w-3 shrink-0 ${text ? '' : 'animate-spin'} ${immersiveStory ? 'text-amber-300' : 'text-violet-500'}`} />
          <span>{text ? `🧠 已深度思考 ${thinking.length} 字` : `🧠 深度思考中 · ${thinking.length} 字 · ${elapsedSec}s`}</span>
        </span>
        <span className="text-[9px] opacity-70">{thinkingExpanded ? '收起 ▴' : '展开 ▾'}</span>
      </button>
      {thinkingExpanded && (
        <div className="mt-1.5 max-h-36 overflow-y-auto whitespace-pre-wrap border-t border-current/10 pt-1.5 font-sans text-[9.5px] leading-relaxed opacity-85">
          {thinking.slice(-1_800)}
        </div>
      )}
    </div>
  ) : null;

  if (!text && !thinking) {
    return (
      <div
        data-testid="tavern-streaming-waiting-pill"
        className="liquid-glass flex items-center gap-2 text-xs text-pink-600 p-2.5 rounded-2xl w-fit animate-pulse shadow-xs"
      >
        {!hideAvatar && (
          <span className="inline-flex h-5 w-5 shrink-0 items-center justify-center overflow-hidden rounded-lg border border-white/80 bg-pink-50 text-xs">
            <TavernAvatar avatar={resolveActiveCardSprite(displayCard, displayEmotion)} name={displayCard.name} />
          </span>
        )}
        <Sparkles className="w-3.5 h-3.5 animate-spin text-pink-500 shrink-0" />
        <span>
          {displayCard.nickname || displayCard.name} {statusLabel || '正在编写回复...'}
          {elapsedSec >= 2 ? ` (${elapsedSec}s)` : ''}
        </span>
      </div>
    );
  }

  if (immersiveStory) {
    return (
      <div className={`w-full max-w-full rounded-xl border story-template-message px-3.5 py-3 shadow-[0_14px_34px_rgba(24,6,11,.32)]${streamFadeIn ? ' tavern-stream-fade-in' : ''}`}>
        <div className="mb-2 flex items-center justify-between border-b border-rose-200/15 pb-1.5 text-[10px] font-bold tracking-wide text-rose-200/80">
          <span className="flex items-center gap-2">
            <span className="inline-flex h-5 w-5 shrink-0 items-center justify-center overflow-hidden rounded-md border border-amber-200/30 bg-rose-950/80 text-xs">
              <TavernAvatar avatar={resolveActiveCardSprite(displayCard, displayEmotion)} name={displayCard.name} />
            </span>
            <Sparkles className="h-3 w-3 animate-pulse text-amber-300" />
            <span>{displayCard.nickname || displayCard.name} · {statusLabel || '沉浸演绎中'}</span>
          </span>
          {elapsedSec >= 1 && <span className="font-mono text-[9px] opacity-75">{elapsedSec}s</span>}
        </div>
        {liveThinkingCard}
        {displayText && (
          <p
            data-tavern-original-prose
            className="whitespace-pre-wrap [overflow-wrap:anywhere]"
            style={{
              fontSize: `var(--tavern-prose-size, ${fontSize}px)`,
              lineHeight: 'var(--tavern-prose-lh, 1.65)',
              fontFamily: 'var(--tavern-prose-font, inherit)',
            }}
          >
            <TavernMessageContent
              content={displayText}
              searchQuery=""
              enabled={narrativeHighlight}
              isUser={false}
              isDark={true}
              isStreaming={true}
            />
            <span className="ml-1 inline-block h-3 w-1 animate-pulse bg-amber-300 align-middle" />
          </p>
        )}
        {(elapsedSec >= 1 || Boolean(displayText)) && (() => {
          const tok = displayText ? estimateTavernTokenCount(displayText) : 0;
          const tps = elapsedSec >= 1 && tok > 0 ? (tok / elapsedSec).toFixed(1) : '';
          return (
            <div data-stream-telemetry="true" className="mt-1.5 flex items-center justify-end gap-1.5 font-mono text-[8.5px] text-amber-200/75">
              {tok > 0 && <span>~{tok} tok</span>}
              {tps && <span>· {tps} tok/s</span>}
              {elapsedSec >= 1 && <span>· {elapsedSec}s</span>}
            </div>
          );
        })()}
      </div>
    );
  }

  const isDocMode = chatDisplayMode === 'document';
  const streamTokEstimate = displayText ? estimateTavernTokenCount(displayText) : 0;
  const streamTokPerSec = elapsedSec >= 1 && streamTokEstimate > 0 ? (streamTokEstimate / elapsedSec).toFixed(1) : '';
  return (
    <div className={`flex justify-start gap-2${isDocMode ? ' w-full' : ''}${streamFadeIn ? ' tavern-stream-fade-in' : ''}`}>
      {!hideAvatar && !isDocMode && (
        <div className="w-8 h-8 rounded-xl bg-pink-50 border border-white/90 flex items-center justify-center text-lg shrink-0 overflow-hidden shadow-xs">
          <TavernAvatar avatar={resolveActiveCardSprite(displayCard, displayEmotion)} name={displayCard.name} />
        </div>
      )}
      <div
        className={isDocMode
          ? 'tavern-document-ai w-full rounded-xl border border-pink-100/80 bg-white/90 px-4 py-3 text-slate-800 shadow-xs'
          : 'liquid-bubble-ai min-w-0 max-w-[85%] rounded-2xl p-3 text-slate-800 shadow-md'}
        style={{
          fontSize: `var(--tavern-prose-size, ${fontSize}px)`,
          lineHeight: 'var(--tavern-prose-lh, 1.65)',
          fontFamily: 'var(--tavern-prose-font, inherit)',
        }}
      >
        {(statusLabel || isDocMode) && (
          <div className="mb-1.5 flex items-center justify-between gap-2 text-[9.5px] font-bold text-pink-600/85">
            <span>{displayCard.nickname || displayCard.name}{statusLabel ? ` · ${statusLabel}` : ''}</span>
            {elapsedSec >= 1 && <span className="font-mono text-[8.5px] text-slate-400">{elapsedSec}s</span>}
          </div>
        )}
        {liveThinkingCard}
        {displayText && (
          <p data-tavern-original-prose className="whitespace-pre-wrap [overflow-wrap:anywhere]">
            <TavernMessageContent
              content={displayText}
              searchQuery=""
              enabled={narrativeHighlight}
              isUser={false}
              isDark={false}
              isStreaming={true}
            />
            <span className="ml-1 inline-block h-3 w-1 animate-pulse bg-pink-500 align-middle" />
          </p>
        )}
        {(elapsedSec >= 1 || streamTokEstimate > 0) && (
          <div data-stream-telemetry="true" className="mt-1.5 flex items-center justify-end gap-1.5 font-mono text-[8.5px] text-slate-400">
            {streamTokEstimate > 0 && <span>~{streamTokEstimate} tok</span>}
            {streamTokPerSec && <span>· {streamTokPerSec} tok/s</span>}
            {elapsedSec >= 1 && <span>· {elapsedSec}s</span>}
          </div>
        )}
      </div>
    </div>
  );
});
