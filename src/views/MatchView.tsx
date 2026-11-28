import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowLeft,
  Camera,
  Check,
  ChevronRight,
  Copy,
  Dices,
  Download,
  Grid2X2,
  Heart,
  History,
  ImagePlus,
  Images,
  Lightbulb,
  Loader2,
  MessageCircle,
  MessageSquarePlus,
  Mic,
  MicOff,
  Moon,
  Pin,
  RefreshCw,
  Search,
  Send,
  ShieldOff,
  Shuffle,
  SlidersHorizontal,
  Sparkles,
  Square,
  Sun,
  Trash2,
  Wand2,
  X,
  Zap,
} from 'lucide-react';
import { useBackLayer } from '../components/tavern/useOverlayBack';
import { TavernJailbreakModal } from '../components/tavern/TavernJailbreakEditor';
import { MatchAvatar, extractMatchAvatarDataUrl } from '../components/match/MatchAvatar';
import { MatchBubbleContent } from '../components/match/MatchBubbleContent';
import { MatchProfileDrawer, type MatchDrawerTab } from '../components/match/MatchProfileDrawer';
import { useAppStore } from '../store/useAppStore';
import {
  MATCH_PROFILES,
  MATCH_SCENE_STARTERS,
  MATCH_STYLES,
  findMatchProfile,
  type MatchGroupFilter,
  type MatchProfile,
  type MatchStyle,
} from '../core/match/matchProfiles';
import {
  MATCH_AGE_BANDS,
  MATCH_IMAGE_ACCEPT,
  MAX_MATCH_USER_INPUT_LENGTH,
  appendMatchMessage,
  bumpMatchAffinity,
  createMatchRoom,
  deleteMatchMessage,
  describeMatchError,
  editMatchMessage,
  exportMatchRoomToTavern,
  filterMatchDiscovery,
  findMatchHistory,
  generateMatchImage,
  generateMatchReplyRich,
  generateMatchReplySuggestions,
  generateMatchSelfieSpec,
  hasMatchModel,
  isAtMatchLatest,
  listMatchGallery,
  loadMatchFavorites,
  loadMatchImage,
  loadMatchRooms,
  loadMatchSettings,
  makeMatchMessage,
  pickMatchRound,
  prepareMatchImage,
  recordMatchMessageSwipe,
  remainingMatchCandidates,
  removeMatchImage,
  resetMatchRoom,
  resolveEffectiveMatchJailbreak,
  rewindMatchRoomTo,
  saveMatchFavorites,
  saveMatchImage,
  saveMatchRooms,
  saveMatchSettings,
  splitMatchReplyBubbles,
  summarizeMatchRoomMemory,
  switchMatchMessageSwipe,
  type MatchAgeFilter,
  type MatchGlobalSettings,
  type MatchMessage,
  type MatchRoom,
  type MatchRoomSettings,
  type MatchRooms,
} from '../core/match/matchRooms';
import { loadTavernConnectionProfiles } from '../core/tavern/tavernConnectionProfiles';
import {
  TAVERN_JAILBREAK_EVENT,
  loadTavernJailbreakConfig,
  type TavernJailbreakConfig,
} from '../core/tavern/tavernJailbreak';
import {
  loadTavernCustomTtsConfig,
  speakWithCustomTts,
  stopCustomTtsPlayback,
  unlockCustomTtsAudio,
} from '../core/tavern/tavernCustomTts';
import { prepareTavernSpeechText, resolveTavernVoiceConfig } from '../core/tavern/tavernVoice';
import { TTSManager } from '../core/voice/ttsManager';
import { STTManager, buildSttOptions } from '../core/voice/sttManager';
import './matchView.css';

type MatchMode = 'blind' | 'choose' | 'scene';
type ReplyState = 'pending' | 'failed' | 'stopped';
type MatchLibraryTab = 'history' | 'gallery';

const MODES = [
  { id: 'blind', label: '盲盒匹配', icon: Dices },
  { id: 'choose', label: '挑一个聊', icon: Search },
  { id: 'scene', label: '场景开局', icon: Sparkles },
] as const;

const TIME_DIVIDER_GAP_MS = 5 * 60 * 1000;

const MatchStoredImage: React.FC<{ message: MatchMessage; onOpen: (data: string) => void }> = ({ message, onOpen }) => {
  const [data, setData] = useState<string | null | undefined>();
  useEffect(() => {
    let live = true;
    void loadMatchImage(message.id).then(value => { if (live) setData(value); });
    return () => { live = false; };
  }, [message.id]);
  const label = message.imageKind === 'generated'
    ? (message.aiImageContext ? 'TA 发来的照片' : 'AI 生成图片')
    : '聊天图片';
  if (!data) return <span className="match-media-label">{data === undefined ? '图片正在加载…' : '图片在此设备上不可用'}</span>;
  return (
    <button className="match-chat-picture" type="button" aria-label={`查看大图：${label}`} onClick={() => onOpen(data)}>
      <img src={data} alt={label} loading="lazy" />
      <span>{label}</span>
    </button>
  );
};

const MatchImageViewer: React.FC<{ image: string; close: () => void }> = ({ image, close }) => {
  const dialog = useRef<HTMLDialogElement>(null);
  useBackLayer(true, close);
  useEffect(() => {
    const el = dialog.current;
    if (el && !el.open) el.showModal();
    return () => { if (el?.open) el.close(); };
  }, []);
  const saveImage = () => {
    try {
      const a = document.createElement('a');
      a.href = image;
      a.download = `match-photo-${Date.now()}.jpg`;
      document.body.appendChild(a);
      a.click();
      a.remove();
    } catch {}
  };
  return (
    <dialog
      ref={dialog}
      className="match-image-viewer"
      aria-label="图片预览"
      onCancel={event => { event.preventDefault(); close(); }}
      onClick={event => { if (event.currentTarget === event.target) close(); }}
    >
      <div className="match-image-viewer-bar">
        <button type="button" className="match-image-save" aria-label="保存图片到本地" onClick={saveImage}>
          <Download size={16} /> 保存图片
        </button>
        <button type="button" aria-label="关闭图片预览" onClick={close}><X size={22} /></button>
      </div>
      <img src={image} alt="聊天大图" />
    </dialog>
  );
};

const MatchToolsBasket: React.FC<{
  anchor: HTMLFormElement | null;
  onClose: () => void;
  onUpload: () => void;
  onGenerate: () => void;
  onSelfie: () => void;
  onSuggest: () => void;
  onStarters: () => void;
  onContinue: () => void;
  onHistory: () => void;
  onGallery: () => void;
  onSettings: () => void;
  uploadDisabled: boolean;
  generateDisabled: boolean;
  continueDisabled: boolean;
}> = ({
  anchor,
  onClose,
  onUpload,
  onGenerate,
  onSelfie,
  onSuggest,
  onStarters,
  onContinue,
  onHistory,
  onGallery,
  onSettings,
  uploadDisabled,
  generateDisabled,
  continueDisabled,
}) => {
  const dialog = useRef<HTMLDialogElement>(null);
  useBackLayer(true, onClose);
  useEffect(() => {
    const panel = dialog.current;
    if (!panel) return;
    const position = () => {
      const top = anchor?.getBoundingClientRect().top;
      if (top !== undefined) panel.style.setProperty('--match-tools-bottom', `${Math.max(12, window.innerHeight - top + 8)}px`);
    };
    position();
    if (!panel.open) panel.showModal();
    window.addEventListener('resize', position);
    window.visualViewport?.addEventListener('resize', position);
    return () => {
      window.removeEventListener('resize', position);
      window.visualViewport?.removeEventListener('resize', position);
      if (panel.open) panel.close();
    };
  }, [anchor]);

  const choose = (action: () => void) => {
    dialog.current?.close();
    onClose();
    action();
  };

  return (
    <dialog
      ref={dialog}
      id="match-tools-basket"
      className="match-tools-basket"
      aria-labelledby="match-tools-title"
      onCancel={event => { event.preventDefault(); onClose(); }}
      onClick={event => { if (event.currentTarget === event.target) onClose(); }}
    >
      <div className="match-tools-panel">
        <header>
          <h2 id="match-tools-title">聊天工具</h2>
          <button type="button" className="match-icon" aria-label="关闭收纳篮" onClick={onClose}><X size={19} /></button>
        </header>
        <div className="match-tools-grid">
          <button type="button" data-tool="upload" disabled={uploadDisabled} onClick={() => choose(onUpload)}>
            <ImagePlus size={22} aria-hidden="true" /><span>上传图片</span>
          </button>
          <button type="button" data-tool="generate" disabled={generateDisabled} onClick={() => choose(onGenerate)}>
            <Wand2 size={22} aria-hidden="true" /><span>生成图片</span>
          </button>
          <button type="button" data-tool="selfie" disabled={generateDisabled} onClick={() => choose(onSelfie)}>
            <Camera size={22} aria-hidden="true" /><span>让TA发图</span>
          </button>
          <button type="button" data-tool="suggest" disabled={uploadDisabled} onClick={() => choose(onSuggest)}>
            <Lightbulb size={22} aria-hidden="true" /><span>帮我想想</span>
          </button>
          <button type="button" data-tool="starters" onClick={() => choose(onStarters)}>
            <Sparkles size={22} aria-hidden="true" /><span>开场短句</span>
          </button>
          <button type="button" data-tool="continue" disabled={continueDisabled} onClick={() => choose(onContinue)}>
            <MessageSquarePlus size={22} aria-hidden="true" /><span>催TA续说</span>
          </button>
          <button type="button" data-tool="history" onClick={() => choose(onHistory)}>
            <History size={22} aria-hidden="true" /><span>聊天记录</span>
          </button>
          <button type="button" data-tool="gallery" onClick={() => choose(onGallery)}>
            <Images size={22} aria-hidden="true" /><span>聊天相册</span>
          </button>
          <button type="button" data-tool="settings" onClick={() => choose(onSettings)}>
            <SlidersHorizontal size={22} aria-hidden="true" /><span>角色设定</span>
          </button>
        </div>
      </div>
    </dialog>
  );
};

const matchMessageSummary = (message: MatchMessage) =>
  message.content || (message.imageKind === 'generated' ? '[AI 生成图片]' : message.imageKind === 'upload' ? '[图片]' : '');

const timeLabel = (timestamp: number): string => {
  const date = new Date(timestamp);
  const today = new Date();
  return date.toDateString() === today.toDateString()
    ? date.toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit', hour12: false })
    : date.toLocaleDateString('zh-CN', { month: 'numeric', day: 'numeric' });
};

const dividerTimeLabel = (timestamp: number): string => {
  const date = new Date(timestamp);
  const today = new Date();
  const hm = date.toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit', hour12: false });
  return date.toDateString() === today.toDateString()
    ? hm
    : `${date.getMonth() + 1}月${date.getDate()}日 ${hm}`;
};

const MatchRoomLibrary: React.FC<{
  initialTab: MatchLibraryTab;
  profileName: string;
  messages: readonly MatchMessage[];
  onClose: () => void;
  onLocate: (id: string) => void;
  onPreview: (image: string) => void;
}> = ({ initialTab, profileName, messages, onClose, onLocate, onPreview }) => {
  const [tab, setTab] = useState(initialTab);
  const [query, setQuery] = useState('');
  const [limit, setLimit] = useState(12);
  const [copyNotice, setCopyNotice] = useState('');
  const dialog = useRef<HTMLDialogElement>(null);
  const list = useRef<HTMLDivElement>(null);
  useBackLayer(true, onClose);
  useEffect(() => {
    const panel = dialog.current;
    if (panel && !panel.open) panel.showModal();
    return () => { if (panel?.open) panel.close(); };
  }, []);
  const matches = useMemo(
    () => (tab === 'gallery' ? listMatchGallery(messages) : findMatchHistory(messages, query)),
    [messages, query, tab],
  );
  const resetList = () => { setLimit(12); list.current?.scrollTo({ top: 0 }); };
  const copy = async (value: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopyNotice('消息已复制。');
    } catch {
      setCopyNotice('没能复制，可定位到原消息后长按文字。');
    }
  };
  return (
    <dialog
      className="match-library"
      ref={dialog}
      aria-labelledby="match-library-title"
      onCancel={event => { event.preventDefault(); onClose(); }}
      onClick={event => { if (event.currentTarget === event.target) onClose(); }}
    >
      <header className="match-library-head">
        <div><h2 id="match-library-title">{tab === 'history' ? '聊天记录' : '聊天相册'}</h2><span>与 {profileName} 的会话</span></div>
        <button type="button" className="match-icon" aria-label="关闭聊天记录与相册" onClick={onClose}><X size={21} /></button>
      </header>
      <nav className="match-library-tabs" aria-label="查找类型">
        <button type="button" aria-pressed={tab === 'history'} onClick={() => { setTab('history'); setCopyNotice(''); resetList(); }}>聊天记录</button>
        <button type="button" aria-pressed={tab === 'gallery'} onClick={() => { setTab('gallery'); setCopyNotice(''); resetList(); }}>聊天相册</button>
      </nav>
      {tab === 'history' && (
        <label className="match-library-search">
          <Search size={16} aria-hidden="true" />
          <input
            type="search"
            aria-label="搜索当前会话"
            value={query}
            placeholder="搜关键词，多个词用空格隔开"
            onChange={event => { setQuery(event.target.value); setCopyNotice(''); resetList(); }}
          />
        </label>
      )}
      <p className="match-library-status" role="status">
        {copyNotice || (tab === 'gallery'
          ? `${matches.length} 张图片`
          : `找到 ${matches.length} 条 · 仅搜索当前设备保留的记录`)}
      </p>
      <div className="match-library-list" data-allow-scroll="true" ref={list}>
        {matches.length === 0 ? (
          <p className="match-library-empty">{tab === 'gallery' ? '这段聊天还没有图片' : '没有找到匹配的消息'}</p>
        ) : tab === 'gallery' ? (
          <div className="match-library-gallery">
            {matches.slice(0, limit).map(message => (
              <article key={message.id}>
                <MatchStoredImage message={message} onOpen={onPreview} />
                <button type="button" className="match-library-locate" onClick={() => onLocate(message.id)}>定位到原消息</button>
              </article>
            ))}
          </div>
        ) : (
          <div className="match-library-records">
            {matches.slice(0, limit).map(message => (
              <article className="match-library-record" key={message.id}>
                <div className="match-library-meta">
                  <span>{message.role === 'user' ? '你' : profileName}</span>
                  <time dateTime={new Date(message.timestamp).toISOString()}>{timeLabel(message.timestamp)}</time>
                </div>
                <p>{matchMessageSummary(message)}</p>
                <div className="match-library-actions">
                  {message.content && <button type="button" onClick={() => void copy(message.content)}><Copy size={13} aria-hidden="true" />复制文字</button>}
                  <button type="button" className="match-library-locate" onClick={() => onLocate(message.id)}>定位到原消息</button>
                </div>
              </article>
            ))}
          </div>
        )}
        {matches.length > limit && (
          <button type="button" className="match-library-more" onClick={() => setLimit(value => value + 12)}>查看更多</button>
        )}
      </div>
    </dialog>
  );
};

export const MatchView: React.FC = () => {
  const llmConfig = useAppStore(state => state.llmConfig);
  const safetyConfig = useAppStore(state => state.safetyConfig);
  const setActiveTab = useAppStore(state => state.setActiveTab);

  const [ready, setReady] = useState(false);
  const [rooms, setRooms] = useState<MatchRooms>({});
  const roomsRef = useRef<MatchRooms>({});
  const [globalSettings, setGlobalSettings] = useState<MatchGlobalSettings>(() => loadMatchSettings());
  const globalSettingsRef = useRef<MatchGlobalSettings>(globalSettings);
  const [jbConfig, setJbConfig] = useState<TavernJailbreakConfig>(() => loadTavernJailbreakConfig());
  const [jbModalOpen, setJbModalOpen] = useState(false);
  const [connectionProfiles, setConnectionProfiles] = useState(() => loadTavernConnectionProfiles());

  const [mode, setMode] = useState<MatchMode>('blind');
  const [group, setGroup] = useState<MatchGroupFilter>('不限');
  const [style, setStyle] = useState<MatchStyle | '不限'>('不限');
  const [age, setAge] = useState<MatchAgeFilter>('不限');
  const [batch, setBatch] = useState<MatchProfile[]>([]);
  const [seenIds, setSeenIds] = useState<string[]>([]);
  const [onlyFavorites, setOnlyFavorites] = useState(false);
  const [favoriteIds, setFavoriteIds] = useState<string[]>([]);
  const favoritesRef = useRef<string[]>([]);
  const [favoritesReady, setFavoritesReady] = useState(false);
  const [favoritesNotice, setFavoritesNotice] = useState('');
  const [activeId, setActiveId] = useState<string | null>(null);
  const activeIdRef = useRef<string | null>(null);
  activeIdRef.current = activeId;
  const [showStarters, setShowStarters] = useState(false);
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [imageDrafts, setImageDrafts] = useState<Partial<Record<string, string>>>({});
  const [imagePrompts, setImagePrompts] = useState<Partial<Record<string, string>>>({});
  const [imageWork, setImageWork] = useState<Partial<Record<string, 'preparing' | 'generating' | 'selfie'>>>({});
  const [imageNotices, setImageNotices] = useState<Partial<Record<string, string>>>({});
  const [generatorId, setGeneratorId] = useState<string | null>(null);
  const [previewImage, setPreviewImage] = useState<string | null>(null);
  const mediaRequests = useRef(new Map<string, AbortController>());
  const imageInput = useRef<HTMLInputElement>(null);
  const composer = useRef<HTMLFormElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const [basketRoomId, setBasketRoomId] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [candidateSearch, setCandidateSearch] = useState('');
  const [replyStates, setReplyStates] = useState<Partial<Record<string, ReplyState>>>({});
  const [replyErrors, setReplyErrors] = useState<Partial<Record<string, string>>>({});
  const [streamingReplies, setStreamingReplies] = useState<Partial<Record<string, string>>>({});
  const [notice, setNotice] = useState('');
  const [toast, setToast] = useState('');
  const toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  // 新增强化交互状态
  const [selectedMessageId, setSelectedMessageId] = useState<string | null>(null);
  const [drawerTab, setDrawerTab] = useState<MatchDrawerTab | null>(null);
  const [speakingMessageId, setSpeakingMessageId] = useState<string | null>(null);
  const ttsSeqRef = useRef(0);
  const preparedSpeechRef = useRef<{ cancel: () => void } | null>(null);
  const [voiceListening, setVoiceListening] = useState(false);
  const [voiceProcessing, setVoiceProcessing] = useState(false);
  const [suggestionsByRoom, setSuggestionsByRoom] = useState<Partial<Record<string, string[]>>>({});
  const [suggestLoadingRoom, setSuggestLoadingRoom] = useState<string | null>(null);
  const suggestAbortRef = useRef<AbortController | null>(null);
  const summaryControllers = useRef(new Map<string, AbortController>());
  const roomResetEpoch = useRef<Record<string, number>>({});
  const [summarizingRoom, setSummarizingRoom] = useState<string | null>(null);
  const [exportingTavernRoom, setExportingTavernRoom] = useState<string | null>(null);
  const [exportedTavernIds, setExportedTavernIds] = useState<Record<string, boolean>>({});
  const [confirmLobbyDeleteId, setConfirmLobbyDeleteId] = useState<string | null>(null);

  const mounted = useRef(false);
  const requests = useRef(new Map<string, AbortController>());
  const transcript = useRef<HTMLDivElement>(null);
  const transcriptBody = useRef<HTMLDivElement>(null);
  const followsLatest = useRef(true);
  const [atLatest, setAtLatest] = useState(true);
  const [libraryTab, setLibraryTab] = useState<MatchLibraryTab | null>(null);
  const [locatedId, setLocatedId] = useState<string | null>(null);

  const showToast = useCallback((message: string) => {
    setToast(message);
    if (toastTimer.current) clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => {
      if (mounted.current) setToast('');
    }, 2600);
  }, []);

  const stopSpeech = useCallback(() => {
    ttsSeqRef.current += 1;
    preparedSpeechRef.current?.cancel();
    preparedSpeechRef.current = null;
    stopCustomTtsPlayback();
    TTSManager.getInstance().stop();
    setSpeakingMessageId(null);
  }, []);

  useEffect(() => {
    mounted.current = true;
    let cancelled = false;
    void loadMatchRooms().then(saved => {
      if (cancelled) return;
      roomsRef.current = saved;
      setRooms(saved);
      const savedDrafts: Record<string, string> = {};
      for (const [id, room] of Object.entries(saved)) {
        if (room.draft) savedDrafts[id] = room.draft;
      }
      if (Object.keys(savedDrafts).length > 0) {
        setDrafts(prev => ({ ...savedDrafts, ...prev }));
      }
      setReady(true);
    }, () => {
      if (cancelled) return;
      setNotice('会话读取失败。请重新进入匹配页再试。');
    });
    void loadMatchFavorites().then(saved => {
      if (cancelled) return;
      favoritesRef.current = saved;
      setFavoriteIds(saved);
      setFavoritesReady(true);
    }, () => {
      if (!cancelled) setFavoritesNotice('收藏暂时无法读取，请重新进匹配页再试。');
    });

    const onJbChange = () => {
      if (!mounted.current) return;
      setJbConfig(loadTavernJailbreakConfig());
      setConnectionProfiles(loadTavernConnectionProfiles());
    };
    window.addEventListener(TAVERN_JAILBREAK_EVENT, onJbChange);
    window.addEventListener('focus', onJbChange);

    return () => {
      cancelled = true;
      mounted.current = false;
      window.removeEventListener(TAVERN_JAILBREAK_EVENT, onJbChange);
      window.removeEventListener('focus', onJbChange);
      if (toastTimer.current) clearTimeout(toastTimer.current);
      requests.current.forEach(request => request.abort());
      requests.current.clear();
      mediaRequests.current.forEach(request => request.abort());
      mediaRequests.current.clear();
      summaryControllers.current.forEach(controller => controller.abort());
      summaryControllers.current.clear();
      suggestAbortRef.current?.abort();
      preparedSpeechRef.current?.cancel();
      preparedSpeechRef.current = null;
      stopCustomTtsPlayback();
      TTSManager.getInstance().stop();
      STTManager.getInstance().stopListening();
    };
  }, []);

  const commitRooms = useCallback((next: MatchRooms) => {
    const previous = roomsRef.current;
    roomsRef.current = next;
    setRooms(next);
    void saveMatchRooms(next).then(saved => {
      if (mounted.current) setNotice(saved ? '' : '会话暂时无法保存，当前内容仍可查看。');
      if (saved) {
        for (const id of Object.keys(previous)) {
          const prior = previous[id];
          if (prior === next[id]) continue;
          const kept = new Set(next[id]?.messages.map(message => message.id));
          for (const message of prior.messages) {
            if (message.imageKind && !kept.has(message.id)) void removeMatchImage(message.id).catch(() => undefined);
          }
        }
      }
    }, () => {
      if (mounted.current) setNotice('会话暂时无法保存，当前内容仍可查看。');
    });
  }, []);

  const updateGlobalSettings = useCallback((patch: Partial<MatchGlobalSettings>) => {
    const next = saveMatchSettings({ ...globalSettingsRef.current, ...patch });
    globalSettingsRef.current = next;
    setGlobalSettings(next);
  }, []);

  const updateRoomSettings = useCallback((id: string, patch: Partial<MatchRoomSettings>) => {
    const live = roomsRef.current[id];
    if (!live) return;
    const merged: MatchRoomSettings = { ...(live.settings || {}), ...patch };
    commitRooms({ ...roomsRef.current, [id]: { ...live, settings: merged } });
  }, [commitRooms]);

  const persistDraftForRoom = useCallback((id: string, text: string) => {
    const live = roomsRef.current[id];
    if (!live) return;
    const bounded = text.slice(0, MAX_MATCH_USER_INPUT_LENGTH);
    if ((live.draft ?? '') === bounded) return;
    commitRooms({
      ...roomsRef.current,
      [id]: { ...live, draft: bounded || undefined },
    });
  }, [commitRooms]);

  const resetRound = () => { setSeenIds([]); setBatch([]); };

  const toggleFavorite = (id: string) => {
    if (!favoritesReady) return;
    const current = favoritesRef.current;
    const next = current.includes(id) ? current.filter(key => key !== id) : [...current, id];
    favoritesRef.current = next;
    setFavoriteIds(next);
    void saveMatchFavorites(next).then(saved => {
      if (mounted.current && favoritesRef.current === next) {
        setFavoritesNotice(saved ? '' : '收藏暂时无法保存，本次仍可查看。');
      }
    }, () => {
      if (mounted.current && favoritesRef.current === next) setFavoritesNotice('收藏暂时无法保存，本次仍可查看。');
    });
  };

  const updateDraft = (id: string, text: string) => {
    const bounded = text.slice(0, MAX_MATCH_USER_INPUT_LENGTH);
    setDrafts(current => ({ ...current, [id]: bounded }));
  };

  const activeRoom = activeId ? rooms[activeId] : null;
  const activeProfile = activeId ? findMatchProfile(activeId) : null;
  const draft = activeId ? drafts[activeId] ?? '' : '';
  const attached = activeId ? imageDrafts[activeId] : undefined;
  const imagePrompt = activeId ? imagePrompts[activeId] ?? '' : '';
  const mediaWork = activeId ? imageWork[activeId] : undefined;
  const mediaNotice = activeId ? imageNotices[activeId] : undefined;
  const replyState = activeId ? replyStates[activeId] : undefined;
  const replyError = activeId ? replyErrors[activeId] : undefined;
  const streamingReply = activeId ? streamingReplies[activeId] : undefined;
  const replyPending = replyState === 'pending';
  const activeSuggestions = activeId ? suggestionsByRoom[activeId] : undefined;

  const effectiveModelId = useMemo(() => {
    const selectedId = activeRoom?.settings?.connectionProfileId || globalSettings.connectionProfileId;
    if (selectedId && selectedId !== 'tavern') {
      const cp = connectionProfiles.find(item => item.id === selectedId);
      if (cp?.model) return cp.model;
    }
    return llmConfig.model;
  }, [activeRoom?.settings?.connectionProfileId, globalSettings.connectionProfileId, connectionProfiles, llmConfig.model]);

  const activeJailbreakInfo = useMemo(
    () => resolveEffectiveMatchJailbreak(jbConfig, activeRoom?.settings, globalSettings, effectiveModelId),
    [jbConfig, activeRoom?.settings, globalSettings, effectiveModelId],
  );

  const effectiveRoomModelConfigured = useMemo(() => {
    const selectedId = activeRoom?.settings?.connectionProfileId || globalSettings.connectionProfileId;
    if (selectedId === 'tavern') return true;
    if (selectedId) {
      const cp = connectionProfiles.find(item => item.id === selectedId);
      if (cp) return Boolean(cp.model && cp.baseUrl);
    }
    return hasMatchModel(llmConfig);
  }, [activeRoom?.settings?.connectionProfileId, globalSettings.connectionProfileId, connectionProfiles, llmConfig]);

  // 自动撑高多行输入框（1~4 行）
  useLayoutEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(116, Math.max(41, el.scrollHeight))}px`;
  }, [draft, activeId]);

  const leaveActiveRoom = useCallback(() => {
    if (activeId) {
      persistDraftForRoom(activeId, drafts[activeId] ?? '');
    }
    stopSpeech();
    STTManager.getInstance().stopListening();
    setVoiceListening(false);
    setVoiceProcessing(false);
    setSelectedMessageId(null);
    setDrawerTab(null);
    setActiveId(null);
  }, [activeId, drafts, persistDraftForRoom, stopSpeech]);

  useBackLayer(Boolean(activeRoom), leaveActiveRoom, 'subnav');
  useBackLayer(Boolean(previewImage), () => setPreviewImage(null));

  const lastVisibleMessageId = activeRoom?.messages.at(-1)?.id;
  useLayoutEffect(() => {
    const log = transcript.current;
    if (log && followsLatest.current) log.scrollTop = log.scrollHeight;
  }, [activeId, lastVisibleMessageId, replyPending, streamingReply]);

  useEffect(() => {
    const log = transcript.current;
    const body = transcriptBody.current;
    if (!log || !body || typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(() => {
      if (followsLatest.current) log.scrollTop = log.scrollHeight;
    });
    observer.observe(log);
    observer.observe(body);
    return () => observer.disconnect();
  }, [activeId]);

  const syncLatestPosition = (node: HTMLDivElement) => {
    const atEnd = isAtMatchLatest(node.scrollTop, node.clientHeight, node.scrollHeight);
    followsLatest.current = atEnd;
    setAtLatest(atEnd);
  };

  const goToLatest = () => {
    const log = transcript.current;
    if (!log) return;
    followsLatest.current = true;
    setAtLatest(true);
    setLocatedId(null);
    log.scrollTop = log.scrollHeight;
  };

  const locateMessage = (id: string) => {
    followsLatest.current = false;
    setLibraryTab(null);
    setLocatedId(id);
    requestAnimationFrame(() => {
      const log = transcript.current;
      const item = document.getElementById(`match-message-${id}`);
      if (!log || !item || !log.contains(item)) return;
      const bounds = item.getBoundingClientRect();
      log.scrollTop += bounds.top - log.getBoundingClientRect().top - Math.max(0, (log.clientHeight - bounds.height) / 2);
      syncLatestPosition(log);
    });
  };

  const eligible = useMemo(() => filterMatchDiscovery(MATCH_PROFILES, {
    group, style, age, nickname: mode === 'choose' ? candidateSearch : '', onlyFavorites, favoriteIds,
  }), [group, style, age, mode, candidateSearch, onlyFavorites, favoriteIds]);
  const eligibleIds = useMemo(() => new Set(eligible.map(profile => profile.id)), [eligible]);
  const favoriteSet = useMemo(() => new Set(favoriteIds), [favoriteIds]);
  const visibleBatch = batch.filter(profile => eligibleIds.has(profile.id));
  const roundRemaining = remainingMatchCandidates(eligible, seenIds).length;
  const roundFinished = eligible.length > 0 && roundRemaining === 0;
  const friends = Object.values(rooms)
    .map(room => ({
      room,
      profile: findMatchProfile(room.profileId),
      last: room.messages.at(-1),
    }))
    .filter((item): item is { room: MatchRoom; profile: MatchProfile; last: MatchMessage } => Boolean(item.profile && item.last))
    .filter(({ profile, last }) =>
      [profile.name, profile.presentation ?? '', profile.style, matchMessageSummary(last)]
        .some(value => value.includes(search.trim())),
    )
    .sort((a, b) => Number(b.room.pinned) - Number(a.room.pinned) || b.last.timestamp - a.last.timestamp);

  const openMatch = (profile: MatchProfile, starter = false) => {
    if (!ready) return;
    const current = roomsRef.current;
    if (!current[profile.id]) commitRooms({ ...current, [profile.id]: createMatchRoom(profile) });
    followsLatest.current = true;
    setAtLatest(true);
    setLibraryTab(null);
    setLocatedId(null);
    setSelectedMessageId(null);
    setDrawerTab(null);
    setActiveId(profile.id);
    setGeneratorId(null);
    setBasketRoomId(null);
    setShowStarters(starter);
    setConnectionProfiles(loadTavernConnectionProfiles());
  };

  const match = () => {
    const seen = roundFinished ? [] : seenIds;
    const next = pickMatchRound(eligible, seen, Object.keys(roomsRef.current), mode === 'blind' ? 1 : 3);
    setSeenIds([...seen, ...next.map(profile => profile.id)]);
    if (mode === 'blind' && next[0]) openMatch(next[0]);
    else setBatch(next);
  };

  const stopReply = (id: string) => {
    const request = requests.current.get(id);
    if (!request) return;
    requests.current.delete(id);
    request.abort();
    setStreamingReplies(prev => ({ ...prev, [id]: undefined }));
    setReplyStates(states => ({ ...states, [id]: 'stopped' }));
  };

  const speakMessage = useCallback(async (profile: MatchProfile, room: MatchRoom, message: MatchMessage) => {
    if (speakingMessageId === message.id) {
      stopSpeech();
      return;
    }
    const cleanText = prepareTavernSpeechText(message.content.replace(/\[附件：[^\]]+\]/g, ''));
    if (!cleanText) return;

    const seq = ++ttsSeqRef.current;
    preparedSpeechRef.current?.cancel();
    preparedSpeechRef.current = null;
    stopCustomTtsPlayback();
    TTSManager.getInstance().stop();
    TTSManager.getInstance().unlockAudioContext();
    unlockCustomTtsAudio();
    setSpeakingMessageId(message.id);

    let prepared: ReturnType<TTSManager['prepare']> | null = null;
    try {
      const customCfg = loadTavernCustomTtsConfig();
      if (customCfg.provider !== 'off') {
        const played = await speakWithCustomTts(cleanText, customCfg);
        if (played) return;
      }
      if (ttsSeqRef.current !== seq) return;
      const roomVoiceSettings = room.settings?.voiceId
        ? { enabled: true, voiceId: room.settings.voiceId }
        : undefined;
      const resolvedVoice = resolveTavernVoiceConfig(roomVoiceSettings, safetyConfig.ttsEngine) || {
        gender: profile.gender === '男' ? ('male' as const) : ('female' as const),
        rate: 1,
        pitch: 1,
      };
      prepared = TTSManager.getInstance().prepare(cleanText, resolvedVoice);
      preparedSpeechRef.current = prepared;
      await prepared.play();
    } catch {
      if (ttsSeqRef.current === seq && mounted.current) showToast('语音朗读失败，请检查语音设置。');
    } finally {
      if (prepared && preparedSpeechRef.current === prepared) {
        preparedSpeechRef.current = null;
      }
      if (ttsSeqRef.current === seq && mounted.current) {
        setSpeakingMessageId(prev => (prev === message.id ? null : prev));
      }
    }
  }, [safetyConfig.ttsEngine, showToast, speakingMessageId, stopSpeech]);

  const toggleVoiceInput = (id: string) => {
    const stt = STTManager.getInstance();
    if (voiceListening) {
      stt.finishListening();
      return;
    }
    if (replyPending || voiceProcessing) return;
    stopSpeech();
    const baseDraft = drafts[id] ?? '';
    const startEpoch = roomResetEpoch.current[id] || 0;
    void stt.startListening(
      (text, isFinal) => {
        if (!mounted.current || !roomsRef.current[id] || (roomResetEpoch.current[id] || 0) !== startEpoch) return;
        const merged = baseDraft ? `${baseDraft}${text}` : text;
        updateDraft(id, merged);
        if (isFinal && merged.trim()) {
          persistDraftForRoom(id, merged);
        }
      },
      (listening, error, processing) => {
        if (!mounted.current) return;
        setVoiceListening(listening);
        setVoiceProcessing(processing === true);
        if (error) showToast(error);
      },
      buildSttOptions(safetyConfig, [llmConfig]),
    );
  };

  const showMediaNotice = (id: string, msg?: string) => setImageNotices(current => ({ ...current, [id]: msg }));
  const updateAttached = (id: string, data?: string) => setImageDrafts(current => ({ ...current, [id]: data }));
  const finishMedia = (id: string, controller: AbortController) => {
    if (mediaRequests.current.get(id) !== controller) return;
    mediaRequests.current.delete(id);
    if (mounted.current) setImageWork(current => ({ ...current, [id]: undefined }));
  };

  const attachImage = async (id: string, file: File) => {
    if (mediaRequests.current.has(id) || requests.current.has(id)) return;
    const controller = new AbortController();
    mediaRequests.current.set(id, controller);
    setImageWork(current => ({ ...current, [id]: 'preparing' }));
    showMediaNotice(id);
    try {
      const data = await prepareMatchImage(file);
      if (!controller.signal.aborted) updateAttached(id, data);
    } catch (error) {
      if (!controller.signal.aborted) showMediaNotice(id, error instanceof Error ? error.message : '暂时无法读取这张图片。');
    } finally { finishMedia(id, controller); }
  };

  const cancelImage = (id: string) => {
    const controller = mediaRequests.current.get(id);
    if (!controller) return;
    controller.abort();
    finishMedia(id, controller);
    showMediaNotice(id, '已取消生图。');
  };

  const generatePicture = async (id: string, overridePrompt?: string) => {
    const prompt = (overridePrompt ?? imagePrompts[id] ?? '').trim();
    if (!prompt || mediaRequests.current.has(id) || requests.current.has(id)) return;
    const controller = new AbortController();
    mediaRequests.current.set(id, controller);
    setImageWork(current => ({ ...current, [id]: 'generating' }));
    showMediaNotice(id);
    const message = makeMatchMessage('assistant', '', 'generated');
    let stored = false;
    let committed = false;
    try {
      const data = await generateMatchImage(prompt, llmConfig, controller.signal);
      if (controller.signal.aborted) return;
      stored = await saveMatchImage(message.id, data);
      if (!stored) throw new Error('本地存储空间不足，生成的图片未加入聊天。');
      const live = roomsRef.current[id];
      if (controller.signal.aborted || !live) return;
      commitRooms({ ...roomsRef.current, [id]: appendMatchMessage(live, message) });
      committed = true;
      setGeneratorId(current => (current === id ? null : current));
      setImagePrompts(current => ({ ...current, [id]: undefined }));
    } catch (error) {
      if (!controller.signal.aborted) showMediaNotice(id, error instanceof Error ? error.message : '生图失败。');
    } finally {
      if (stored && !committed) void removeMatchImage(message.id).catch(() => undefined);
      finishMedia(id, controller);
    }
  };

  const generateAiSelfie = async (profile: MatchProfile) => {
    const id = profile.id;
    const liveRoom = roomsRef.current[id];
    if (!liveRoom || mediaRequests.current.has(id) || requests.current.has(id)) return;
    const controller = new AbortController();
    mediaRequests.current.set(id, controller);
    setImageWork(current => ({ ...current, [id]: 'selfie' }));
    showMediaNotice(id, `${profile.name} 正在挑照片并生成画面…`);
    let messageId = '';
    let stored = false;
    let committed = false;
    try {
      const spec = await generateMatchSelfieSpec(profile, liveRoom, llmConfig, controller.signal, {
        globalSettings: globalSettingsRef.current,
        connectionProfiles,
      });
      if (controller.signal.aborted) return;
      const data = await generateMatchImage(spec.imagePrompt, llmConfig, controller.signal);
      if (controller.signal.aborted) return;
      const message = makeMatchMessage('assistant', spec.caption, 'generated', {
        aiImageContext: spec.aiImageContext,
      });
      messageId = message.id;
      stored = await saveMatchImage(message.id, data);
      if (!stored) throw new Error('本地存储空间不足，照片未能加入聊天。');
      const live = roomsRef.current[id];
      if (controller.signal.aborted || !live) return;
      commitRooms({ ...roomsRef.current, [id]: appendMatchMessage(live, message) });
      committed = true;
      showMediaNotice(id);
    } catch (error) {
      if (!controller.signal.aborted) showMediaNotice(id, error instanceof Error ? error.message : '让 TA 发图失败。');
    } finally {
      if (stored && !committed && messageId) void removeMatchImage(messageId).catch(() => undefined);
      finishMedia(id, controller);
    }
  };

  const maybeAutoSummarizeMemory = useCallback((profile: MatchProfile, room: MatchRoom) => {
    const textCount = room.messages.filter(m => m.imageKind !== 'generated' && m.content.trim()).length;
    const lastSummarized = room.lastSummarizedCount ?? 0;
    if (textCount < 22 || textCount - lastSummarized < 20) return;
    summaryControllers.current.get(profile.id)?.abort();
    const controller = new AbortController();
    summaryControllers.current.set(profile.id, controller);
    const epoch = roomResetEpoch.current[profile.id] || 0;
    void summarizeMatchRoomMemory(profile, room, llmConfig, controller.signal, {
      globalSettings: globalSettingsRef.current,
      connectionProfiles,
    }).then((facts) => {
      if (!mounted.current || controller.signal.aborted || (roomResetEpoch.current[profile.id] || 0) !== epoch || facts.length === 0) return;
      const live = roomsRef.current[profile.id];
      if (!live) return;
      const existing = live.memories || [];
      const seen = new Set(existing.map(item => item.text));
      const added = facts
        .filter(text => !seen.has(text))
        .map((text, idx) => ({
          id: `mem_auto_${Date.now()}_${idx}`,
          text,
          source: 'auto' as const,
          createdAt: Date.now(),
        }));
      commitRooms({
        ...roomsRef.current,
        [profile.id]: {
          ...live,
          memories: [...existing, ...added].slice(-30),
          lastSummarizedCount: textCount,
        },
      });
    }).catch(() => undefined).finally(() => {
      if (summaryControllers.current.get(profile.id) === controller) {
        summaryControllers.current.delete(profile.id);
      }
    });
  }, [commitRooms, connectionProfiles, llmConfig]);

  const shouldSplitBubblesForRoom = (room: MatchRoom): boolean => {
    if (room.settings?.splitMultiBubbles === 'on') return true;
    if (room.settings?.splitMultiBubbles === 'off') return false;
    return globalSettingsRef.current.splitMultiBubbles;
  };

  const send = async (profile: MatchProfile, input?: string, modeTrigger: 'normal' | 'continue' = 'normal') => {
    const id = profile.id;
    if (!roomsRef.current[id] || requests.current.has(id) || mediaRequests.current.has(id)) return;
    const text = input?.trim().slice(0, MAX_MATCH_USER_INPUT_LENGTH) ?? '';
    const image = input !== undefined ? imageDrafts[id] : undefined;
    if (modeTrigger === 'normal') {
      if (input !== undefined && !text && !image) return;
      if (input === undefined && roomsRef.current[id].messages.at(-1)?.role !== 'user') return;
    }
    STTManager.getInstance().stopListening();
    setVoiceListening(false);
    setVoiceProcessing(false);
    unlockCustomTtsAudio();
    const controller = new AbortController();
    const message = input !== undefined ? makeMatchMessage('user', text, image ? 'upload' : undefined) : undefined;
    let committed = false;
    let stored = false;
    requests.current.set(id, controller);
    setReplyStates(states => ({ ...states, [id]: 'pending' }));
    setReplyErrors(errs => ({ ...errs, [id]: undefined }));
    setStreamingReplies(prev => ({ ...prev, [id]: undefined }));
    setSuggestionsByRoom(prev => ({ ...prev, [id]: undefined }));
    setSelectedMessageId(null);
    showMediaNotice(id);
    try {
      if (image && message) {
        stored = await saveMatchImage(message.id, image);
        if (controller.signal.aborted) return;
        if (!stored) {
          showMediaNotice(id, '图片没存下来，草稿已保留。请释放本地空间后重试。');
          return;
        }
      }
      const liveRoom = roomsRef.current[id];
      if (!liveRoom || controller.signal.aborted) return;
      const nextRoom: MatchRoom = message
        ? {
            ...appendMatchMessage(liveRoom, message),
            draft: undefined,
            affinity: bumpMatchAffinity(liveRoom.affinity, text, profile.style),
          }
        : liveRoom;
      if (message) {
        commitRooms({ ...roomsRef.current, [id]: nextRoom });
        committed = true;
        updateDraft(id, '');
        updateAttached(id);
        setShowStarters(false);
      }

      const result = await generateMatchReplyRich(profile, nextRoom, llmConfig, controller.signal, {
        globalSettings: globalSettingsRef.current,
        trigger: modeTrigger,
        jailbreakConfig: loadTavernJailbreakConfig(),
        emergencyLocked: safetyConfig.emergencyLock,
        connectionProfiles,
        onStream: (partial) => {
          if (!mounted.current || controller.signal.aborted || requests.current.get(id) !== controller) return;
          setStreamingReplies(prev => ({ ...prev, [id]: partial }));
        },
      });
      if (!mounted.current || controller.signal.aborted || requests.current.get(id) !== controller) return;
      const live = roomsRef.current[id];
      if (!live) return;

      const bubbleTexts = shouldSplitBubblesForRoom(live)
        ? splitMatchReplyBubbles(result.reply)
        : [result.reply];
      let updatedRoom = live;
      let lastCreated: MatchMessage | null = null;
      bubbleTexts.forEach((chunk, idx) => {
        const isLastChunk = idx === bubbleTexts.length - 1;
        const msg = makeMatchMessage(
          'assistant',
          chunk,
          undefined,
          isLastChunk && result.toolCalls.length > 0 ? { toolCalls: result.toolCalls } : undefined,
        );
        lastCreated = msg;
        updatedRoom = appendMatchMessage(updatedRoom, msg);
      });
      commitRooms({ ...roomsRef.current, [id]: updatedRoom });
      maybeAutoSummarizeMemory(profile, updatedRoom);

      if (globalSettingsRef.current.autoPlayVoice && lastCreated && activeIdRef.current === id) {
        void speakMessage(profile, updatedRoom, {
          ...(lastCreated as MatchMessage),
          content: result.reply,
        });
      }
    } catch (error) {
      if (mounted.current && !controller.signal.aborted && requests.current.get(id) === controller) {
        setReplyStates(states => ({ ...states, [id]: 'failed' }));
        setReplyErrors(errs => ({ ...errs, [id]: describeMatchError(error) }));
      }
    } finally {
      if (stored && !committed && message) void removeMatchImage(message.id).catch(() => undefined);
      if (requests.current.get(id) === controller) {
        requests.current.delete(id);
        if (mounted.current) {
          setStreamingReplies(prev => ({ ...prev, [id]: undefined }));
          setReplyStates(states => (states[id] === 'pending' ? { ...states, [id]: undefined } : states));
        }
      }
    }
  };

  const handleRegenerate = async (profile: MatchProfile, targetMessage: MatchMessage) => {
    const id = profile.id;
    const liveRoom = roomsRef.current[id];
    if (!liveRoom || requests.current.has(id) || mediaRequests.current.has(id)) return;
    const targetIdx = liveRoom.messages.findIndex(m => m.id === targetMessage.id);
    if (targetIdx < 0) return;

    let sliceEnd = targetIdx;
    while (
      sliceEnd > 1
      && liveRoom.messages[sliceEnd - 1]?.role === 'assistant'
      && liveRoom.messages[sliceEnd - 1]?.imageKind !== 'generated'
    ) {
      sliceEnd -= 1;
    }
    const historyBefore = liveRoom.messages.slice(0, sliceEnd);
    const controller = new AbortController();
    requests.current.set(id, controller);
    setReplyStates(states => ({ ...states, [id]: 'pending' }));
    setReplyErrors(errs => ({ ...errs, [id]: undefined }));
    setStreamingReplies(prev => ({ ...prev, [id]: undefined }));

    try {
      const result = await generateMatchReplyRich(profile, liveRoom, llmConfig, controller.signal, {
        globalSettings: globalSettingsRef.current,
        trigger: 'regenerate',
        jailbreakConfig: loadTavernJailbreakConfig(),
        emergencyLocked: safetyConfig.emergencyLock,
        connectionProfiles,
        overrideMessages: historyBefore.length > 0 ? historyBefore : liveRoom.messages.slice(0, 1),
        onStream: (partial) => {
          if (!mounted.current || controller.signal.aborted || requests.current.get(id) !== controller) return;
          setStreamingReplies(prev => ({ ...prev, [id]: partial }));
        },
      });
      if (!mounted.current || controller.signal.aborted || requests.current.get(id) !== controller) return;
      const live = roomsRef.current[id];
      if (!live) return;
      const siblingMessages = liveRoom.messages.slice(sliceEnd, targetIdx);
      const orphanedSiblingIds = new Set(siblingMessages.map((m) => m.id));
      const combinedOriginal = siblingMessages.length > 0
        ? [...siblingMessages.map((m) => m.content), targetMessage.content].filter(Boolean).join('\n\n')
        : null;
      const cleanedLive = orphanedSiblingIds.size > 0
        ? {
            ...live,
            messages: live.messages
              .filter((m) => !orphanedSiblingIds.has(m.id))
              .map((m) => (
                m.id === targetMessage.id && combinedOriginal && (!m.swipes || m.swipes.length === 0)
                  ? { ...m, content: combinedOriginal, swipes: [combinedOriginal], activeSwipeIndex: 0 }
                  : m
              )),
          }
        : live;
      const nextRoom = recordMatchMessageSwipe(cleanedLive, targetMessage.id, result.reply, result.toolCalls);
      commitRooms({ ...roomsRef.current, [id]: nextRoom });
      showToast('已换一条新回复，可用左右箭头对比版本。');
    } catch (error) {
      if (mounted.current && !controller.signal.aborted && requests.current.get(id) === controller) {
        setReplyStates(states => ({ ...states, [id]: 'failed' }));
        setReplyErrors(errs => ({ ...errs, [id]: describeMatchError(error) }));
      }
    } finally {
      if (requests.current.get(id) === controller) {
        requests.current.delete(id);
        if (mounted.current) {
          setStreamingReplies(prev => ({ ...prev, [id]: undefined }));
          setReplyStates(states => (states[id] === 'pending' ? { ...states, [id]: undefined } : states));
        }
      }
    }
  };

  const handleRequestSuggestions = async (profile: MatchProfile) => {
    const id = profile.id;
    const liveRoom = roomsRef.current[id];
    if (!liveRoom) return;
    suggestAbortRef.current?.abort();
    const controller = new AbortController();
    suggestAbortRef.current = controller;
    setShowStarters(false);
    setGeneratorId(null);
    setSuggestLoadingRoom(id);
    try {
      const items = await generateMatchReplySuggestions(profile, liveRoom, llmConfig, controller.signal, {
        globalSettings: globalSettingsRef.current,
        connectionProfiles,
      });
      if (!mounted.current || controller.signal.aborted) return;
      setSuggestionsByRoom(prev => ({ ...prev, [id]: items }));
    } catch {
      if (!controller.signal.aborted && mounted.current) showToast('暂时没能生成建议，请稍后再试。');
    } finally {
      if (mounted.current && suggestAbortRef.current === controller) {
        setSuggestLoadingRoom(null);
      }
    }
  };

  const handleManualSummarizeMemory = async (profile: MatchProfile) => {
    const id = profile.id;
    const liveRoom = roomsRef.current[id];
    if (!liveRoom || summarizingRoom) return;
    setSummarizingRoom(id);
    summaryControllers.current.get(id)?.abort();
    const controller = new AbortController();
    summaryControllers.current.set(id, controller);
    const epoch = roomResetEpoch.current[id] || 0;
    try {
      const facts = await summarizeMatchRoomMemory(profile, liveRoom, llmConfig, controller.signal, {
        globalSettings: globalSettingsRef.current,
        connectionProfiles,
      });
      if (!mounted.current || controller.signal.aborted || (roomResetEpoch.current[id] || 0) !== epoch) return;
      if (facts.length === 0) {
        showToast('当前对话还不够长，多聊几句再总结吧。');
        return;
      }
      const live = roomsRef.current[id];
      if (!live) return;
      const existing = live.memories || [];
      const seen = new Set(existing.map(item => item.text));
      const added = facts
        .filter(text => !seen.has(text))
        .map((text, idx) => ({
          id: `mem_auto_${Date.now()}_${idx}`,
          text,
          source: 'auto' as const,
          createdAt: Date.now(),
        }));
      const textCount = live.messages.filter(m => m.imageKind !== 'generated' && m.content.trim()).length;
      commitRooms({
        ...roomsRef.current,
        [id]: {
          ...live,
          memories: [...existing, ...added].slice(-30),
          lastSummarizedCount: textCount,
        },
      });
      showToast(added.length > 0 ? `已提炼 ${added.length} 条新记忆。` : '已有记忆已涵盖当前内容。');
    } catch (error) {
      if (mounted.current && !controller.signal.aborted) showToast(describeMatchError(error));
    } finally {
      if (summaryControllers.current.get(id) === controller) {
        summaryControllers.current.delete(id);
      }
      if (mounted.current) setSummarizingRoom(null);
    }
  };

  const handleExportToTavern = async (profile: MatchProfile) => {
    const live = roomsRef.current[profile.id];
    if (!live || exportingTavernRoom) return;
    setExportingTavernRoom(profile.id);
    try {
      const avatarDataUrl = await extractMatchAvatarDataUrl(profile);
      await exportMatchRoomToTavern(profile, live, avatarDataUrl);
      if (!mounted.current) return;
      setExportedTavernIds(prev => ({ ...prev, [profile.id]: true }));
      showToast(`已将 ${profile.name} 转存为酒馆角色卡！`);
    } catch {
      if (mounted.current) showToast('转存酒馆角色卡失败，请稍后重试。');
    } finally {
      if (mounted.current) setExportingTavernRoom(null);
    }
  };

  const handleDeleteRoom = (id: string) => {
    roomResetEpoch.current[id] = (roomResetEpoch.current[id] || 0) + 1;
    summaryControllers.current.get(id)?.abort();
    summaryControllers.current.delete(id);
    stopReply(id);
    cancelImage(id);
    if (activeId === id) {
      STTManager.getInstance().stopListening();
      setVoiceListening(false);
      setVoiceProcessing(false);
      stopSpeech();
      setDrawerTab(null);
      setActiveId(null);
    }
    const next = { ...roomsRef.current };
    delete next[id];
    commitRooms(next);
    setDrafts(prev => { const copy = { ...prev }; delete copy[id]; return copy; });
    setImageDrafts(prev => ({ ...prev, [id]: undefined }));
    setReplyStates(prev => ({ ...prev, [id]: undefined }));
    setReplyErrors(prev => ({ ...prev, [id]: undefined }));
    setSuggestionsByRoom(prev => ({ ...prev, [id]: undefined }));
    setConfirmLobbyDeleteId(null);
    showToast('已删除该好友与会话。');
  };

  const handleResetRoom = (profile: MatchProfile, keepMemories: boolean) => {
    const id = profile.id;
    roomResetEpoch.current[id] = (roomResetEpoch.current[id] || 0) + 1;
    summaryControllers.current.get(id)?.abort();
    summaryControllers.current.delete(id);
    stopReply(id);
    cancelImage(id);
    STTManager.getInstance().stopListening();
    setVoiceListening(false);
    setVoiceProcessing(false);
    stopSpeech();
    const live = roomsRef.current[id];
    if (!live) return;
    const { room: resetRoom } = resetMatchRoom(live, profile, keepMemories);
    commitRooms({ ...roomsRef.current, [id]: resetRoom });
    updateDraft(id, '');
    setSelectedMessageId(null);
    setDrawerTab(null);
    showToast(keepMemories ? '已清空聊天记录，保留了长期记忆。' : '已重置会话，回到开场白。');
  };

  const toggleTheme = () => {
    updateGlobalSettings({ theme: globalSettings.theme === 'dark' ? 'light' : 'dark' });
  };

  if (activeRoom && activeProfile) {
    const lastMessage = activeRoom.messages.at(-1);
    const needsReply = lastMessage?.role === 'user' && !replyPending;
    const basketOpen = basketRoomId === activeProfile.id;
    const latestAssistantId = (() => {
      for (let i = activeRoom.messages.length - 1; i >= 1; i -= 1) {
        const item = activeRoom.messages[i];
        if (item.role === 'user') return undefined;
        if (item.role === 'assistant' && item.imageKind !== 'generated') return item.id;
      }
      return undefined;
    })();
    const latestUserId = [...activeRoom.messages].reverse().find(m => m.role === 'user')?.id;
    const hardwareActive = Boolean(activeRoom.settings?.hardwareEnabled && !safetyConfig.emergencyLock);

    return (
      <section className="match-view match-chat" data-theme={globalSettings.theme} aria-label={`与${activeProfile.name}聊天`}>
        <header className="match-chat-head">
          <button type="button" className="match-icon" aria-label="返回匹配" onClick={leaveActiveRoom}>
            <ArrowLeft size={21} />
          </button>
          <button
            type="button"
            className="match-chat-identity-btn"
            aria-label={`查看 ${activeProfile.name} 资料与设定`}
            onClick={() => setDrawerTab('profile')}
          >
            <MatchAvatar profile={activeProfile} />
            <div className="match-chat-identity">
              <strong>
                {activeProfile.name}
                <span>AI</span>
                {activeProfile.presentation && <span>{activeProfile.presentation}</span>}
                {hardwareActive && <span className="match-badge-hw"><Zap size={9} />联动</span>}
              </strong>
              <small>{activeProfile.scene}</small>
            </div>
          </button>
          <button
            type="button"
            className={`match-icon match-jb-btn${activeJailbreakInfo.enabled ? ' is-active' : ''}`}
            aria-label={activeJailbreakInfo.enabled ? `破甲已生效：${activeJailbreakInfo.presetName}` : '破甲预设设置'}
            title={activeJailbreakInfo.enabled ? `破甲已开 · ${activeJailbreakInfo.presetName}` : '点击配置破甲预设'}
            onClick={() => setJbModalOpen(true)}
          >
            <ShieldOff size={17} />
          </button>
          <button
            type="button"
            className="match-icon"
            aria-label={globalSettings.theme === 'dark' ? '切换浅粉日间模式' : '切换深夜护眼模式'}
            onClick={toggleTheme}
          >
            {globalSettings.theme === 'dark' ? <Sun size={17} /> : <Moon size={17} />}
          </button>
          <button
            type="button"
            className="match-icon"
            aria-label="收藏角色"
            aria-pressed={favoriteSet.has(activeRoom.profileId)}
            disabled={!favoritesReady}
            onClick={() => toggleFavorite(activeRoom.profileId)}
          >
            <Heart size={17} fill={favoriteSet.has(activeRoom.profileId) ? 'currentColor' : 'none'} />
          </button>
          <button
            type="button"
            className="match-icon"
            aria-label="角色档案与聊天设定"
            onClick={() => setDrawerTab('profile')}
          >
            <SlidersHorizontal size={17} />
          </button>
        </header>

        <div
          className="match-transcript"
          ref={transcript}
          data-allow-scroll="true"
          role="log"
          aria-label="聊天消息"
          onScroll={event => syncLatestPosition(event.currentTarget)}
          onClick={event => {
            if (event.target === event.currentTarget) setSelectedMessageId(null);
          }}
        >
          <div ref={transcriptBody}>
            {!effectiveRoomModelConfigured && (
              <p className="match-system">当前显示角色的示例回复。连接模型或在右上角选择酒馆通道后可自由聊天。</p>
            )}
            {activeRoom.messages.map((message, index) => {
              const prev = index > 0 ? activeRoom.messages[index - 1] : null;
              const showTimeDivider = !prev || message.timestamp - prev.timestamp >= TIME_DIVIDER_GAP_MS;
              return (
                <React.Fragment key={message.id}>
                  {showTimeDivider && (
                    <div className="match-time-divider">
                      <time dateTime={new Date(message.timestamp).toISOString()}>
                        {dividerTimeLabel(message.timestamp)}
                      </time>
                    </div>
                  )}
                  <div
                    id={`match-message-${message.id}`}
                    data-located={locatedId === message.id ? 'true' : undefined}
                    className={`match-message match-message-${message.role}`}
                  >
                    {message.role === 'assistant' && <MatchAvatar profile={activeProfile} />}
                    <MatchBubbleContent
                      message={message}
                      isLatest={index === activeRoom.messages.length - 1}
                      isLatestAssistant={message.id === latestAssistantId}
                      isLatestUser={message.id === latestUserId}
                      selected={selectedMessageId === message.id}
                      busy={replyPending || Boolean(mediaWork)}
                      speakingThis={speakingMessageId === message.id}
                      onToggleSelect={() => setSelectedMessageId(prevId => (prevId === message.id ? null : message.id))}
                      onSpeak={() => void speakMessage(activeProfile, activeRoom, message)}
                      onRegenerate={() => void handleRegenerate(activeProfile, message)}
                      onSwipe={(delta) => {
                        const live = roomsRef.current[activeProfile.id];
                        if (!live) return;
                        commitRooms({ ...roomsRef.current, [activeProfile.id]: switchMatchMessageSwipe(live, message.id, delta) });
                      }}
                      onEditSave={(nextContent, resendAfter) => {
                        const live = roomsRef.current[activeProfile.id];
                        if (!live) return;
                        let updated = editMatchMessage(live, message.id, nextContent);
                        if (resendAfter) {
                          updated = rewindMatchRoomTo(updated, message.id).room;
                        }
                        commitRooms({ ...roomsRef.current, [activeProfile.id]: updated });
                        setSelectedMessageId(null);
                        if (resendAfter) {
                          void send(activeProfile);
                        }
                      }}
                      onCopy={() => {
                        void navigator.clipboard.writeText(message.content).then(
                          () => showToast('已复制到剪贴板'),
                          () => showToast('复制失败，请手动长按选择文字'),
                        );
                      }}
                      onRewind={() => {
                        const live = roomsRef.current[activeProfile.id];
                        if (!live) return;
                        summaryControllers.current.get(activeProfile.id)?.abort();
                        summaryControllers.current.delete(activeProfile.id);
                        roomResetEpoch.current[activeProfile.id] = (roomResetEpoch.current[activeProfile.id] || 0) + 1;
                        const { room: rewound } = rewindMatchRoomTo(live, message.id);
                        commitRooms({ ...roomsRef.current, [activeProfile.id]: rewound });
                        setSelectedMessageId(null);
                        showToast('已回溯到此条消息。');
                      }}
                      onDelete={() => {
                        const live = roomsRef.current[activeProfile.id];
                        if (!live) return;
                        const { room: nextRoom } = deleteMatchMessage(live, message.id, activeProfile);
                        commitRooms({ ...roomsRef.current, [activeProfile.id]: nextRoom });
                        setSelectedMessageId(null);
                      }}
                      onGenerateFromAttachment={(desc) => {
                        setImagePrompts(prevPrompts => ({ ...prevPrompts, [activeProfile.id]: desc }));
                        setGeneratorId(activeProfile.id);
                        showToast('已把附件画面描述填入生图框，点「生成并加入聊天」即可画出来。');
                      }}
                      renderStoredImage={message.imageKind ? <MatchStoredImage message={message} onOpen={setPreviewImage} /> : undefined}
                    />
                  </div>
                </React.Fragment>
              );
            })}

            {replyPending && streamingReply && (
              <div className="match-message match-message-assistant match-message-streaming">
                <MatchAvatar profile={activeProfile} />
                <div className="match-bubble">
                  <div className="match-bubble-body">
                    <p>{streamingReply}<span className="match-stream-caret" aria-hidden="true" /></p>
                  </div>
                </div>
              </div>
            )}

            {replyPending && (
              <div className="match-retry">
                <span role="status">{activeProfile.name} 正在输入…</span>
                <button type="button" onClick={() => stopReply(activeProfile.id)}><Square size={12} /> 停止回复</button>
              </div>
            )}

            {(needsReply || replyState === 'failed') && !replyPending && (
              <div className="match-retry match-retry-error">
                <span role="status">
                  {replyState === 'failed'
                    ? (replyError || '这条回复没送达')
                    : replyState === 'stopped'
                      ? '已停止回复'
                      : '这条消息还没有回复'}
                </span>
                {needsReply && (
                  <button type="button" onClick={() => void send(activeProfile)}>重试</button>
                )}
              </div>
            )}
          </div>
        </div>

        {!atLatest && (
          <div className="match-latest-bar">
            <button type="button" onClick={goToLatest}><ArrowDown size={15} aria-hidden="true" />回到最新</button>
          </div>
        )}

        {libraryTab && (
          <MatchRoomLibrary
            initialTab={libraryTab}
            profileName={activeProfile.name}
            messages={activeRoom.messages}
            onClose={() => setLibraryTab(null)}
            onLocate={locateMessage}
            onPreview={setPreviewImage}
          />
        )}

        {drawerTab && (
          <MatchProfileDrawer
            initialTab={drawerTab}
            profile={activeProfile}
            room={activeRoom}
            isFavorite={favoriteSet.has(activeRoom.profileId)}
            favoritesReady={favoritesReady}
            globalSettings={globalSettings}
            connectionProfiles={connectionProfiles}
            jailbreakEnabled={activeJailbreakInfo.enabled}
            jailbreakPresetName={activeJailbreakInfo.presetName}
            ttsEngine={safetyConfig.ttsEngine}
            emergencyLocked={safetyConfig.emergencyLock}
            summarizingMemory={summarizingRoom === activeProfile.id}
            exportingToTavern={exportingTavernRoom === activeProfile.id}
            exportedToTavern={Boolean(exportedTavernIds[activeProfile.id])}
            onClose={() => setDrawerTab(null)}
            onToggleFavorite={() => toggleFavorite(activeRoom.profileId)}
            onTogglePin={() => {
              const live = roomsRef.current[activeRoom.profileId];
              if (!live) return;
              commitRooms({ ...roomsRef.current, [live.profileId]: { ...live, pinned: !live.pinned } });
            }}
            onUpdateRoomSettings={(patch) => updateRoomSettings(activeRoom.profileId, patch)}
            onUpdateGlobalSettings={updateGlobalSettings}
            onAddMemory={(memText) => {
              const live = roomsRef.current[activeRoom.profileId];
              if (!live) return;
              const existing = live.memories || [];
              const nextMem = [
                ...existing,
                { id: `mem_man_${Date.now()}`, text: memText.slice(0, 300), source: 'manual' as const, createdAt: Date.now() },
              ].slice(-30);
              commitRooms({ ...roomsRef.current, [live.profileId]: { ...live, memories: nextMem } });
            }}
            onRemoveMemory={(memId) => {
              const live = roomsRef.current[activeRoom.profileId];
              if (!live) return;
              commitRooms({
                ...roomsRef.current,
                [live.profileId]: { ...live, memories: (live.memories || []).filter(item => item.id !== memId) },
              });
            }}
            onSummarizeMemory={() => void handleManualSummarizeMemory(activeProfile)}
            onOpenJailbreakModal={() => {
              setDrawerTab(null);
              setJbModalOpen(true);
            }}
            onResetRoom={(keepMemories) => handleResetRoom(activeProfile, keepMemories)}
            onDeleteRoom={() => handleDeleteRoom(activeProfile.id)}
            onExportToTavern={() => void handleExportToTavern(activeProfile)}
            onJumpToTavern={() => {
              setDrawerTab(null);
              setActiveTab('tavern');
            }}
          />
        )}

        {(toast || mediaNotice || notice || favoritesNotice) && (
          <p className="match-system match-toast-bar" role="status">{toast || mediaNotice || notice || favoritesNotice}</p>
        )}
        {previewImage && <MatchImageViewer image={previewImage} close={() => setPreviewImage(null)} />}

        <div className="match-composer">
          {(generatorId === activeProfile.id || mediaWork === 'generating') && (
            <section className="match-image-generator" aria-label="生成图片">
              <label>
                想生成什么画面？
                <textarea
                  rows={2}
                  maxLength={600}
                  value={imagePrompt}
                  disabled={mediaWork === 'generating'}
                  placeholder="例如：雨夜便利店的窗边，一杯热咖啡"
                  onChange={event => setImagePrompts(current => ({ ...current, [activeProfile.id]: event.target.value }))}
                />
              </label>
              <p>沿用已配置的生图通道。只发送这里的描述，不发送聊天或附件。</p>
              <div>
                {mediaWork === 'generating' ? (
                  <button type="button" onClick={() => cancelImage(activeProfile.id)}>取消生成</button>
                ) : (
                  <>
                    <button type="button" onClick={() => setGeneratorId(null)}>收起</button>
                    <button
                      type="button"
                      disabled={!imagePrompt.trim() || replyPending || Boolean(mediaWork)}
                      onClick={() => void generatePicture(activeProfile.id)}
                    >
                      生成并加入聊天
                    </button>
                  </>
                )}
              </div>
            </section>
          )}

          {(mediaWork === 'preparing' || mediaWork === 'selfie') && (
            <div className="match-media-progress" role="status">
              <Loader2 size={14} className="animate-spin" />
              <span>{mediaWork === 'selfie' ? `${activeProfile.name} 正在准备照片…` : '正在准备图片…'}</span>
              <button type="button" onClick={() => cancelImage(activeProfile.id)}>取消</button>
            </div>
          )}

          {attached && (
            <div className="match-attachment-draft">
              <button type="button" aria-label="预览待发送图片" onClick={() => setPreviewImage(attached)}>
                <img src={attached} alt="待发送图片" />
              </button>
              <span>待发送图片 · 发送后由聊天模型处理</span>
              <button
                type="button"
                aria-label="移除待发送图片"
                disabled={replyPending}
                onClick={() => updateAttached(activeProfile.id)}
              >
                <X size={17} />
              </button>
            </div>
          )}

          <input
            hidden
            ref={imageInput}
            type="file"
            aria-label="选取聊天图片"
            accept={MATCH_IMAGE_ACCEPT}
            onChange={event => {
              const file = event.target.files?.[0];
              event.target.value = '';
              if (file) void attachImage(activeProfile.id, file);
            }}
          />

          {(suggestLoadingRoom === activeProfile.id || (activeSuggestions && activeSuggestions.length > 0)) && (
            <div className="match-suggestions" aria-label="AI 回复建议">
              <div className="match-suggestions-head">
                <span><Lightbulb size={13} aria-hidden="true" /> 帮我想想</span>
                <div>
                  <button
                    type="button"
                    disabled={suggestLoadingRoom === activeProfile.id}
                    onClick={() => void handleRequestSuggestions(activeProfile)}
                  >
                    <RefreshCw size={12} className={suggestLoadingRoom === activeProfile.id ? 'animate-spin' : undefined} /> 换一批
                  </button>
                  <button
                    type="button"
                    aria-label="关闭回复建议"
                    onClick={() => setSuggestionsByRoom(prev => ({ ...prev, [activeProfile.id]: undefined }))}
                  >
                    <X size={13} />
                  </button>
                </div>
              </div>
              {suggestLoadingRoom === activeProfile.id ? (
                <p className="match-suggestions-loading">正在结合对话构思下一句…</p>
              ) : (
                <div className="match-suggestions-list">
                  {activeSuggestions?.map((line, i) => (
                    <button
                      key={`${i}-${line}`}
                      type="button"
                      onClick={() => {
                        updateDraft(activeProfile.id, line);
                        setSuggestionsByRoom(prev => ({ ...prev, [activeProfile.id]: undefined }));
                        textareaRef.current?.focus();
                      }}
                    >
                      {line}
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}

          {showStarters && (
            <div className="match-starters" aria-label="场景开场句">
              {MATCH_SCENE_STARTERS[activeProfile.style].map(line => (
                <button
                  key={line}
                  type="button"
                  onClick={() => {
                    updateDraft(activeProfile.id, line);
                    setShowStarters(false);
                    textareaRef.current?.focus();
                  }}
                >
                  {line}
                </button>
              ))}
            </div>
          )}

          <form
            ref={composer}
            onSubmit={event => {
              event.preventDefault();
              void send(activeProfile, draft);
            }}
          >
            <button
              type="button"
              className={`match-icon match-voice-btn${voiceListening ? ' is-recording' : ''}`}
              aria-label={voiceListening ? '结束语音输入' : '语音输入'}
              disabled={replyPending || voiceProcessing}
              onClick={() => toggleVoiceInput(activeProfile.id)}
            >
              {voiceProcessing
                ? <Loader2 size={17} className="animate-spin" />
                : voiceListening
                  ? <MicOff size={18} />
                  : <Mic size={18} />}
            </button>
            <textarea
              ref={textareaRef}
              rows={1}
              aria-label="消息"
              autoComplete="off"
              maxLength={MAX_MATCH_USER_INPUT_LENGTH}
              placeholder={voiceListening ? '正在听你说话… 再点麦克风结束' : '说点什么…'}
              value={draft}
              onChange={event => updateDraft(activeProfile.id, event.target.value)}
              onBlur={() => persistDraftForRoom(activeProfile.id, draft)}
              onKeyDown={event => {
                if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) {
                  const isTouch = typeof window !== 'undefined' && window.matchMedia?.('(pointer: coarse)').matches;
                  if (!isTouch) {
                    event.preventDefault();
                    if ((draft.trim() || attached) && !replyPending && !mediaWork) {
                      void send(activeProfile, draft);
                    }
                  }
                }
              }}
            />
            <button
              type="button"
              className="match-icon match-tools-trigger"
              aria-label="聊天工具收纳篮"
              aria-haspopup="dialog"
              aria-controls={basketOpen ? 'match-tools-basket' : undefined}
              aria-expanded={basketOpen}
              onClick={() => setBasketRoomId(basketOpen ? null : activeProfile.id)}
            >
              <Grid2X2 size={19} aria-hidden="true" />
            </button>
            <button
              type="submit"
              className="match-send"
              aria-label="发送消息"
              disabled={(!draft.trim() && !attached) || replyPending || Boolean(mediaWork)}
            >
              <Send size={17} />
            </button>
          </form>

          {basketOpen && (
            <MatchToolsBasket
              anchor={composer.current}
              onClose={() => setBasketRoomId(null)}
              uploadDisabled={replyPending || Boolean(mediaWork)}
              generateDisabled={replyPending || Boolean(mediaWork)}
              continueDisabled={replyPending || Boolean(mediaWork) || needsReply}
              onUpload={() => imageInput.current?.click()}
              onGenerate={() => { setShowStarters(false); setGeneratorId(activeProfile.id); }}
              onSelfie={() => void generateAiSelfie(activeProfile)}
              onSuggest={() => void handleRequestSuggestions(activeProfile)}
              onStarters={() => { setGeneratorId(null); setShowStarters(true); }}
              onContinue={() => void send(activeProfile, undefined, 'continue')}
              onHistory={() => setLibraryTab('history')}
              onGallery={() => setLibraryTab('gallery')}
              onSettings={() => setDrawerTab('profile')}
            />
          )}
        </div>

        <TavernJailbreakModal
          open={jbModalOpen}
          scope="companion"
          currentModelId={effectiveModelId}
          onClose={() => setJbModalOpen(false)}
          onSaved={(saved) => {
            setJbConfig(saved);
            showToast(saved.enabled ? '破甲预设已保存并同步到匹配聊天。' : '破甲预设已保存。');
          }}
        />
      </section>
    );
  }

  const lobbyJbInfo = resolveEffectiveMatchJailbreak(jbConfig, undefined, globalSettings, llmConfig.model);

  return (
    <section className="match-view match-lobby" data-theme={globalSettings.theme} aria-label="AI 匹配" data-allow-scroll="true">
      <div className="match-inner">
        <section className="match-hero" aria-labelledby="match-title">
          <header>
            <div><p>仅匹配成人 AI 角色</p><h1 id="match-title">想和谁聊？</h1></div>
            <div className="match-hero-actions">
              <button
                type="button"
                className={`match-hero-pill${lobbyJbInfo.enabled ? ' is-on' : ''}`}
                aria-label="破甲预设"
                onClick={() => setJbModalOpen(true)}
              >
                <ShieldOff size={14} />
                <span>{lobbyJbInfo.enabled ? '破甲开' : '破甲'}</span>
              </button>
              <button
                type="button"
                className="match-hero-icon-btn"
                aria-label={globalSettings.theme === 'dark' ? '切换浅粉日间模式' : '切换深夜护眼模式'}
                onClick={toggleTheme}
              >
                {globalSettings.theme === 'dark' ? <Sun size={18} /> : <Moon size={18} />}
              </button>
            </div>
          </header>
          <nav className="match-modes" aria-label="匹配玩法">
            {MODES.map(({ id, label, icon: Icon }) => (
              <button
                type="button"
                key={id}
                aria-pressed={mode === id}
                onClick={() => { setMode(id); resetRound(); }}
              >
                <Icon size={15} />{label}
              </button>
            ))}
          </nav>
          <div className="match-filters">
            <label>
              角色组
              <select value={group} onChange={event => { setGroup(event.target.value as MatchGroupFilter); resetRound(); }}>
                <option>不限</option><option>男</option><option>女</option><option value="伪娘">仅看伪娘</option>
              </select>
            </label>
            <label>
              聊天风格
              <select value={style} onChange={event => { setStyle(event.target.value as typeof style); resetRound(); }}>
                <option>不限</option>{MATCH_STYLES.map(item => <option key={item}>{item}</option>)}
              </select>
            </label>
            <label>
              年龄
              <select value={age} onChange={event => { setAge(event.target.value as MatchAgeFilter); resetRound(); }}>
                <option>不限</option>{MATCH_AGE_BANDS.map(band => <option value={band.id} key={band.id}>{band.label}</option>)}
              </select>
            </label>
            <div className="match-favorite-filter">
              <span>发现</span>
              <button
                type="button"
                aria-pressed={onlyFavorites}
                disabled={!favoritesReady}
                onClick={() => { setOnlyFavorites(value => !value); resetRound(); }}
              >
                <Heart size={14} fill={onlyFavorites ? 'currentColor' : 'none'} /> 只看收藏 <small>{favoriteIds.length}</small>
              </button>
            </div>
          </div>
          {mode === 'choose' && (
            <label className="match-candidate-search">
              昵称
              <input
                type="search"
                placeholder="输入 AI 昵称"
                value={candidateSearch}
                onChange={event => { setCandidateSearch(event.target.value); resetRound(); }}
              />
            </label>
          )}
          <button className="match-primary" type="button" disabled={!ready || !eligible.length} onClick={match}>
            <Shuffle size={17} />
            {roundFinished ? '再看一轮' : mode === 'blind' ? '随机匹配' : visibleBatch.length ? '换一批 AI' : mode === 'scene' ? '挑一个开场' : '查看候选 AI'}
          </button>
          {eligible.length ? (
            <p className="match-filter-empty" role="status">符合条件 {eligible.length} 位 · 本轮还有 {roundRemaining} 位没看</p>
          ) : (
            <p className="match-filter-empty" role="status">
              {onlyFavorites
                ? '此筛选下没有收藏，试试取消「只看收藏」。'
                : mode === 'choose' && candidateSearch.trim()
                  ? '没有找到符合筛选条件的昵称。'
                  : '这个组合暂无角色，试试换一个筛选条件。'}
            </p>
          )}
          {favoritesNotice && <p className="match-filter-empty" role="status">{favoritesNotice}</p>}
        </section>

        {visibleBatch.length > 0 && (
          <section className="match-candidates">
            <h2>{mode === 'scene' ? '挑一个场景' : '候选 AI'}</h2>
            {visibleBatch.map(profile => (
              <div className="match-candidate-item" key={profile.id}>
                <button className="match-row" type="button" onClick={() => openMatch(profile, mode === 'scene')}>
                  <MatchAvatar profile={profile} />
                  <span className="match-row-content">
                    <strong>{profile.name} <small>{profile.presentation ?? profile.gender} · {profile.age} · {profile.style}</small></strong>
                    <span>{mode === 'scene' ? profile.scene : profile.opener}</span>
                  </span>
                  {rooms[profile.id] ? <Check size={17} aria-label="已添加" /> : <ChevronRight size={17} aria-hidden="true" />}
                </button>
                <button
                  type="button"
                  className="match-icon match-candidate-favorite"
                  aria-label={`收藏 ${profile.name}`}
                  aria-pressed={favoriteSet.has(profile.id)}
                  disabled={!favoritesReady}
                  onClick={() => toggleFavorite(profile.id)}
                >
                  <Heart size={18} fill={favoriteSet.has(profile.id) ? 'currentColor' : 'none'} />
                </button>
              </div>
            ))}
          </section>
        )}

        <section className="match-friends" aria-labelledby="match-friends-title">
          <div className="match-section-head">
            <h2 id="match-friends-title">AI 好友</h2>
            <span>{Object.keys(rooms).length} 位</span>
          </div>
          {Object.keys(rooms).length > 0 && (
            <div className="match-friend-search">
              <Search size={17} aria-hidden="true" />
              <input
                type="search"
                aria-label="搜索好友会话"
                placeholder="搜索名字或最后一句"
                value={search}
                onChange={event => setSearch(event.target.value)}
              />
              {search && <button type="button" aria-label="清空搜索" onClick={() => setSearch('')}><X size={16} /></button>}
            </div>
          )}
          {friends.length ? (
            <div className="match-friend-list">
              {friends.map(({ room, profile, last }) => (
                <div className="match-friend-row-wrap" key={profile.id}>
                  <button className="match-row" type="button" onClick={() => openMatch(profile)}>
                    <MatchAvatar profile={profile} />
                    <span className="match-row-content">
                      <strong>
                        {profile.name}
                        {profile.presentation && <small>{profile.presentation}</small>}
                        {room.pinned && <Pin size={13} aria-label="已置顶" />}
                      </strong>
                      <span>{matchMessageSummary(last)}</span>
                    </span>
                    <time dateTime={new Date(last.timestamp).toISOString()}>{timeLabel(last.timestamp)}</time>
                  </button>
                  {confirmLobbyDeleteId === profile.id ? (
                    <div className="match-friend-delete-confirm">
                      <button type="button" className="match-friend-del-ok" onClick={() => handleDeleteRoom(profile.id)}>删</button>
                      <button type="button" onClick={() => setConfirmLobbyDeleteId(null)}>撤</button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      className="match-icon match-friend-del-btn"
                      aria-label={`删除与 ${profile.name} 的会话`}
                      onClick={() => setConfirmLobbyDeleteId(profile.id)}
                    >
                      <Trash2 size={15} />
                    </button>
                  )}
                </div>
              ))}
            </div>
          ) : (
            <div className="match-empty">
              <MessageCircle size={23} aria-hidden="true" />
              <p>{!ready ? '正在读取会话…' : search ? '没有找到好友会话' : '匹配后，好友和会话会出现在这里'}</p>
            </div>
          )}
          {(toast || notice) && <p className="match-system" role="status">{toast || notice}</p>}
        </section>
      </div>

      <TavernJailbreakModal
        open={jbModalOpen}
        scope="companion"
        currentModelId={llmConfig.model}
        onClose={() => setJbModalOpen(false)}
        onSaved={(saved) => {
          setJbConfig(saved);
          showToast(saved.enabled ? '破甲预设已保存并同步到匹配聊天。' : '破甲预设已保存。');
        }}
      />
    </section>
  );
};
