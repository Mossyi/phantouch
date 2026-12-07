import type {MatchToolsGridProps} from "../components/match/MatchToolsGrid";
import type {MatchSecretEntry} from "../core/match/matchSecrets";
import type {MatchDateAction} from "../core/match/matchDates";
import type {MatchDateOptions} from "../components/match/MatchDatePanel";
import React, { lazy, Suspense, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowLeft,
  Camera,
  Grid2X2,
  Heart,
  History,
  ImagePlus,
  Images,
  Lightbulb,
  Loader2,
  MessageSquarePlus,
  Mic,
  MicOff,
  Moon,
  Phone,
  RefreshCw,
  Send,
  ShieldOff,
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
import { MatchAvatar, extractMatchAvatarDataUrl } from '../components/match/MatchAvatar';
import type { MatchMessageAction } from '../components/match/MatchChatView';
import { MatchModal } from '../components/match/MatchModal';
import type { MatchDrawerTab } from '../components/match/MatchProfileDrawer';
import type { MatchFriendFilter } from '../components/match/MatchLobbyView';
import { matchPreviewText } from '../components/match/MatchMessageMedia';
import { useAppStore } from '../store/useAppStore';
import {
  getCombinedMatchProfiles,
  MATCH_STYLES,
  findMatchProfile,
  type MatchGroupFilter,
  type MatchProfile,
  type MatchStyle,
} from '../core/match/matchProfiles';
import {
  applyMatchDateAction,
  MATCH_AGE_BANDS,
  MATCH_IMAGE_ACCEPT,
  MAX_MATCH_USER_INPUT_LENGTH,
  appendMatchMessage, applyMatchPromiseAction,makeMatchFateMessage,
  applyMatchGift,
  bumpMatchAffinity,
  createMatchRoom,
  deleteMatchMessage,
  describeMatchError,
  editMatchMessage,
  exportMatchRoomToTavern,
  filterMatchDiscovery,
  generateMatchImage,
  generateMatchReplyRich,
  generateMatchReplySuggestions,
  generateMatchSelfieSpec,
  hasMatchModel,
  resolveMatchLlmRuntime,
  applyMatchMemorySummary,
  matchSummaryDueAt,
  matchTextCount,
  getMatchAffinityStage,
  buildMatchPreference,
  isUntouchedMatchRoom,
  MAX_ROOM_MEMORIES,
  isAtMatchLatest,
  changeMatchCustomProfile, loadMatchCustomProfiles, matchLocalDay, pickMatchDaily, pickMatchReengagement, MATCH_REENGAGEMENT_TEXT, trackMatchMilestones,
  loadMatchImage, normalizeRoomSettings, normalizeMatchDirector,
  loadMatchFavorites,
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
import {unlockCustomTtsAudio} from '../core/tavern/tavernCustomTts';
import {useMatchSpeech} from '../components/match/useMatchSpeech';
import { STTManager, buildSttOptions } from '../core/voice/sttManager';
import type {MatchBranchAction} from '../components/match/MatchBranchesPanel';
import {useMatchAmbient} from '../components/match/useMatchAmbient';
import {inferMatchMood,markMatchRoomsRead,type MatchGift,type MatchFate,type MatchPromiseAction} from '../core/match/matchSocial';
import './matchView.css';

const MatchGroupView=lazy(()=>import('../components/match/MatchGroupView').then(m=>({default:m.MatchGroupView})));
const MatchGlobalSettingsPanel=lazy(()=>import('../components/match/MatchGlobalSettings').then(m=>({default:m.MatchGlobalSettings})));
const MatchLettersModal=lazy(()=>import("../components/match/MatchLettersModal").then(m=>({default:m.MatchLettersModal})));
const MatchGiftDrawer=lazy(()=>import('../components/match/MatchGiftDrawer').then(m=>({default:m.MatchGiftDrawer})));
const MatchComposer=lazy(()=>import('../components/match/MatchComposer').then(m=>({default:m.MatchComposer})));
const MatchChatHeader=lazy(()=>import('../components/match/MatchChatHeader').then(m=>({default:m.MatchChatHeader})));
const MatchMomentsPanel = lazy(() => import('../components/match/MatchMomentsPanel').then(m=>({default:m.MatchMomentsPanel})));
const MatchCall = lazy(() => import('../components/match/MatchCall').then(m => ({default:m.MatchCall})));
const MatchPlayPanel = lazy(() => import('../components/match/MatchPlayPanel').then(m => ({default:m.MatchPlayPanel})));
const MatchPreview = lazy(() => import('../components/match/MatchDiscoveryModal').then(m => ({default:m.MatchPreview})));
const MatchCustomEditor = lazy(() => import('../components/match/MatchDiscoveryModal').then(m => ({default:m.MatchCustomEditor})));
const MatchLobbyView = lazy(() => import('../components/match/MatchLobbyView').then(m => ({default: m.MatchLobbyView})));
const MatchChatView = lazy(() => import('../components/match/MatchChatView').then(m => ({default: m.MatchChatView})));
const MatchProfileDrawer = lazy(() => import('../components/match/MatchProfileDrawer').then(m => ({default: m.MatchProfileDrawer})));
const MatchRoomLibrary = lazy(() => import('../components/match/MatchRoomLibrary').then(m => ({default: m.MatchRoomLibrary})));
const MatchImageViewer = lazy(() => import('../components/match/MatchImageViewer').then(m => ({default: m.MatchImageViewer})));
const TavernJailbreakModal = lazy(() => import('../components/tavern/TavernJailbreakEditor').then(m => ({default: m.TavernJailbreakModal})));

type MatchFailure = { kind: 'send' | 'continue' | 'regenerate'; targetId?: string; draft?: string; voice?:true; gift?:MatchGift;fate?:MatchFate;date?:true };
type MatchMode = 'blind' | 'choose' | 'scene' | 'swipe';
type ReplyState = 'pending' | 'failed' | 'stopped';
type MatchLibraryTab = 'history' | 'gallery' | 'quotes';

interface MatchNavigation {
  mode: MatchMode; group: MatchGroupFilter; style: MatchStyle | '不限'; age: MatchAgeFilter;
  onlyFavorites: boolean; activeId: string | null;
}
const navigationKey = 'ycy_match_navigation_v1';
function loadMatchNavigation(): MatchNavigation {
  let raw: Partial<MatchNavigation> = {};
  try { raw = JSON.parse(sessionStorage.getItem(navigationKey) ?? '{}') ?? {}; } catch {}
  return {
    mode: raw.mode === 'choose' || raw.mode === 'scene' || raw.mode==='swipe' ? raw.mode : 'blind',
    group: raw.group === '男' || raw.group === '女' || raw.group === '伪娘' ? raw.group : '不限',
    style: MATCH_STYLES.find(x => x === raw.style) ?? '不限',
    age: MATCH_AGE_BANDS.find(x => x.id === raw.age)?.id ?? '不限',
    onlyFavorites: raw.onlyFavorites === true,
    activeId: typeof raw.activeId === 'string' && /^[a-z0-9_-]{1,80}$/i.test(raw.activeId) ? raw.activeId : null,
  };
}

const omitMatchRoom = <T,>(source: Record<string, T>, id: string) => { const next = { ...source }; delete next[id]; return next; };

const MatchToolsGrid=lazy(()=>import("../components/match/MatchToolsGrid").then(m=>({default:m.MatchToolsGrid})));
const MatchToolsBasket: React.FC<MatchToolsGridProps&{
  anchor: HTMLFormElement | null;
  theme: 'dark' | 'light';
  onClose: () => void;
}> = ({anchor,theme,onClose,...tools}) => {
  const layerRef = useRef<HTMLDivElement>(null);
  return (
    <MatchModal layerRef={layerRef} id="match-tools-basket" className="match-tools-basket" labelledBy="match-tools-title" theme={theme} onClose={onClose} kind="basket">
      <div className="match-tools-panel">
        <header>
          <h2 id="match-tools-title">聊天工具</h2>
          <button type="button" className="match-icon" aria-label="关闭收纳篮" onClick={onClose}><X size={19} /></button>
        </header>
        <Suspense fallback={null}><MatchToolsGrid {...tools} anchor={anchor} layerRef={layerRef} onClose={onClose}/></Suspense>
      </div>
    </MatchModal>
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

  const [navigation] = useState(loadMatchNavigation);
  const [mode, setMode] = useState<MatchMode>(navigation.mode);
  const [group, setGroup] = useState<MatchGroupFilter>(navigation.group);
  const [style, setStyle] = useState<MatchStyle | '不限'>(navigation.style);
  const [age, setAge] = useState<MatchAgeFilter>(navigation.age);
  const [batch, setBatch] = useState<MatchProfile[]>([]);
  const [seenIds, setSeenIds] = useState<string[]>([]);
  const [batchHistory, setBatchHistory] = useState<{ profiles: MatchProfile[]; seen: string[] }[]>([]);
  const [friendFilter, setFriendFilter] = useState<MatchFriendFilter>('all');
  const [onlyFavorites, setOnlyFavorites] = useState(navigation.onlyFavorites);
  const [favoriteIds, setFavoriteIds] = useState<string[]>([]);
  const favoritesRef = useRef<string[]>([]);
  const [favoritesReady, setFavoritesReady] = useState(false);
  const [favoritesNotice, setFavoritesNotice] = useState('');
  const [activeId, setActiveId] = useState<string | null>(navigation.activeId);
  const activeIdRef = useRef<string | null>(null);
  activeIdRef.current = activeId;
  const wallpaperOp=useRef(0);
  const [wallpaper,setWallpaper]=useState<{key:string;data:string}|null>(null);
  const [staged,setStaged]=useState<{id:string;hidden:string[];saved:boolean}|null>(null);
  const [call,setCall] = useState<{id:string;direction:"outgoing"|"incoming";epoch:number|undefined}|null>(null);
  const [showStarters, setShowStarters] = useState(false);
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const draftsRef = useRef<Record<string, string>>({});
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
  const [customNotice,setCustomNotice]=useState("");
  const [customProfiles,setCustomProfiles] = useState<MatchProfile[]>([]);
  const [customEditor,setCustomEditor] = useState<MatchProfile|null|undefined>(undefined);
  const [preview,setPreview] = useState<{id:string;starter:boolean}|null>(null);
  const [onlyNew,setOnlyNew] = useState(false);
  const [rotation,setRotation] = useState(0);
  const [reengageId,setReengageId] = useState<string|null>(null);
  const [snooze,setSnooze] = useState(() => {try{return localStorage.getItem('ycy_match_snooze_day');}catch{return null;}});
  const deletingRoomIds=useRef(new Set<string>());
  const [groupsOpen,setGroupsOpen]=useState(false);
  const [globalPanel,setGlobalPanel]=useState(false);
  const [letterRoom,setLetterRoom]=useState<string|null>(null);
  const [giftRoom,setGiftRoom]=useState<string|null>(null);
  const [deckSeed,setDeckSeed]=useState(0);
  const [momentsOpen,setMomentsOpen]=useState(false);
  const [directorOpen,setDirectorOpen]=useState(false);
  const [directors,setDirectors]=useState<Record<string,string>>({});
  const branchLock=useRef<string|null>(null);
  const [branchBusy,setBranchBusy]=useState(false);
  const [candidateSearch, setCandidateSearch] = useState('');
  const [replyStates, setReplyStates] = useState<Partial<Record<string, ReplyState>>>({});
  const [replyErrors, setReplyErrors] = useState<Partial<Record<string, string>>>({});
  const [failedActionByRoom, setFailedActionByRoom] = useState<Partial<Record<string, MatchFailure>>>({});
  const [dismissedReplyByRoom, setDismissedReplyByRoom] = useState<Partial<Record<string, string>>>({});
  const [streamingReplies, setStreamingReplies] = useState<Partial<Record<string, string>>>({});
  const [notice, setNotice] = useState('');
  const [toast, setToast] = useState('');
  const toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  // 新增强化交互状态
  const [selectedMessageId, setSelectedMessageId] = useState<string | null>(null);
  const [drawerTab, setDrawerTab] = useState<MatchDrawerTab | null>(null);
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
  const [visibleMessageLimit, setVisibleMessageLimit] = useState(60);
  const prependAnchor = useRef<{ id: string; top: number } | null>(null);
  const [hasNewReply, setHasNewReply] = useState(false);
  const [quoteByRoom, setQuoteByRoom] = useState<Partial<Record<string, MatchMessage>>>({});

  const showToast = useCallback((message: string) => {
    setToast(message);
    if (toastTimer.current) clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => {
      if (mounted.current) setToast('');
    }, 2600);
  }, []);

  const [cleanRoom,setCleanRoom]=useState<string|null>(null),[thinkingMessage,setThinkingMessage]=useState<string|null>(null);
  const thoughtTask=useRef<AbortController|null>(null);
  const cancelThought=useCallback(()=>{thoughtTask.current?.abort();thoughtTask.current=null;if(mounted.current)setThinkingMessage(null);},[]);
  const {speakingMessageId,stopSpeech,speakMessage,queuePlaying,startQueue,nextSpeech}=useMatchSpeech(safetyConfig,mounted,showToast);

  useEffect(() => {
    mounted.current = true;
    let cancelled = false;
    void loadMatchCustomProfiles().then(list=>{if(!cancelled)setCustomProfiles(list);}).catch(()=>{if(!cancelled)setCustomNotice('自定义角色库暂时无法读取；内置会话仍可使用。');});
    void loadMatchRooms().then(saved => {
      if (cancelled) return;
      roomsRef.current = saved;
      setRooms(saved);
      setActiveId(id => id && saved[id] ? id : null);
      const savedDrafts: Record<string, string> = {};
      for (const [id, room] of Object.entries(saved)) {
        if (room.draft) savedDrafts[id] = room.draft;
      }
      if (Object.keys(savedDrafts).length > 0) {
        draftsRef.current = { ...savedDrafts, ...draftsRef.current };
        setDrafts(draftsRef.current);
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
      const next = { ...roomsRef.current };
      let changed = false;
      for (const [id, text] of Object.entries(draftsRef.current)) {
        if (!next[id] || (next[id].draft ?? '') === text) continue;
        next[id] = { ...next[id], draft: text || undefined };
        changed = true;
      }
      if (changed) void saveMatchRooms(next).catch(() => undefined);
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
      cancelThought();
      stopSpeech();
      STTManager.getInstance().stopListening();
    };
  }, []);

  useEffect(() => {
    if (!ready) return;
    try { sessionStorage.setItem(navigationKey, JSON.stringify({ mode, group, style, age, onlyFavorites, activeId })); } catch {}
  }, [ready, mode, group, style, age, onlyFavorites, activeId]);

  const commitRooms = useCallback((next: MatchRooms, deferImageCleanup = false) => {
    const previous = roomsRef.current;
    roomsRef.current = next;
    setRooms(next);
    return saveMatchRooms(next).then(saved => {
      if (mounted.current) setNotice(saved ? '' : '会话暂时无法保存，当前内容仍可查看。');
      const visibleId=activeIdRef.current;
      if(saved&&visibleId&&previous[visibleId]&&next[visibleId]?.milestones?.some(item=>item.kind.startsWith('stage')&&!previous[visibleId].milestones?.some(old=>old.kind===item.kind)))showToast('关系升温了 · 互动档案可领取心动来信');
      if (saved && !deferImageCleanup) {
        for (const id of Object.keys(previous)) {
          const prior = previous[id];
          const wallpaperId=prior.settings?.wallpaperImageId;
          if(!next[id]&&!roomsRef.current[id]){
            void import('../core/match/matchRoomAssociations').then(m=>m.cleanupMatchDeletedRoom(id,prior)).then(ok=>{if(!ok&&mounted.current)setNotice('部分关联记录未能清理。');}).catch(()=>{if(mounted.current)setNotice('部分关联记录未能清理。');});
            continue;
          }
          if(wallpaperId && next[id]?.settings?.wallpaperImageId!==wallpaperId && roomsRef.current[id]?.settings?.wallpaperImageId!==wallpaperId) void removeMatchImage(wallpaperId).catch(()=>undefined);
          if (prior === next[id]) continue;
          const kept = new Set(next[id]?.messages.map(message => message.id));
          const removed=prior.messages.filter(message=>message.imageKind&&!kept.has(message.id)).map(message=>message.id);
          if(removed.length)void import('../core/match/matchBranches').then(async b=>{
            const live=new Set(roomsRef.current[id]?.messages.map(m=>m.id));
            const safe=await b.unreferencedMatchBranchImages(id,removed.filter(key=>!live.has(key)));
            for(const key of safe)if(!roomsRef.current[id]?.messages.some(m=>m.id===key))await removeMatchImage(key);
          }).catch(()=>{if(mounted.current)setNotice('部分图片或分支未能清理，原素材已保留。');});
        }
      }
      return saved;
    }, () => {
      if (mounted.current) setNotice('会话暂时无法保存，当前内容仍可查看。');
      return false;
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
    for (const key of ['userCallName', 'userProfile', 'customSceneNote'] as const) {
      if (key in patch) merged[key] = patch[key]?.trim().slice(0, key === 'userCallName' ? 40 : 600) || undefined;
    }
    if (patch.wallpaperPreset) wallpaperOp.current++;
    return commitRooms({ ...roomsRef.current, [id]: { ...live, settings: normalizeRoomSettings(merged) } });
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

  const resetRound = () => { setSeenIds([]); setBatch([]); setBatchHistory([]); };
  const resetFilters = () => {
    setGroup('不限'); setStyle('不限'); setAge('不限'); setOnlyNew(false); setOnlyFavorites(false); setCandidateSearch(''); resetRound();
  };
  const previousBatch = () => {
    const prior = batchHistory.at(-1);
    if (prior) { setBatch(prior.profiles); setSeenIds(prior.seen); setBatchHistory(batchHistory.slice(0, -1)); }
  };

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
    draftsRef.current = { ...draftsRef.current, [id]: bounded };
    setDrafts(draftsRef.current);
  };

  const activeRoom = activeId ? rooms[activeId] : null;
  const ambient=useMatchAmbient(activeId,activeRoom?.settings?.ambientSound,activeRoom?.settings?.ambientVolume??.25,!!speakingMessageId||!!call);
  const activeWallpaperKey = activeId ? rooms[activeId]?.settings?.wallpaperImageId : undefined;
  useEffect(()=>{let alive=true;if(activeWallpaperKey)void loadMatchImage(activeWallpaperKey).then(data=>{if(alive&&data)setWallpaper({key:activeWallpaperKey,data});}).catch(()=>{});return()=>{alive=false;};},[activeWallpaperKey]);
  useEffect(()=>{setStaged(null);setCall(value=>value?.id===activeId?value:null);},[activeId]);
  useEffect(()=>{
    if(!staged?.saved || !staged.hidden.length)return;
    const handle=window.setTimeout(()=>setStaged(prev=>prev!==staged?prev:staged.hidden.length>1?{...staged,hidden:staged.hidden.slice(1)}:null),450+Math.floor(Math.random()*401));
    return()=>window.clearTimeout(handle);
  },[staged]);
  const activeProfile = activeId ? findMatchProfile(activeId, customProfiles) : null;
  const draft = activeId ? drafts[activeId] ?? '' : '';
  const attached = activeId ? imageDrafts[activeId] : undefined;
  const imagePrompt = activeId ? imagePrompts[activeId] ?? '' : '';
  const mediaWork = activeId ? imageWork[activeId] : undefined;
  const mediaNotice = activeId ? imageNotices[activeId] : undefined;
  const replyState = activeId ? replyStates[activeId] : undefined;
  const replyError = activeId ? replyErrors[activeId] : undefined;
  const failure = activeId ? failedActionByRoom[activeId] : undefined;
  const quote = activeId ? quoteByRoom[activeId] : undefined;
  const streamingReply = activeId ? streamingReplies[activeId] : undefined;
  const replyPending = replyState === 'pending';
  const activeSuggestions = activeId ? suggestionsByRoom[activeId] : undefined;

  const globalModelId = globalSettings.connectionProfileId;
  const roomModelId = activeRoom?.settings?.connectionProfileId || globalModelId;
  const [resolvedModels, setResolvedModels] = useState<{ lobby: { model: string; configured: boolean; label: string }; chat: { model: string; configured: boolean; label: string }; owner: string; global: string }>();
  useEffect(() => {
    let current = true;
    const resolve = async (id: string) => {
      const runtime = await resolveMatchLlmRuntime(llmConfig, id, connectionProfiles);
      return { model: runtime.llmConfig.model, configured: runtime.isConfigured, label: runtime.modelLabel };
    };
    const lobby = resolve(globalModelId);
    void Promise.all([lobby, roomModelId === globalModelId ? lobby : resolve(roomModelId)]).then(([lobby, chat]) => {
      if (current) setResolvedModels({ lobby, chat, owner: roomModelId, global: globalModelId });
    }).catch(() => { if (current) setResolvedModels(undefined); });
    return () => { current = false; };
  }, [roomModelId, globalModelId, connectionProfiles, llmConfig]);
  const effectiveModelId = resolvedModels?.owner === roomModelId ? resolvedModels.chat.model : roomModelId ? '' : llmConfig.model;
  const effectiveRoomModelConfigured = resolvedModels?.owner === roomModelId ? resolvedModels.chat.configured : !roomModelId && hasMatchModel(llmConfig);
  const lobbyModelId = resolvedModels?.global === globalModelId ? resolvedModels.lobby.model : globalModelId ? '' : llmConfig.model;
  const activeJailbreakInfo = useMemo(
    () => resolveEffectiveMatchJailbreak(jbConfig, activeRoom?.settings, globalSettings, effectiveModelId),
    [jbConfig, activeRoom?.settings, globalSettings, effectiveModelId],
  );

  useEffect(() => {
    if (!drawerTab || !activeId) return;
    let valid = true;
    void import('../core/tavern/tavernData').then(async ({ TavernStore }) => {
      const store = TavernStore.getInstance();
      await store.hydrateLargeData();
      if (valid && activeIdRef.current === activeId) {
        setExportedTavernIds(prev => ({ ...prev, [activeId]: store.getCards().some(card => card.id === 'match_card_' + activeId) }));
      }
    }).catch(() => undefined);
    return () => { valid = false; };
  }, [drawerTab, activeId]);

  // 自动撑高多行输入框（1~4 行）
  useLayoutEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(116, Math.max(41, el.scrollHeight))}px`;
  }, [draft, activeId]);

  const leaveActiveRoom = useCallback(() => {
    if (activeId) {
      persistDraftForRoom(activeId, draftsRef.current[activeId] ?? '');
    }
    stopSpeech();cancelThought();setCleanRoom(null);
    STTManager.getInstance().stopListening();
    setVoiceListening(false);
    setVoiceProcessing(false);
    setSelectedMessageId(null);
    setDrawerTab(null);
    setCall(null);
    ambient.stop();
    setDirectorOpen(false);
    setGiftRoom(null);
    setLetterRoom(null);
    activeIdRef.current=null;
    setActiveId(null);
  }, [activeId, persistDraftForRoom, stopSpeech, cancelThought, ambient.stop]);

  useBackLayer(Boolean(activeRoom), leaveActiveRoom, 'subnav');

  const lastVisibleMessageId = activeRoom?.messages.at(-1)?.id;
  useLayoutEffect(() => {
    const log = transcript.current;
    if (log && followsLatest.current) log.scrollTop = log.scrollHeight;
  }, [activeId, lastVisibleMessageId, replyPending, streamingReply, staged]);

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
    if (atEnd) setHasNewReply(false);
  };

  const goToLatest = () => {
    const log = transcript.current;
    if (!log) return;
    followsLatest.current = true;
    setAtLatest(true);
    setHasNewReply(false);
    setLocatedId(null);
    log.scrollTop = log.scrollHeight;
  };

  useLayoutEffect(() => {
    const anchor = prependAnchor.current;
    prependAnchor.current = null;
    if (!anchor) return;
    const log = transcript.current;
    const item = document.getElementById('match-message-' + anchor.id);
    if (log && item && log.contains(item)) log.scrollTop += item.getBoundingClientRect().top - anchor.top;
  }, [visibleMessageLimit]);

  useLayoutEffect(() => {
    if (!locatedId || libraryTab) return;
    const log=transcript.current;
    if(!log)return;
    const jump=()=>{
      const item=document.getElementById('match-message-'+locatedId);
      if(!item||!log.contains(item))return false;
      const bounds=item.getBoundingClientRect();
      log.scrollTop+=bounds.top-log.getBoundingClientRect().top-Math.max(0,(log.clientHeight-bounds.height)/2);
      syncLatestPosition(log);
      return true;
    };
    if(!jump()){
      const observer=new MutationObserver(()=>{if(jump())observer.disconnect();});
      observer.observe(log,{childList:true,subtree:true});
      return ()=>observer.disconnect();
    }
  }, [locatedId, visibleMessageLimit, activeId, libraryTab]);

  const locateMessage = (id: string, owner=activeRoom) => {
    const rows = owner?.messages ?? [];
    const index = rows.findIndex(m => m.id === id);
    if (index < 0) return;
    followsLatest.current = false;
    setVisibleMessageLimit(limit => Math.max(limit, rows.length - index));
    setLocatedId(id);
    setLibraryTab(null);
  };

  const eligible = useMemo(() => filterMatchDiscovery(getCombinedMatchProfiles(customProfiles), {
    group, style, age, nickname: mode !== 'blind' ? candidateSearch : '', onlyFavorites, favoriteIds,
  }).filter(profile=>!onlyNew || !rooms[profile.id]?.messages.some(m=>m.role==='user')), [customProfiles, group, style, age, mode, candidateSearch, onlyFavorites, favoriteIds, onlyNew, rooms]);
  const swipeProfiles=useMemo(()=>mode==="swipe"?pickMatchRound(eligible,[],Object.keys(roomsRef.current),eligible.length,globalSettings.preferFavorites?buildMatchPreference(favoritesRef.current,roomsRef.current,customProfiles):undefined):[],[mode,eligible,globalSettings.preferFavorites,customProfiles,deckSeed]);
  const eligibleIds = useMemo(() => new Set(eligible.map(profile => profile.id)), [eligible]);
  const favoriteSet = useMemo(() => new Set(favoriteIds), [favoriteIds]);
  const visibleBatch = useMemo(() => !activeId && mode !== 'blind' && candidateSearch.trim()
    ? eligible.slice(0, 24) : batch.filter(profile => eligibleIds.has(profile.id)).map(profile => findMatchProfile(profile.id,customProfiles) ?? profile), [activeId, batch, mode, candidateSearch, eligible, eligibleIds, customProfiles]);
  const roundRemaining = remainingMatchCandidates(eligible, seenIds).length;
  const roundFinished = eligible.length > 0 && roundRemaining === 0;
  const openMatch = (profile: MatchProfile, starter = false) => {
    if(deletingRoomIds.current.has(profile.id)){showToast("正在清理这个会话，请稍后再试。");return;}
    if (!ready || (profile.isCustom && !customProfiles.some(p=>p.id===profile.id))) return;
    if(activeIdRef.current!==profile.id){stopSpeech();cancelThought();setCleanRoom(null);}
    const current = roomsRef.current;
    if (!current[profile.id]) {commitRooms({ ...current, [profile.id]: createMatchRoom(profile) });showToast("✨ 匹配成功");}
    else if (current[profile.id].unread) commitRooms({ ...current, [profile.id]: { ...current[profile.id], unread: false } });
    followsLatest.current = true;
    setAtLatest(true);
    setHasNewReply(false);
    setVisibleMessageLimit(60);
    setLibraryTab(null);
    setLocatedId(null);
    setSelectedMessageId(null);
    setDrawerTab(null);
    activeIdRef.current=profile.id;
    setActiveId(profile.id);
    setDirectorOpen(false);
    setPreview(null);
    setGeneratorId(null);
    setBasketRoomId(null);
    setShowStarters(starter);
    setConnectionProfiles(loadTavernConnectionProfiles());
  };

  const previewMatch = (profile:MatchProfile, starter = false) => {
    if (roomsRef.current[profile.id]) openMatch(profile,starter);
    else setPreview({id:profile.id,starter});
  };
  const match = () => {
    const seen = roundFinished ? [] : seenIds;
    const weight = globalSettings.preferFavorites ? buildMatchPreference(favoritesRef.current, roomsRef.current, customProfiles) : undefined;
    const next = pickMatchRound(eligible, seen, Object.keys(roomsRef.current), mode === 'blind' ? 1 : 3, weight);
    if (mode !== 'blind' && batch.length) setBatchHistory(history => [...history, { profiles: batch, seen: seenIds }].slice(-10));
    setSeenIds([...seen, ...next.map(profile => profile.id)]);
    if (mode === 'blind' && next[0]) previewMatch(next[0]);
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
      const current = activeIdRef.current === id;
      if (current && !followsLatest.current) setHasNewReply(true);
      const next = trackMatchMilestones(live,appendMatchMessage(live, message));
      commitRooms({ ...roomsRef.current, [id]: current ? next : { ...next, unread: true } });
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
      const current = activeIdRef.current === id;
      if (current && !followsLatest.current) setHasNewReply(true);
      const next = appendMatchMessage(live, message);
      commitRooms({ ...roomsRef.current, [id]: current ? next : { ...next, unread: true } });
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
    const textCount = matchTextCount(room);
    if (textCount < matchSummaryDueAt(room) || summaryControllers.current.has(profile.id)) return;
    const controller = new AbortController();
    summaryControllers.current.set(profile.id, controller);
    const epoch = roomResetEpoch.current[profile.id] || 0;
    const finish = (facts: readonly string[] | null) => {
      if (!mounted.current || controller.signal.aborted || (roomResetEpoch.current[profile.id] || 0) !== epoch) return;
      const live = roomsRef.current[profile.id];
      if (!live) return;
      const outcome = applyMatchMemorySummary(live, facts === null ? matchTextCount(live) : textCount, facts);
      commitRooms({ ...roomsRef.current, [profile.id]: outcome.room });
      if (outcome.added && activeIdRef.current === profile.id) showToast('已自动记住 ' + outcome.added + ' 条新信息');
    };
    void summarizeMatchRoomMemory(profile, room, llmConfig, controller.signal, {
      globalSettings: globalSettingsRef.current,
      connectionProfiles,
    }).then(finish, () => finish(null)).finally(() => {
      if (summaryControllers.current.get(profile.id) === controller) summaryControllers.current.delete(profile.id);
    });
  }, [commitRooms, connectionProfiles, llmConfig, showToast]);

  const shouldSplitBubblesForRoom = (room: MatchRoom): boolean => {
    if (room.settings?.splitMultiBubbles === 'on') return true;
    if (room.settings?.splitMultiBubbles === 'off') return false;
    return globalSettingsRef.current.splitMultiBubbles;
  };

  const send = async (profile: MatchProfile, input?: string, modeTrigger: 'normal' | 'continue' = 'normal', gameBonus = false, special?:{voice?:true;gift?:MatchGift;fate?:MatchFate;date?:true}) => {
    const id = profile.id;
    if (call?.id===id || branchLock.current===id || !roomsRef.current[id] || requests.current.has(id) || mediaRequests.current.has(id)) return;
    const expectedLastId = roomsRef.current[id].messages.at(-1)?.id;
    const text = input?.trim().slice(0, MAX_MATCH_USER_INPUT_LENGTH) ?? '';
    const image = !special?.gift&&!special?.fate&&!special?.date&&input !== undefined ? imageDrafts[id] : undefined;
    if (modeTrigger === 'normal' && !special?.gift&&!special?.fate) {
      if (input !== undefined && !text && !image) return;
      if (input === undefined && roomsRef.current[id].messages.at(-1)?.role !== 'user') return;
    }
    stopSpeech();
    STTManager.getInstance().stopListening();
    setVoiceListening(false);
    setVoiceProcessing(false);
    unlockCustomTtsAudio();
    const controller = new AbortController();
    setStaged(null);
    const directorNote=normalizeMatchDirector(directors[id]);
    const selectedQuote = quoteByRoom[id];
    const quotedText = !special?.date && selectedQuote && (selectedQuote.imageKind !== 'generated' || selectedQuote.aiImageContext)
      && roomsRef.current[id].messages.some(m => m.id === selectedQuote.id)
      ? matchPreviewText(selectedQuote.content).slice(0, 200) : undefined;
    const message = special?.fate?makeMatchFateMessage(special.fate):input !== undefined && !special?.gift ? makeMatchMessage('user', text, image ? 'upload' : undefined, { quotedText }) : undefined;
    let committed = false;
    let stored = false;
    requests.current.set(id, controller);
    setReplyStates(states => ({ ...states, [id]: 'pending' }));
    setReplyErrors(errs => ({ ...errs, [id]: undefined }));
    setFailedActionByRoom(prev => ({ ...prev, [id]: undefined }));
    setDismissedReplyByRoom(prev => ({ ...prev, [id]: undefined }));
    setStreamingReplies(prev => ({ ...prev, [id]: undefined }));
    setSuggestionsByRoom(prev => ({ ...prev, [id]: undefined }));
    setSelectedMessageId(null);
    showMediaNotice(id);
    try {
      if (image && message) {
        stored = await saveMatchImage(message.id, image);
        if (controller.signal.aborted) return;
        if (!stored) {
          throw new Error('图片没存下来，草稿已保留。请释放本地空间后重试。');
          return;
        }
      }
      const liveRoom = roomsRef.current[id];
      if (!liveRoom || controller.signal.aborted) return;
      const nextRoom: MatchRoom = special?.gift ? applyMatchGift(liveRoom,special.gift) : message
        ? trackMatchMilestones(liveRoom,{
            ...appendMatchMessage(liveRoom, message), draft:special?.date?liveRoom.draft:undefined,
            affinity:special?.date?liveRoom.affinity:Math.min(100,bumpMatchAffinity(liveRoom.affinity,text,profile.style)+(gameBonus?1:0)),
          },message.timestamp)
        : liveRoom;
      if(special?.gift||special?.fate||special?.date){
        if(!await commitRooms({...roomsRef.current,[id]:nextRoom})){
          if(roomsRef.current[id]===nextRoom)await commitRooms({...roomsRef.current,[id]:liveRoom},true);
          throw new Error("互动消息未能保存，未发送。");
        }
        committed=true;
        if(controller.signal.aborted)return;
      }
      if (message&&!special?.fate&&!special?.date) {
        commitRooms({ ...roomsRef.current, [id]: nextRoom });
        committed = true;
        if ((draftsRef.current[id] ?? '').trim() === text) updateDraft(id, '');
        updateAttached(id);
        setQuoteByRoom(prev => omitMatchRoom(prev, id));
        setShowStarters(false);
      }

      const result = await generateMatchReplyRich(profile, nextRoom, llmConfig, controller.signal, {
        globalSettings: globalSettingsRef.current,
        trigger: modeTrigger,
        directorNote,
        jailbreakConfig: loadTavernJailbreakConfig(),
        emergencyLocked: !!special || !!nextRoom.messages.at(-1)?.gift || !!nextRoom.messages.at(-1)?.fateMeta || safetyConfig.emergencyLock,
        getEmergencyLocked: () => !!special || !!nextRoom.messages.at(-1)?.gift || !!nextRoom.messages.at(-1)?.fateMeta || useAppStore.getState().safetyConfig.emergencyLock,
        connectionProfiles,
        onStream: (partial) => {
          if (!mounted.current || controller.signal.aborted || requests.current.get(id) !== controller) return;
          if (!shouldSplitBubblesForRoom(liveRoom)) setStreamingReplies(prev => ({ ...prev, [id]: partial }));
        },
      });
      if (!mounted.current || controller.signal.aborted || requests.current.get(id) !== controller) return;
      if(directorNote){setDirectors(prev=>prev[id]===directors[id]?omitMatchRoom(prev,id):prev);setDirectorOpen(false);}
      const live = roomsRef.current[id];
      if (!live) return;

      const voiceReply=special?.voice===true||(modeTrigger==="normal"&&nextRoom.settings?.defaultVoiceReply===true);
      const bubbleTexts = !voiceReply && shouldSplitBubblesForRoom(live)
        ? splitMatchReplyBubbles(result.reply)
        : [result.reply];
      const replyGroupId = bubbleTexts.length > 1 ? (globalThis.crypto?.randomUUID?.() || 'match_group_' + Date.now()) : undefined;
      let updatedRoom = live;
      let lastCreated: MatchMessage | null = null;
      bubbleTexts.forEach((chunk, idx) => {
        const isLastChunk = idx === bubbleTexts.length - 1;
        const msg = makeMatchMessage(
          'assistant',
          chunk,
          undefined,
          { replyGroupId, voiceMode:voiceReply?true:undefined, toolCalls: isLastChunk ? result.toolCalls : undefined },
        );
        lastCreated = msg;
        updatedRoom = appendMatchMessage(updatedRoom, msg);
      });
      if (activeIdRef.current !== id) updatedRoom = { ...updatedRoom, unread: true };
      else if (!followsLatest.current) setHasNewReply(true);
      updatedRoom=trackMatchMilestones(live,updatedRoom);
      const hidden=replyGroupId&&activeIdRef.current===id?updatedRoom.messages.filter(m=>m.replyGroupId===replyGroupId).slice(1).map(m=>m.id):[];
      const rhythm=hidden.length?{id,hidden,saved:false}:null;
      if(rhythm)setStaged(rhythm);
      const persisted=commitRooms({ ...roomsRef.current, [id]: updatedRoom });
      if(rhythm)void persisted.then(saved=>setStaged(current=>current===rhythm?(saved?{...current,saved:true}:null):current));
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
        setReplyErrors(errs => ({ ...errs, [id]: describeMatchError(error, [llmConfig.apiKey, ...connectionProfiles.map(cp => cp.apiKey)]) }));
        const failure: MatchFailure = modeTrigger === 'continue' ? { kind: 'continue', targetId: expectedLastId,voice:special?.voice }
          : { kind: 'send', targetId: committed ? roomsRef.current[id]?.messages.at(-1)?.id : input === undefined ? roomsRef.current[id]?.messages.at(-1)?.id : undefined, draft: committed ? undefined : input,gift:!committed?special?.gift:undefined,fate:!committed?special?.fate:undefined,date:special?.date };
        setFailedActionByRoom(prev => ({ ...prev, [id]: failure }));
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
      && Boolean(liveRoom.messages[targetIdx].replyGroupId)
      && liveRoom.messages[sliceEnd - 1]?.replyGroupId === liveRoom.messages[targetIdx].replyGroupId
    ) {
      sliceEnd -= 1;
    }
    const historyBefore = liveRoom.messages.slice(0, sliceEnd);
    const controller = new AbortController();
    requests.current.set(id, controller);
    setReplyStates(states => ({ ...states, [id]: 'pending' }));
    setReplyErrors(errs => ({ ...errs, [id]: undefined }));
    setFailedActionByRoom(prev => ({ ...prev, [id]: undefined }));
    setDismissedReplyByRoom(prev => ({ ...prev, [id]: undefined }));
    setStreamingReplies(prev => ({ ...prev, [id]: undefined }));

    try {
      const result = await generateMatchReplyRich(profile, liveRoom, llmConfig, controller.signal, {
        globalSettings: globalSettingsRef.current,
        trigger: 'regenerate',
        jailbreakConfig: loadTavernJailbreakConfig(),
        emergencyLocked: safetyConfig.emergencyLock,
        getEmergencyLocked: () => useAppStore.getState().safetyConfig.emergencyLock,
        connectionProfiles,
        overrideMessages: historyBefore.length > 0 ? historyBefore : liveRoom.messages.slice(0, 1),
        onStream: (partial) => {
          if (!mounted.current || controller.signal.aborted || requests.current.get(id) !== controller) return;
          setStreamingReplies(prev => ({ ...prev, [id]: partial }));
        },
      });
      if (!mounted.current || controller.signal.aborted || requests.current.get(id) !== controller) return;
      const live = roomsRef.current[id];
      if (!live || !live.messages.some(message => message === liveRoom.messages[targetIdx])) return;
      const siblingMessages = liveRoom.messages.slice(sliceEnd, targetIdx);
      if (siblingMessages.some(message => !live.messages.includes(message))) return;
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
                  ? { ...m, content: combinedOriginal, swipes: [combinedOriginal], swipeIndex: 0 }
                  : m
              )),
          }
        : live;
      const nextRoom = recordMatchMessageSwipe(cleanedLive, targetMessage.id, result.reply, result.toolCalls);
      commitRooms({ ...roomsRef.current, [id]: activeIdRef.current === id ? nextRoom : { ...nextRoom, unread: true } });
      if (activeIdRef.current === id) showToast('已换一条新回复，可用左右箭头对比版本。');
    } catch (error) {
      if (mounted.current && !controller.signal.aborted && requests.current.get(id) === controller) {
        setReplyStates(states => ({ ...states, [id]: 'failed' }));
        setReplyErrors(errs => ({ ...errs, [id]: describeMatchError(error, [llmConfig.apiKey, ...connectionProfiles.map(cp => cp.apiKey)]) }));
        setFailedActionByRoom(prev => ({ ...prev, [id]: { kind: 'regenerate', targetId: targetMessage.id } }));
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
    const epoch = roomResetEpoch.current[id] || 0;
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
      if (!mounted.current || controller.signal.aborted || !roomsRef.current[id] || (roomResetEpoch.current[id] || 0) !== epoch) return;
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
    if (!liveRoom || summarizingRoom || summaryControllers.current.has(id)) return;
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
      const live = roomsRef.current[id];
      if (!live) return;
      const outcome = applyMatchMemorySummary(live, matchTextCount(liveRoom), facts);
      commitRooms({ ...roomsRef.current, [id]: outcome.room });
      showToast(outcome.added > 0 ? '已提炼 ' + outcome.added + ' 条新记忆。' : '没有可新增的记忆。');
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
      if (!roomsRef.current[profile.id]) return;
      await exportMatchRoomToTavern(profile, live, avatarDataUrl);
      if (!mounted.current || !roomsRef.current[profile.id]) return;
      setExportedTavernIds(prev => ({ ...prev, [profile.id]: true }));
      showToast(`已将 ${profile.name} 转存为酒馆角色卡！`);
    } catch {
      if (mounted.current) showToast('转存酒馆角色卡失败，请稍后重试。');
    } finally {
      if (mounted.current) setExportingTavernRoom(null);
    }
  };

  const invalidateMatchSummary = (id: string) => {
    roomResetEpoch.current[id] = (roomResetEpoch.current[id] || 0) + 1;
    summaryControllers.current.get(id)?.abort();
    summaryControllers.current.delete(id);
  };

  const handleDeleteRoom = (id: string, deferImageCleanup = false) => {
    if(branchLock.current===id||deletingRoomIds.current.has(id))return Promise.resolve(false);
    const prior=roomsRef.current[id];
    if(!deferImageCleanup)deletingRoomIds.current.add(id);
    setDirectors(prev=>omitMatchRoom(prev,id));
    roomResetEpoch.current[id] = (roomResetEpoch.current[id] || 0) + 1;
    summaryControllers.current.get(id)?.abort();
    summaryControllers.current.delete(id);
    stopReply(id);
    cancelImage(id);
    if (suggestLoadingRoom === id) { suggestAbortRef.current?.abort(); setSuggestLoadingRoom(null); }
    if (activeIdRef.current === id) {
      setCall(null);
      STTManager.getInstance().stopListening();
      setVoiceListening(false);
      setVoiceProcessing(false);
      stopSpeech();
      setDrawerTab(null);
      setActiveId(null);
    }
    const next = { ...roomsRef.current };
    delete next[id];
    const saved = commitRooms(next,true);
    const nextDrafts = { ...draftsRef.current }; delete nextDrafts[id];
    draftsRef.current = nextDrafts; setDrafts(nextDrafts);
    setImagePrompts(prev => omitMatchRoom(prev, id));
    setImageNotices(prev => omitMatchRoom(prev, id));
    setImageWork(prev => omitMatchRoom(prev, id));
    setFailedActionByRoom(prev => omitMatchRoom(prev, id));
    setDismissedReplyByRoom(prev => omitMatchRoom(prev, id));
    setExportedTavernIds(prev => omitMatchRoom(prev, id));
    setQuoteByRoom(prev => omitMatchRoom(prev, id));
    setGeneratorId(prev => prev === id ? null : prev);
    setBasketRoomId(prev => prev === id ? null : prev);
    if (activeIdRef.current === id || activeId === id) { setLocatedId(null); setLibraryTab(null); setPreviewImage(null); }
    setImageDrafts(prev => omitMatchRoom(prev, id));
    setReplyStates(prev => omitMatchRoom(prev, id));
    setReplyErrors(prev => omitMatchRoom(prev, id));
    setStreamingReplies(prev => omitMatchRoom(prev, id));
    setSuggestionsByRoom(prev => omitMatchRoom(prev, id));
    setConfirmLobbyDeleteId(null);
    if(deferImageCleanup)return saved;
    return saved.then(async ok=>{
      if(!ok){
        if(prior&&!roomsRef.current[id])await commitRooms({...roomsRef.current,[id]:prior},true);
        showToast('删除未能落盘，原会话已保留。');return false;
      }
      const done=await import('../core/match/matchRoomAssociations').then(m=>m.cleanupMatchDeletedRoom(id,prior)).catch(()=>false);
      showToast(done?'已删除该会话及关联记录。':'会话已删除，部分关联记录仍未清理。');return true;
    }).finally(()=>deletingRoomIds.current.delete(id));
  };

  const toggleRoomPin = (id: string) => {
    const live = roomsRef.current[id];
    if (live) commitRooms({ ...roomsRef.current, [id]: { ...live, pinned: !live.pinned } });
  };
  const cleanUntouchedRooms = async () => {
    const original=roomsRef.current;
    const candidates = Object.keys(original).filter(id => {
      const profile = findMatchProfile(id, customProfiles);
      return profile && !draftsRef.current[id]?.trim() && !imageDrafts[id] && !requests.current.has(id) && !mediaRequests.current.has(id)
        && isUntouchedMatchRoom(original[id], profile, favoriteSet.has(id));
    });
    const b=await import('../core/match/matchBranches');
    const ids=(await Promise.all(candidates.map(async id=>(await b.loadMatchBranches(id).catch(()=>[true])).length?null:id))).filter((id):id is string=>id!==null&&original[id]===roomsRef.current[id]);
    if (!ids.length) { showToast('没有符合条件的未聊会话。'); return; }
    if (!window.confirm('清理 ' + ids.length + ' 个只有开场白、未收藏也未置顶的会话？')) return;
    const next={...roomsRef.current};
    for (const id of ids) {
      delete next[id];
      roomResetEpoch.current[id] = (roomResetEpoch.current[id] || 0) + 1;
    }
    if(await commitRooms(next))showToast('已清理 ' + ids.length + ' 个未聊会话。');
  };

  const handleResetRoom = (profile: MatchProfile, keepMemories: boolean) => {
    const id = profile.id;
    if(branchLock.current===id||call?.id===id)return;
    setDirectors(prev=>omitMatchRoom(prev,id));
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
    setQuoteByRoom(prev => omitMatchRoom(prev, id));
    setFailedActionByRoom(prev => omitMatchRoom(prev, id));
    setReplyStates(prev => omitMatchRoom(prev, id));
    setReplyErrors(prev => omitMatchRoom(prev, id));
    setLocatedId(null);
    setSelectedMessageId(null);
    setDrawerTab(null);
    showToast(keepMemories ? '已清空聊天记录，保留了长期记忆。' : '已重置会话，回到开场白。');
  };

  const handlePromiseAction=async (id:string,action:MatchPromiseAction)=>{
    const live=roomsRef.current[id];
    if(!live||activeIdRef.current!==id||branchLock.current===id)throw new Error('当前会话已变化。');
    const next=applyMatchPromiseAction(live,action);
    if(action.kind==='add'&&next.promises?.length=== (live.promises?.length??0))throw new Error('没有新增约定，可能已经记过。');
    if(!await commitRooms({...roomsRef.current,[id]:next})){
      if(roomsRef.current[id]===next)await commitRooms({...roomsRef.current,[id]:live},true);
      throw new Error('约定未能落盘。');
    }
  };
  const handleBranchAction = async (id:string, action:MatchBranchAction|{kind:'fork';messageId:string}|{kind:'import';room:MatchRoom;original:MatchRoom}) => {
    const room=roomsRef.current[id];
    if(!room||activeIdRef.current!==id||branchLock.current||call||requests.current.has(id)||mediaRequests.current.has(id))throw new Error('请先结束当前操作。');
    if(action.kind==='import'&&action.original!==room)throw new Error('读取存档时房间已变化，请重试。');
    branchLock.current=id;setBranchBusy(true);
    const alive=()=>mounted.current&&activeIdRef.current===id&&roomsRef.current[id]===room;
    async function replaceTimeline(next:MatchRoom,deferCleanup=true){
      if(!alive())return false;
      invalidateMatchSummary(id);stopSpeech();cancelThought();
      const persisted=await commitRooms({...roomsRef.current,[id]:next},deferCleanup);
      if(!persisted){if(roomsRef.current[id]===next)await commitRooms({...roomsRef.current,[id]:room},true);return false;}
      if(activeIdRef.current===id){
        setStaged(null);setSelectedMessageId(null);setLocatedId(null);setVisibleMessageLimit(60);setQuoteByRoom(prev=>omitMatchRoom(prev,id));
        setDirectors(prev=>omitMatchRoom(prev,id));setReplyStates(prev=>omitMatchRoom(prev,id));setReplyErrors(prev=>omitMatchRoom(prev,id));setFailedActionByRoom(prev=>omitMatchRoom(prev,id));setDismissedReplyByRoom(prev=>omitMatchRoom(prev,id));setSuggestionsByRoom(prev=>omitMatchRoom(prev,id));
      }
      return true;
    }
    try{
      const b=await import('../core/match/matchBranches');
      if(!alive())throw new Error('当前会话已变化。');
      if(action.kind==='save'){await b.addMatchBranch(room,action.title);showToast('已保存主线快照。');}
      if(action.kind==='rename')await b.renameMatchBranch(id,action.id,action.title);
      if(action.kind==='delete'){
        const removed=await b.deleteMatchBranches(id,action.id);
        for(const key of await b.unreferencedMatchBranchImages(id,removed))if(!roomsRef.current[id]?.messages.some(m=>m.id===key))await removeMatchImage(key);
      }
      if(action.kind==='switch'){const r=await b.switchMatchBranch(room,action.id,next=>replaceTimeline(next),alive);showToast(r.keptTarget?'已切换；原目标快照仍保留。':'已切换分支，原主线已保护。');}
      if(action.kind==='import'){
        const {prepareMatchRoomImport}=await import('../core/match/matchRoomTransfer');
        const next=await prepareMatchRoomImport(room,action.room,alive,()=>window.confirm('分支已满，无法保存当前房间；仍要覆盖吗？已有分支不会被清除。'));
        if(!await replaceTimeline(next,false))throw new Error('导入未能保存，原房间未覆盖。');
        ambient.stop();showToast('已导入本房存档。');
      }
      if(action.kind==='fork'){
        if(!room.messages.some(m=>m.id===action.messageId))throw new Error('消息已不存在。');
        const fork=rewindMatchRoomTo(room,action.messageId).room;
        await b.addMatchBranch(room,'分叉前主线');
        if(!await replaceTimeline(fork))throw new Error('未能分叉；原主线仍保留。');
        showToast('已从此条分叉，原主线已保存。');
      }
    }finally{if(branchLock.current===id)branchLock.current=null;if(mounted.current)setBranchBusy(false);}
  };
  const toggleTheme = () => {
    updateGlobalSettings({ theme: globalSettings.theme === 'dark' ? 'light' : 'dark' });
  };

  const addMatchMemory = (id: string, value: string) => {
    const live = roomsRef.current[id];
    const text = value.trim().slice(0, 300);
    if (!live || !text) return;
    const existing = live.memories ?? [];
    const same = existing.find(x => x.text === text);
    if (same?.source === 'manual') { showToast('这条内容已经记下。'); return; }
    const manual = existing.filter(x => x.source === 'manual');
    if (manual.length >= MAX_ROOM_MEMORIES) { showToast('手写记忆已满，请先整理一条。'); return; }
    const item = { id: same?.id ?? (globalThis.crypto?.randomUUID?.() || 'mem_man_' + Date.now()), text, source: 'manual' as const, createdAt: Date.now() };
    const available = MAX_ROOM_MEMORIES - manual.length - 1;
    const auto = existing.filter(x => x.source === 'auto' && x !== same).sort((a,b) => a.createdAt - b.createdAt);
    commitRooms({ ...roomsRef.current, [id]: { ...live, memories: [...manual, item, ...(available ? auto.slice(-available) : [])] } });
    showToast('已记入长期记忆。');
  };

  async function storeExtra(original:MatchRoom,next:MatchRoom){
    const id=original.profileId;
    if(!await commitRooms({...roomsRef.current,[id]:next})){
      if(roomsRef.current[id]===next)await commitRooms({...roomsRef.current,[id]:original},true);
      throw new Error('保存失败，原会话未覆盖。');
    }
  }
  const messageActionRef = useRef<(message: MatchMessage, action: MatchMessageAction) => void>(() => {});
  messageActionRef.current = (message, action) => {
    if (!activeProfile) return;
    const id = activeProfile.id;
    const live = roomsRef.current[id];
    const target = live?.messages.find(m => m.id === message.id);
    if (!live || !target) return;
    const busy = call?.id===id || branchLock.current===id || requests.current.has(id) || mediaRequests.current.has(id);
    switch (action.kind) {
      case 'select': setSelectedMessageId(prev => prev === target.id ? null : target.id); break;
      case 'speak': void speakMessage(activeProfile, live, target); break;
      case 'thought': {
        if(busy||thoughtTask.current||target.innerThought)return;
        const c=new AbortController();thoughtTask.current=c;setThinkingMessage(target.id);
        void (async()=>{
          const {generateMatchInnerThought}=await import('../core/match/matchAuxiliary');
          const thought=await generateMatchInnerThought(activeProfile,live,target,llmConfig,c.signal);
          const current=roomsRef.current[id];
          if(!thought||c.signal.aborted||activeIdRef.current!==id||!current?.messages.includes(target))return;
          await storeExtra(current,{...current,messages:current.messages.map(m=>m===target?{...m,innerThought:thought}:m)});
        })().catch(e=>{if(!c.signal.aborted)showToast(e instanceof Error?e.message:'没能生成心声。');})
          .finally(()=>{if(thoughtTask.current===c){thoughtTask.current=null;setThinkingMessage(null);}});
        break;
      }
      case 'regenerate': if (!busy) void handleRegenerate(activeProfile, target); break;
      case 'copy':
        void navigator.clipboard?.writeText(target.content).then(() => showToast('已复制到剪贴板'), () => showToast('复制失败，请手动长按选择文字'));
        break;
      case 'fork': if(!busy)void handleBranchAction(id,{kind:'fork',messageId:target.id}).catch(e=>showToast(e instanceof Error?e.message:'分叉失败。'));break;
      case 'star': case 'react': {
        const messages=live.messages.map(m=>m.id!==target.id?m:action.kind==='react'?{...m,reaction:m.reaction===action.reaction?undefined:action.reaction}:{...m,starred:!m.starred});
        commitRooms({...roomsRef.current,[id]:{...live,messages}}); break;
      }
      case 'poster': void import('../components/match/matchExports').then(m=>m.exportMatchPoster(activeProfile.name,target.content)).then(()=>showToast("已生成海报。")).catch(()=>showToast('海报生成失败。'));break;
      case 'promise': if(!busy&&!target.imageKind&&!target.callMeta&&!target.fateMeta)void handlePromiseAction(id,{kind:'add',titles:[target.content]}).then(()=>{setSelectedMessageId(null);showToast('已加入我们的约定。');}).catch(e=>showToast(e instanceof Error?e.message:'无法保存约定'));break;
      case 'remember': addMatchMemory(id, target.content.replace(/\[附件\s*[:：][^\]\n]*\]/g, '').trim()); setSelectedMessageId(null); break;
      case 'quote':
        if (target.imageKind === 'generated' && !target.aiImageContext) return;
        setQuoteByRoom(prev => ({ ...prev, [id]: target }));
        setSelectedMessageId(null);
        textareaRef.current?.focus();
        break;
      case 'image':
        setImagePrompts(prev => ({ ...prev, [id]: action.description }));
        setGeneratorId(id);
        showToast('已将附件画面描述填入生图框。');
        break;
      case 'swipe':
        if (!busy) commitRooms({ ...roomsRef.current, [id]: switchMatchMessageSwipe(live, target.id, action.delta) });
        break;
      case 'edit': {
        if (busy) return;
        let updated = editMatchMessage(live, target.id, action.content);
        if (action.resend) { invalidateMatchSummary(id); updated = rewindMatchRoomTo(updated, target.id).room; }
        commitRooms({ ...roomsRef.current, [id]: updated });
        setSelectedMessageId(null);
        if (action.resend) void send(activeProfile);
        break;
      }
      case 'rewind':
      case 'delete': {
        if (busy) return;
        invalidateMatchSummary(id);
        const updated = action.kind === 'rewind' ? rewindMatchRoomTo(live, target.id).room : deleteMatchMessage(live, target.id, activeProfile).room;
        commitRooms({ ...roomsRef.current, [id]: updated });
        setSelectedMessageId(null);
        setQuoteByRoom(prev => omitMatchRoom(prev, id));
        setFailedActionByRoom(prev => omitMatchRoom(prev, id));
        setReplyStates(prev => omitMatchRoom(prev, id));
        if (action.kind === 'rewind') showToast('已回溯到此条消息。');
        break;
      }
    }
  };
  const dispatchMessageAction = useCallback((message: MatchMessage, action: MatchMessageAction) => {
    messageActionRef.current(message, action);
  }, []);

  if (activeRoom && activeProfile) {
    const lastMessage = activeRoom.messages.at(-1);
    const needsReply = lastMessage?.role === 'user' && !replyPending && dismissedReplyByRoom[activeProfile.id] !== lastMessage.id;
    const displayMessages=staged?.id===activeId?activeRoom.messages.filter(m=>!staged.hidden.includes(m.id)):activeRoom.messages;
    const oldestRenderedIndex = Math.max(0, displayMessages.length - visibleMessageLimit);
    const immersiveActions = (activeRoom.settings?.narrativeStyle || globalSettings.narrativeStyle) === 'immersive';
    const clearFailure = () => {
      setReplyStates(prev => omitMatchRoom(prev, activeProfile.id));
      setReplyErrors(prev => omitMatchRoom(prev, activeProfile.id));
      setFailedActionByRoom(prev => omitMatchRoom(prev, activeProfile.id));
      if (lastMessage) setDismissedReplyByRoom(prev => ({ ...prev, [activeProfile.id]: lastMessage.id }));
    };
    const retryFailure = () => {
      const live = roomsRef.current[activeProfile.id];
      if (!live) return;
      if (failure?.kind === 'regenerate') {
        const target = live.messages.find(m => m.id === failure.targetId);
        if (!target) { clearFailure(); showToast('要重试的消息已不存在。'); return; }
        void handleRegenerate(activeProfile, target);
      } else if (failure?.kind === 'continue') {
        if (failure.targetId && live.messages.at(-1)?.id !== failure.targetId) { clearFailure(); showToast('会话已变化，请重新点「催TA续说」。'); return; }
        void send(activeProfile, undefined, 'continue',false,failure.voice?{voice:true}:undefined);
      }
      else if (failure?.targetId && live.messages.at(-1)?.id !== failure.targetId) {
        clearFailure(); showToast('会话已变化，请从最新消息重试。');
      } else void send(activeProfile, failure?.draft === undefined ? undefined : failure.date ? failure.draft : draftsRef.current[activeProfile.id] ?? failure.draft,'normal',false,failure?.gift?{gift:failure.gift}:failure?.fate?{fate:failure.fate}:failure?.date?{date:true}:undefined);
    };
    const basketOpen = basketRoomId === activeProfile.id;
    const cleanView=cleanRoom===activeProfile.id;
    const matchExtraRoom=()=>{
      const id=activeProfile.id,live=roomsRef.current[id];
      if(!live||activeIdRef.current!==id||branchLock.current||call||requests.current.has(id)||mediaRequests.current.has(id))throw new Error('会话已切换，或有其他任务正在运行。');
      return live;
    };
    const onDate=async(action:MatchDateAction,options:MatchDateOptions)=>{
      const live=matchExtraRoom(),id=live.profileId;
      if(options.send&&attached&&action.kind==='choose')throw new Error('先发送或移除待发送图片再选择。');
      if(matchExtraRoom()!==live)throw new Error('会话已变化，请重试。');
      const result=applyMatchDateAction(live,action);
      await storeExtra(live,result.room);
      if(activeIdRef.current!==id||roomsRef.current[id]!==result.room)return;
      if(action.kind==='cancel'||result.complete)ambient.stop();
      else if(options.ambient&&result.ambient)void ambient.play(result.ambient);
      if(result.complete)showToast('约会完成，回忆已保存。');
      if(options.send&&result.actionText){setShowStarters(false);void send(activeProfile,result.actionText,'normal',false,{date:true});}
    };
    const latestAssistantId = (() => {
      for (let i = activeRoom.messages.length - 1; i >= 1; i -= 1) {
        const item = activeRoom.messages[i];
        if (item.role === 'user') return undefined;
        if (item.role === 'assistant' && item.imageKind !== 'generated') return item.id;
      }
      return undefined;
    })();
    const latestUserId = [...activeRoom.messages].reverse().find(m => m.role === 'user')?.id;
    const openCall=(direction:"outgoing"|"incoming")=>{
      const id=activeProfile.id;
      if(call||branchBusy||requests.current.has(id)||mediaRequests.current.has(id)){showToast("请先结束当前回复或生图。");return;}
      if(!effectiveRoomModelConfigured){showToast("请先配置聊天模型。");return;}
      STTManager.getInstance().stopListening();setVoiceListening(false);setVoiceProcessing(false);stopSpeech();
      setCall({id,direction,epoch:roomResetEpoch.current[id]});
    };
    const roomMood=activeRoom.settings?.moodOverride??inferMatchMood(activeRoom.messages).label;
    const hardwareActive = Boolean(activeRoom.settings?.hardwareEnabled && !safetyConfig.emergencyLock);

    return (
      <section className="match-view match-chat" data-clean-view={cleanView} data-theme={globalSettings.theme} data-font-size={globalSettings.fontSize} data-bubble-theme={activeRoom.settings?.bubbleTheme??"default"} data-wallpaper={activeRoom.settings?.wallpaperPreset??"default"} style={{"--match-bg-dim":activeRoom.settings?.wallpaperDim??.35,"--match-wallpaper":activeRoom.settings?.wallpaperPreset==="custom"&&wallpaper?.key===activeWallpaperKey&&wallpaper ? "url("+wallpaper.data+")":undefined} as React.CSSProperties} aria-label={`与${activeProfile.name}聊天`}>
        <Suspense fallback={null}><MatchChatHeader cleanView={cleanView} onCleanExit={()=>setCleanRoom(null)} queuePlaying={queuePlaying} onSpeechNext={nextSpeech} onSpeechStop={stopSpeech} profile={activeProfile} remarkName={activeRoom.settings?.remarkName} mood={roomMood} moodOverride={activeRoom.settings?.moodOverride} onMood={moodOverride=>updateRoomSettings(activeProfile.id,{moodOverride})} affinity={activeRoom.affinity} hardware={hardwareActive}
          jb={activeJailbreakInfo} favorite={favoriteSet.has(activeProfile.id)} favoritesReady={favoritesReady} callDisabled={!!call||branchBusy||replyPending||!!mediaWork}
          onBack={leaveActiveRoom} onDetails={()=>setDrawerTab('profile')} onPreset={()=>setJbModalOpen(true)} onFavorite={()=>toggleFavorite(activeProfile.id)} onCall={()=>openCall('outgoing')}/></Suspense>
        {call?.id===activeId && <Suspense fallback={<p className="match-call-loading" role="status">正在打开语音连麦… <button type="button" onClick={()=>setCall(null)}>取消</button></p>}><MatchCall profile={activeProfile} direction={call.direction} llm={llmConfig} safety={safetyConfig}
          getRoom={()=>activeIdRef.current===call.id&&roomResetEpoch.current[call.id]===call.epoch?roomsRef.current[call.id]:undefined}
          onMessage={room=>{if(activeIdRef.current===call.id&&roomResetEpoch.current[call.id]===call.epoch)void commitRooms({...roomsRef.current,[call.id]:room}).then(saved=>{if(saved&&roomsRef.current[call.id]===room)maybeAutoSummarizeMemory(activeProfile,room);});}}
          onStop={()=>void useAppStore.getState().triggerEmergencyStop()}
          onEnd={summary=>{setCall(null);const live=roomsRef.current[call.id];if(!live||roomResetEpoch.current[call.id]!==call.epoch||(!summary.connected&&!summary.missed&&!summary.declined))return;
            const time=[Math.floor(summary.durationSec/60),summary.durationSec%60].map(n=>String(n).padStart(2,"0")).join(":");
            const line=summary.connected?"📞 语音通话 "+time:summary.missed?"📞 未接来电":"📞 已拒接来电";
            const next=trackMatchMilestones(live,{...appendMatchMessage(live,makeMatchMessage("assistant",line,undefined,{callMeta:{direction:summary.direction,durationSec:summary.durationSec,status:summary.connected?"connected":summary.missed?"missed":"declined"}})),affinity:Math.min(100,(live.affinity??10)+(summary.connected?Math.min(3,1+Math.floor(summary.durationSec/60)):0)),callCount:(live.callCount??0)+Number(summary.connected),callTotalSec:(live.callTotalSec??0)+(summary.connected?summary.durationSec:0)},Date.now(),summary.connected?"call":undefined);
            void commitRooms({...roomsRef.current,[call.id]:next});
          }}/></Suspense>}
        {reengageId===activeProfile.id && <div className="match-discovery-actions match-reengage"><button type="button" disabled={replyPending||Boolean(mediaWork)||Boolean(attached)} onClick={()=>{setReengageId(null);void send(activeProfile,MATCH_REENGAGEMENT_TEXT);}}>发个久别招呼</button><button type="button" onClick={()=>setReengageId(null)}>不用了</button></div>}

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
              <div className="match-system match-config-banner">
                <span>当前使用示例回复{resolvedModels?.chat.label ? ' · ' + resolvedModels.chat.label : ''}</span>
                <button type="button" onClick={() => setDrawerTab('model')}>配置 / 切换通道</button>
              </div>
            )}
            {oldestRenderedIndex > 0 && <button type="button" className="match-load-earlier" onClick={() => {
              const first = displayMessages[oldestRenderedIndex];
              setStaged(null);
              const node = document.getElementById('match-message-' + first.id);
              followsLatest.current = false;
              if (node) prependAnchor.current = { id: first.id, top: node.getBoundingClientRect().top };
              setVisibleMessageLimit(limit => limit + 60);
            }}>加载更早的 {Math.min(oldestRenderedIndex, 60)} 条消息（尚有 {oldestRenderedIndex} 条）</button>}
            <Suspense fallback={null}><MatchChatView messages={displayMessages} start={oldestRenderedIndex} profile={activeProfile}
              located={locatedId} selected={selectedMessageId} busy={branchBusy || Boolean(call) || replyPending || Boolean(mediaWork)}
              lastAssistant={latestAssistantId} lastUser={latestUserId} speaking={speakingMessageId}
              immersive={immersiveActions} thinking={thinkingMessage} onAction={dispatchMessageAction} onPreview={setPreviewImage} /></Suspense>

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

            {(replyPending || (staged?.id===activeId && staged?.hidden.length)) && (
              <div className="match-retry">
                <span role="status">{activeProfile.name} 正在输入…</span>
                {replyPending && <button type="button" onClick={() => stopReply(activeProfile.id)}><Square size={12} /> 停止回复</button>}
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
                {(needsReply || failure) && <button type="button" onClick={retryFailure}>重试</button>}
                {replyError && /Prefill|后处理/.test(replyError) && <button type="button" onClick={() => setJbModalOpen(true)}>预设设置</button>}
                {replyError && /Key|通道|额度|网络|模型/.test(replyError) && <button type="button" onClick={() => setDrawerTab('model')}>连接设置</button>}
                <button type="button" aria-label="关闭回复状态" onClick={clearFailure}><X size={14} /></button>
              </div>
            )}
          </div>
        </div>

        {!atLatest && (
          <div className="match-latest-bar">
            <button type="button" className={hasNewReply ? "match-new-reply" : undefined} onClick={goToLatest}><ArrowDown size={15} aria-hidden="true" />{hasNewReply ? "有新回复" : "回到最新"}</button>
          </div>
        )}

        {libraryTab && (
          <Suspense fallback={null}><MatchModal className="match-library" labelledBy="match-library-title" theme={globalSettings.theme} onClose={() => setLibraryTab(null)}><MatchRoomLibrary
            initialTab={libraryTab}
            profileName={activeProfile.name}
            messages={activeRoom.messages}
            onClose={() => setLibraryTab(null)}
            onLocate={id=>{setStaged(null);locateMessage(id);}}
            onBatch={async (kind,ids)=>{
              const id=activeProfile.id,live=roomsRef.current[id],selected=new Set(ids);
              if(!live||activeIdRef.current!==id)throw new Error('当前会话已变化。');
              const chosen=live.messages.filter(m=>selected.has(m.id));
              if(kind==='copy'){await navigator.clipboard.writeText(chosen.map(m=>m.content).filter(Boolean).join('\n\n'));return;}
              if(branchLock.current===id||call||requests.current.has(id)||mediaRequests.current.has(id))throw new Error('请先结束当前操作。');
              const next=kind==='star'?{...live,messages:live.messages.map(m=>selected.has(m.id)&&m.content.trim()?{...m,starred:true}:m)}:chosen.reduce((r,m)=>deleteMatchMessage(r,m.id,activeProfile).room,live);
              if(kind==='delete')invalidateMatchSummary(id);
              if(!await commitRooms({...roomsRef.current,[id]:next})){if(roomsRef.current[id]===next)await commitRooms({...roomsRef.current,[id]:live},true);throw new Error('变更没能落盘，已保留编辑前会话。');}
            }}
            onPreview={setPreviewImage}
          /></MatchModal></Suspense>
        )}

        {drawerTab && (
          <Suspense fallback={null}><MatchProfileDrawer
            key={activeProfile.id + ':' + drawerTab}
            initialTab={drawerTab}
            runtimeLabel={resolvedModels?.chat.label || '正在检查通道'}
            onSecret={async(entry:MatchSecretEntry,signal,original)=>{
              const live=matchExtraRoom(),{addMatchSecret}=await import('../core/match/matchSecrets');
              if(signal.aborted)return;
              if(live!==original||matchExtraRoom()!==live)throw new Error('解锁期间会话已变化，请重试。');
              await storeExtra(live,addMatchSecret(live,entry));
            }}
            onImportRoom={(room,original)=>handleBranchAction(activeProfile.id,{kind:'import',room,original})}
            config={llmConfig} onPromise={action=>handlePromiseAction(activeProfile.id,action)} openLetters={()=>{setDrawerTab(null);setLetterRoom(activeProfile.id);}}
            ambient={ambient} branchBusy={branchBusy||!!call||replyPending||!!mediaWork} onBranch={action=>handleBranchAction(activeProfile.id,action)}
            wallpaperPreview={wallpaper?.key===activeWallpaperKey?wallpaper?.data:undefined}
            onWallpaper={async file=>{
              const id=activeRoom.profileId;const epoch=roomResetEpoch.current[id];const op=++wallpaperOp.current;
              const data=await prepareMatchImage(file);
              const key="match_bg_"+id+"_"+Date.now().toString(36);
              if(!(await saveMatchImage(key,data)))throw new Error("无法存储壁纸");
              const live=roomsRef.current[id];
              if(!live||activeIdRef.current!==id||roomResetEpoch.current[id]!==epoch||wallpaperOp.current!==op){await removeMatchImage(key);return;}
              if(!await updateRoomSettings(id,{wallpaperPreset:"custom",wallpaperImageId:key})){
                const latest=roomsRef.current[id];if(latest?.settings?.wallpaperImageId===key)await updateRoomSettings(id,{wallpaperPreset:live.settings?.wallpaperPreset,wallpaperImageId:live.settings?.wallpaperImageId});
                if(roomsRef.current[id]?.settings?.wallpaperImageId!==key)await removeMatchImage(key);
                throw new Error("无法保存壁纸设置");
              }
            }}
            onQuotes={()=>{setDrawerTab(null);setLibraryTab('quotes');}}
            onPreviewAvatar={() => {
              const id = activeProfile.id;
              void extractMatchAvatarDataUrl(activeProfile, 640).then(url => {
                if (url && activeIdRef.current === id && mounted.current) setPreviewImage(url);
              });
            }}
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
            onAddMemory={text => addMatchMemory(activeRoom.profileId, text)}
            onEditMemory={(id, value) => {
              const live = roomsRef.current[activeProfile.id];
              const text = value.trim().slice(0, 300);
              if (!live || !text) return;
              if (live.memories?.some(x => x.id !== id && x.text === text)) { showToast('已经有一条相同的记忆。'); return; }
              commitRooms({ ...roomsRef.current, [live.profileId]: { ...live, memories: live.memories?.map(item => item.id === id ? { ...item, text } : item) } });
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
          /></Suspense>
        )}

        {(toast || mediaNotice || notice || favoritesNotice) && (
          <p className="match-system match-toast-bar" role="status">{toast || mediaNotice || notice || favoritesNotice}</p>
        )}
        {previewImage && <Suspense fallback={null}><MatchModal className="match-image-viewer" label="图片预览" theme={globalSettings.theme} onClose={() => setPreviewImage(null)} kind="image"><MatchImageViewer image={previewImage} close={() => setPreviewImage(null)} /></MatchModal></Suspense>}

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
                      disabled={!imagePrompt.trim() || Boolean(call) || replyPending || Boolean(mediaWork)}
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
                    <div className="match-suggestion-item" key={i}>
                      <button type="button" onClick={() => {
                        updateDraft(activeProfile.id, line);
                        setSuggestionsByRoom(prev => omitMatchRoom(prev, activeProfile.id));
                        textareaRef.current?.focus();
                      }}>
                        <small>{['直球', '暧昧', '调侃'][i]}</small> {line}
                      </button>
                      <button type="button" aria-label="直接发送此条建议" disabled={Boolean(call) || replyPending || Boolean(mediaWork) || Boolean(attached)} onClick={() => void send(activeProfile, line)}><Send size={14} /></button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {showStarters && <Suspense fallback={null}><MatchPlayPanel theme={globalSettings.theme} profile={activeProfile} room={activeRoom} config={llmConfig} onDate={onDate} onClose={()=>setShowStarters(false)} onFate={fate=>{if(activeIdRef.current!==activeProfile.id||replyPending||mediaWork||call||branchBusy){showToast("请先结束当前操作。");return;}setShowStarters(false);void send(activeProfile,undefined,"normal",false,{fate});}} onPlay={(line,sendNow,note,bonus,sound)=>{
            if(activeIdRef.current!==activeProfile.id)return;
            if(sendNow&&(replyPending||mediaWork||attached||call)){showToast("请结束当前操作后再发送。");return;}
            if(note||sound)updateRoomSettings(activeProfile.id,{...(note?{customSceneNote:note}:{}),...(sound?{ambientSound:sound}:{})});
            if(sound)void ambient.play(sound);
            setShowStarters(false);
            if(sendNow)void send(activeProfile,line,"normal",bonus);else if(line){updateDraft(activeProfile.id,line);textareaRef.current?.focus();}
          }}/></Suspense>}

          <div className="match-director">
            <button type="button" className="match-btn-ghost" aria-expanded={directorOpen} onClick={()=>setDirectorOpen(v=>!v)}>🎭 导演提示{directors[activeProfile.id]?' · 已设置':''}</button>
            {directorOpen&&<div className="match-discovery-actions">{["温柔一点","更主动撩","换个话题","微信短句","细腻描写"].map(label=><button key={label} type="button" onClick={()=>setDirectors(p=>({...p,[activeProfile.id]:label}))}>{label}</button>)}<button type="button" onClick={()=>setDirectors(p=>omitMatchRoom(p,activeProfile.id))}>清空</button></div>}
            {directorOpen&&<label className="match-field">下一轮语气或节奏（不会写进聊天）<input value={directors[activeProfile.id]??''} maxLength={160} placeholder="这轮回得更温柔一点" onChange={e=>{const value=e.target.value;setDirectors(prev=>({...prev,[activeProfile.id]:value}));}}/></label>}
          </div>
          {quote && <div className="match-quote-draft">
            <span>引用：{matchPreviewText(quote.content).slice(0, 100)}</span>
            <button type="button" aria-label="取消引用" onClick={() => setQuoteByRoom(prev => omitMatchRoom(prev, activeProfile.id))}><X size={15} /></button>
          </div>}
          <Suspense fallback={null}><MatchComposer formRef={composer} textareaRef={textareaRef} draft={draft} attached={!!attached}
            busy={branchBusy||!!call||replyPending||!!mediaWork} listening={voiceListening} processing={voiceProcessing} basketOpen={basketOpen}
            onSend={()=>void send(activeProfile,draft)} onVoice={()=>toggleVoiceInput(activeProfile.id)} onDraft={value=>updateDraft(activeProfile.id,value)}
            onSave={()=>persistDraftForRoom(activeProfile.id,draft)} onImage={file=>void attachImage(activeProfile.id,file)}
            onBasket={()=>setBasketRoomId(basketOpen?null:activeProfile.id)}/></Suspense>

          {basketOpen && (
            <MatchToolsBasket
              anchor={composer.current}
              theme={globalSettings.theme}
              onClose={() => setBasketRoomId(null)}
              uploadDisabled={Boolean(call) || replyPending || Boolean(mediaWork)}
              generateDisabled={Boolean(call) || replyPending || Boolean(mediaWork)}
              continueDisabled={Boolean(call) || replyPending || Boolean(mediaWork) || needsReply}
              onUpload={() => imageInput.current?.click()}
              onGenerate={() => { setShowStarters(false); setGeneratorId(activeProfile.id); }}
              onSelfie={() => void generateAiSelfie(activeProfile)}
              onSuggest={() => void handleRequestSuggestions(activeProfile)}
              onCall={openCall}
              onStarters={() => { setGeneratorId(null); setShowStarters(true); }}
              onContinue={() => void send(activeProfile, undefined, 'continue')}
              onHistory={() => setLibraryTab('history')}
              onGallery={() => setLibraryTab('gallery')}
              onGift={()=>setGiftRoom(activeProfile.id)} onVoiceReply={()=>void send(activeProfile,undefined,"continue",false,{voice:true})}
              onSettings={() => setDrawerTab('profile')}
              onQueue={()=>startQueue(activeProfile,roomsRef.current[activeProfile.id]??activeRoom,selectedMessageId??undefined)}
              onClean={()=>{setCleanRoom(activeProfile.id);setSelectedMessageId(null);setShowStarters(false);setDirectorOpen(false);}}
            />
          )}
        </div>

        {letterRoom===activeProfile.id&&<Suspense fallback={null}><MatchLettersModal key={activeProfile.id} profile={activeProfile} room={activeRoom} theme={globalSettings.theme} config={llmConfig} onClose={()=>setLetterRoom(null)}/></Suspense>}
        {giftRoom===activeProfile.id&&<Suspense fallback={null}><MatchGiftDrawer theme={globalSettings.theme} busy={!!call||branchBusy||replyPending||!!mediaWork} onClose={()=>setGiftRoom(null)} onSend={gift=>{setGiftRoom(null);void send(activeProfile,undefined,"normal",false,{gift});}}/></Suspense>}
        {jbModalOpen && <Suspense fallback={null}><TavernJailbreakModal
          open={jbModalOpen}
          scope="companion"
          currentModelId={effectiveModelId}
          onClose={() => setJbModalOpen(false)}
          onSaved={(saved) => {
            setJbConfig(saved);
            showToast(saved.enabled ? '破甲预设已保存并同步到匹配聊天。' : '破甲预设已保存。');
          }}
        /></Suspense>}
      </section>
    );
  }

  const day = matchLocalDay();
  const daily = pickMatchDaily(eligible,day,rotation);
  const returnRoom = day===snooze ? undefined : pickMatchReengagement(rooms);
  const returnProfile = returnRoom && findMatchProfile(returnRoom.profileId,customProfiles);
  const shownPreview = preview && findMatchProfile(preview.id,customProfiles);
  const lobbyJbInfo = resolveEffectiveMatchJailbreak(jbConfig, undefined, globalSettings, lobbyModelId);
  return <>
    {groupsOpen&&<Suspense fallback={null}><MatchGroupView profiles={getCombinedMatchProfiles(customProfiles)} candidateIds={new Set([...Object.keys(rooms),...favoriteSet])} config={llmConfig} settings={globalSettings} onPrivateChat={p=>{setGroupsOpen(false);openMatch(p);}} onClose={()=>setGroupsOpen(false)}/></Suspense>}
    {globalPanel&&<Suspense fallback={null}><MatchGlobalSettingsPanel settings={globalSettings} profiles={connectionProfiles} onSave={patch=>{updateGlobalSettings(patch);showToast('已保存匹配设置。');}} onClose={()=>setGlobalPanel(false)}/></Suspense>}
    {momentsOpen&&<Suspense fallback={null}><MatchMomentsPanel theme={globalSettings.theme} config={llmConfig}
      profiles={getCombinedMatchProfiles(customProfiles).filter(p=>!!rooms[p.id]||favoriteSet.has(p.id))}
      onClose={()=>setMomentsOpen(false)} onChat={(p,note)=>{if(!ready)return;setMomentsOpen(false);openMatch(p);const previous=draftsRef.current[p.id]?.trim();updateDraft(p.id,previous?note+"\n\n"+previous:note);}}
      onAffinity={id=>{const p=findMatchProfile(id,customProfiles);if(!p)return;const live=roomsRef.current[id]??createMatchRoom(p);void commitRooms({...roomsRef.current,[id]:trackMatchMilestones(live,{...live,affinity:Math.min(100,(live.affinity??10)+1)})});}}/></Suspense>}
    {shownPreview && preview && <Suspense fallback={null}><MatchPreview profile={shownPreview} theme={globalSettings.theme} favorite={favoriteSet.has(shownPreview.id)} onFavorite={()=>toggleFavorite(shownPreview.id)} onClose={()=>setPreview(null)} onOpen={()=>openMatch(shownPreview,preview.starter)} onNext={()=>{
      const idx=eligible.findIndex(p=>p.id===shownPreview.id);const next=eligible[(idx+1)%eligible.length];if(next&&next.id!==shownPreview.id)setPreview({id:next.id,starter:preview.starter});
    }} onEdit={shownPreview.isCustom?()=>{setPreview(null);setCustomEditor(shownPreview);}:undefined}/></Suspense>}
    {customEditor!==undefined && <Suspense fallback={null}><MatchCustomEditor profiles={customProfiles} initial={customEditor} config={llmConfig} theme={globalSettings.theme} onClose={()=>setCustomEditor(undefined)} onSaved={list=>{setCustomProfiles(list);resetRound();}} onDelete={async id=>{
      const prior=roomsRef.current[id];
      if(prior && !await handleDeleteRoom(id,true)){await commitRooms({...roomsRef.current,[id]:prior});return false;}
      try {setCustomProfiles(await changeMatchCustomProfile(id));}
      catch {if(prior)await commitRooms({...roomsRef.current,[id]:prior});return false;}
      const clean=await import('../core/match/matchRoomAssociations').then(m=>m.cleanupMatchDeletedRoom(id,prior)).catch(()=>false);
      if(!clean)setNotice('角色已删除，部分关联记录未能清理。');
      if(favoritesRef.current.includes(id))toggleFavorite(id);resetRound();showToast('已删除自定义角色与会话。');return true;
    }}/></Suspense>}
    <Suspense fallback={<p role="status" className="match-system">正在打开匹配大厅…</p>}><MatchLobbyView
      globalSettings={globalSettings} lobbyJbEnabled={lobbyJbInfo.enabled} openPreset={() => setJbModalOpen(true)}
      onLocateHistory={(profile,messageId)=>{const owner=roomsRef.current[profile.id];if(!owner||!ready)return;openMatch(profile);locateMessage(messageId,owner);}} onMoments={()=>setMomentsOpen(true)} onGroups={()=>setGroupsOpen(true)} onGlobalSettings={()=>{setConnectionProfiles(loadTavernConnectionProfiles());setGlobalPanel(true);}}
      onMarkRead={()=>void commitRooms(markMatchRoomsRead(roomsRef.current)).then(ok=>{if(ok)showToast("全部标为已读。");})} swipeProfiles={swipeProfiles} swipeReset={()=>setDeckSeed(n=>n+1)} onSwipeChat={p=>openMatch(p)} customProfiles={customProfiles} onlyNew={onlyNew} toggleOnlyNew={()=>{setOnlyNew(x=>!x);resetRound();}} openCustom={()=>setCustomEditor(null)}
      daily={daily} rotateDaily={()=>setRotation(x=>x+1)} returnProfile={returnProfile}
      onReturn={()=>{if(returnProfile){setReengageId(returnProfile.id);openMatch(returnProfile);}}}
      onSnooze={()=>{setSnooze(day);try{localStorage.setItem('ycy_match_snooze_day',day);}catch{}}}
      toggleTheme={toggleTheme} mode={mode} setMode={setMode}
      group={group} setGroup={setGroup} style={style} setStyle={setStyle} age={age} setAge={setAge}
      onlyFavorites={onlyFavorites} toggleOnlyFavorites={() => setOnlyFavorites(value => !value)}
      favoriteSet={favoriteSet} favoritesReady={favoritesReady} favoritesNotice={favoritesNotice} toggleFavorite={toggleFavorite}
      ready={ready} rooms={rooms} drafts={drafts} pending={replyStates}
      eligible={eligible} visibleBatch={visibleBatch} roundFinished={roundFinished} roundRemaining={roundRemaining}
      candidateSearch={candidateSearch} setCandidateSearch={setCandidateSearch} search={search} setSearch={setSearch}
      friendFilter={friendFilter} setFriendFilter={setFriendFilter} resetRound={resetRound} resetFilters={resetFilters}
      canBackBatch={batchHistory.length > 0} previousBatch={previousBatch}
      togglePreference={() => { updateGlobalSettings({ preferFavorites: !globalSettings.preferFavorites }); resetRound(); }}
      match={match} openMatch={previewMatch} confirmLobbyDeleteId={confirmLobbyDeleteId} setConfirmLobbyDeleteId={setConfirmLobbyDeleteId}
      handleDeleteRoom={handleDeleteRoom} toggleRoomPin={toggleRoomPin} cleanUntouchedRooms={cleanUntouchedRooms}
      toast={toast} notice={notice||customNotice}
    /></Suspense>
      {jbModalOpen && <Suspense fallback={null}><TavernJailbreakModal
        open={jbModalOpen}
        scope="companion"
        currentModelId={lobbyModelId}
        onClose={() => setJbModalOpen(false)}
        onSaved={(saved) => {
          setJbConfig(saved);
          showToast(saved.enabled ? '破甲预设已保存并同步到匹配聊天。' : '破甲预设已保存。');
        }}
      /></Suspense>}
  </>;
};
