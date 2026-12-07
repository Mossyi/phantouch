import type {MatchFailure,ReplyState,createMatchReplies} from '../components/match/useMatchReplies';
import {useMatchMedia} from '../components/match/useMatchMedia';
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
  appendMatchMessage, applyMatchPromiseAction,
  createMatchRoom,
  deleteMatchMessage,
  describeMatchError,
  editMatchMessage,
  exportMatchRoomToTavern,
  filterMatchDiscovery,
  generateMatchReplySuggestions,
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
  remainingMatchCandidates,
  removeMatchImage,
  resetMatchRoom,
  resolveEffectiveMatchJailbreak,
  rewindMatchRoomTo,
  saveMatchFavorites,
  saveMatchImage,
  saveMatchRooms,
  saveMatchSettings,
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
import type {MatchTimelineAction} from '../core/match/matchBranchActions';
import {useMatchAmbient} from '../components/match/useMatchAmbient';
import {inferMatchMood,markMatchRoomsRead,type MatchGift,type MatchFate,type MatchPromiseAction} from '../core/match/matchSocial';
import './matchView.css';

const MatchReplyStatus=lazy(()=>import('../components/match/MatchReplyStatus').then(m=>({default:m.MatchReplyStatus})));
const MatchSuggestions=lazy(()=>import('../components/match/MatchSuggestions').then(m=>({default:m.MatchSuggestions})));
const MatchMediaControls=lazy(()=>import('../components/match/MatchMediaControls').then(m=>({default:m.MatchMediaControls})));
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

type MatchMode = 'blind' | 'choose' | 'scene' | 'swipe';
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
  const liveCall=useRef<typeof call>(null);
  liveCall.current=call;
  const [playTab,setPlayTab]=useState<'scene'|'date'>('scene');
  const [showStarters, setShowStarters] = useState(false);
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const draftsRef = useRef<Record<string, string>>({});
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
  const {speakingMessageId,stopSpeech,speakMessage,queuePlaying,startQueue,nextSpeech,prevSpeech,queueIndex,queueTotal}=useMatchSpeech(safetyConfig,mounted,showToast);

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
  const {imageDrafts,imagePrompts,imageWork,imageNotices,generatorId,setGeneratorId,previewImage,setPreviewImage,mediaRequests,clearMediaRoom,setImagePrompts,showMediaNotice,updateAttached,attachImage,cancelImage,generatePicture,generateAiSelfie,saveWallpaper}=useMatchMedia({
    llmConfig,connectionProfiles,mounted,roomsRef,activeIdRef,globalSettingsRef,followsLatest,setHasNewReply,commitRooms,roomResetEpoch,updateRoomSettings,wallpaperOp,
    isBlocked:id=>requests.current.has(id)||branchLock.current===id||call?.id===id,
  });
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
    setPlayTab('scene');setShowStarters(starter);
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

  type ReplyActions=ReturnType<typeof createMatchReplies>;
  const loadReplyActions=async(id:string)=>{
    if(activeIdRef.current!==id||liveCall.current?.id===id||branchLock.current||requests.current.has(id)||mediaRequests.current.has(id))return;
    const original=roomsRef.current[id];
    try{
      const {createMatchReplies}=await import('../components/match/useMatchReplies');
      if(!mounted.current||activeIdRef.current!==id||liveCall.current?.id===id||branchLock.current||requests.current.has(id)||mediaRequests.current.has(id))return;
      if(roomsRef.current[id]!==original){showToast('会话已变化，请重试发送。');return;}
      return createMatchReplies({call,branchLock,roomsRef,requests,mediaRequests,imageDrafts,stopSpeech,setVoiceListening,setVoiceProcessing,setStaged,directors,quoteByRoom,setReplyStates,setReplyErrors,setFailedActionByRoom,setDismissedReplyByRoom,setStreamingReplies,setSuggestionsByRoom,setSelectedMessageId,showMediaNotice,commitRooms,draftsRef,updateDraft,updateAttached,setQuoteByRoom,setShowStarters,llmConfig,globalSettingsRef,safetyConfig,connectionProfiles,mounted,readEmergencyLock:()=>useAppStore.getState().safetyConfig.emergencyLock,setDirectors,setDirectorOpen,activeIdRef,followsLatest,setHasNewReply,maybeAutoSummarizeMemory,speakMessage,showToast});
    }catch{if(mounted.current)showToast('发送模块暂不可用，请重试。');}
  };
  const send:ReplyActions['send']=async(...args)=>{const actions=await loadReplyActions(args[0].id);await actions?.send(...args);};
  const handleRegenerate:ReplyActions['handleRegenerate']=async(...args)=>{
    const actions=await loadReplyActions(args[0].id);await actions?.handleRegenerate(...args);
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
    setFailedActionByRoom(prev => omitMatchRoom(prev, id));
    setDismissedReplyByRoom(prev => omitMatchRoom(prev, id));
    setExportedTavernIds(prev => omitMatchRoom(prev, id));
    setQuoteByRoom(prev => omitMatchRoom(prev, id));
    setGeneratorId(prev => prev === id ? null : prev);
    setBasketRoomId(prev => prev === id ? null : prev);
    if (activeIdRef.current === id || activeId === id) { setLocatedId(null); setLibraryTab(null); setPreviewImage(null); }
    clearMediaRoom(id);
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
  const handleBranchAction = async (id:string, action:MatchTimelineAction) => {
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
      const {runMatchBranchAction}=await import('../core/match/matchBranchActions');
      await runMatchBranchAction({room,action,readLive:()=>roomsRef.current[id],replaceTimeline,alive,
        confirmFull:()=>window.confirm('分支已满，无法保存当前房间；仍要覆盖吗？已有分支不会被清除。'),
        onImported:()=>{if(activeIdRef.current===id)ambient.stop();},
        showToast:text=>{if(activeIdRef.current===id)showToast(text);},
      });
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
      case 'translation':
      case 'thought': {
        const translation=action.kind==='translation';
        if(busy||thoughtTask.current||(translation?target.translation:target.innerThought))return;
        const c=new AbortController();thoughtTask.current=c;setThinkingMessage(translation?target.id+'-translation':target.id);
        void (async()=>{
          const aux=await import('../core/match/matchAuxiliary');
          const thought=translation?await aux.translateMatchMessage(live,target,llmConfig,c.signal):await aux.generateMatchInnerThought(activeProfile,live,target,llmConfig,c.signal);
          const current=roomsRef.current[id];
          if(!thought||c.signal.aborted||activeIdRef.current!==id||!current?.messages.includes(target))return;
          await storeExtra(current,{...current,messages:current.messages.map(m=>m===target?{...m,[translation?'translation':'innerThought']:thought}:m)});
        })().catch(e=>{if(!c.signal.aborted)showToast(e instanceof Error?e.message:translation?'没能生成译文。':'没能生成心声。');})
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
        <Suspense fallback={null}><MatchChatHeader cleanView={cleanView} onCleanExit={()=>setCleanRoom(null)} queuePlaying={queuePlaying} queueIndex={queueIndex} queueTotal={queueTotal} onSpeechPrev={prevSpeech} activeDate={activeRoom.activeDate} onDateResume={()=>{setPlayTab('date');setShowStarters(true);}} onSpeechNext={nextSpeech} onSpeechStop={stopSpeech} profile={activeProfile} remarkName={activeRoom.settings?.remarkName} mood={roomMood} moodOverride={activeRoom.settings?.moodOverride} onMood={moodOverride=>updateRoomSettings(activeProfile.id,{moodOverride})} affinity={activeRoom.affinity} hardware={hardwareActive}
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

            {(replyPending||staged?.id===activeId||needsReply||replyState==='failed')&&<Suspense fallback={null}><MatchReplyStatus
              profile={activeProfile} replyPending={replyPending} streamingReply={streamingReply} staging={staged?.id===activeId&&!!staged?.hidden.length}
              needsReply={needsReply} replyState={replyState} replyError={replyError} canRetry={!!(needsReply||failure)}
              onStop={()=>stopReply(activeProfile.id)} onRetry={retryFailure} onPreset={()=>setJbModalOpen(true)} onConnect={()=>setDrawerTab('model')} onClear={clearFailure}/></Suspense>}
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
            onRecap={async(recap,original,signal)=>{
              if(signal.aborted)return;
              const live=matchExtraRoom();
              if(live!==original)throw new Error('回顾生成期间会话已变化，请重试。');
              await storeExtra(live,{...live,recap});
            }}
            onImportRoom={(room,original)=>handleBranchAction(activeProfile.id,{kind:'import',room,original})}
            config={llmConfig} onPromise={action=>handlePromiseAction(activeProfile.id,action)} openLetters={()=>{setDrawerTab(null);setLetterRoom(activeProfile.id);}}
            ambient={ambient} branchBusy={branchBusy||!!call||replyPending||!!mediaWork} onBranch={action=>handleBranchAction(activeProfile.id,action)}
            wallpaperPreview={wallpaper?.key===activeWallpaperKey?wallpaper?.data:undefined}
            onWallpaper={file=>saveWallpaper(activeRoom.profileId,file)}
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
          {(generatorId===activeProfile.id||mediaWork||attached)&&<Suspense fallback={null}><MatchMediaControls name={activeProfile.name}
            showGenerator={generatorId===activeProfile.id} mediaWork={mediaWork} imagePrompt={imagePrompt} blocked={!!call||replyPending||branchBusy} attached={attached}
            onPrompt={text=>setImagePrompts(prev=>({...prev,[activeProfile.id]:text}))} onGenerate={()=>void generatePicture(activeProfile.id)}
            onCancel={()=>cancelImage(activeProfile.id)} onClose={()=>setGeneratorId(null)} onPreview={setPreviewImage} onRemove={()=>updateAttached(activeProfile.id)}/></Suspense>}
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

          {(suggestLoadingRoom===activeProfile.id||!!activeSuggestions?.length)&&<Suspense fallback={null}><MatchSuggestions loading={suggestLoadingRoom===activeProfile.id} suggestions={activeSuggestions}
           blocked={!!call||replyPending||!!mediaWork||!!attached} onRefresh={()=>void handleRequestSuggestions(activeProfile)} onClose={()=>setSuggestionsByRoom(prev=>omitMatchRoom(prev,activeProfile.id))}
           onInsert={line=>{updateDraft(activeProfile.id,line);setSuggestionsByRoom(prev=>omitMatchRoom(prev,activeProfile.id));textareaRef.current?.focus();}} onSend={line=>void send(activeProfile,line)}/></Suspense>}

          {showStarters && <Suspense fallback={null}><MatchPlayPanel initialTab={playTab} theme={globalSettings.theme} profile={activeProfile} room={activeRoom} config={llmConfig} onDate={onDate} onClose={()=>setShowStarters(false)} onFate={fate=>{if(activeIdRef.current!==activeProfile.id||replyPending||mediaWork||call||branchBusy){showToast("请先结束当前操作。");return;}setShowStarters(false);void send(activeProfile,undefined,"normal",false,{fate});}} onPlay={(line,sendNow,note,bonus,sound)=>{
            if(activeIdRef.current!==activeProfile.id)return;
            if(sendNow&&(replyPending||mediaWork||attached||call)){showToast("请结束当前操作后再发送。");return;}
            if(note||sound)updateRoomSettings(activeProfile.id,{...(note?{customSceneNote:note}:{}),...(sound?{ambientSound:sound}:{})});
            if(sound)void ambient.play(sound);
            setShowStarters(false);
            if(sendNow)void send(activeProfile,line,"normal",bonus);else if(line){updateDraft(activeProfile.id,line);textareaRef.current?.focus();}
          }}/></Suspense>}

          {quote && <div className="match-quote-draft">
            <span>引用：{matchPreviewText(quote.content).slice(0, 100)}</span>
            <button type="button" aria-label="取消引用" onClick={() => setQuoteByRoom(prev => omitMatchRoom(prev, activeProfile.id))}><X size={15} /></button>
          </div>}
          <Suspense fallback={null}><MatchComposer key={activeProfile.id} roomId={activeProfile.id} clean={cleanView} theme={globalSettings.theme} directorOpen={directorOpen} director={directors[activeProfile.id]??''} onDirectorOpen={()=>setDirectorOpen(x=>!x)} onDirector={text=>setDirectors(prev=>({...prev,[activeProfile.id]:text}))} formRef={composer} textareaRef={textareaRef} draft={draft} attached={!!attached}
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
              onStarters={() => { setPlayTab('scene');setGeneratorId(null); setShowStarters(true); }}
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
    <Suspense fallback={<p role="status" className="match-system">正在打开匹配大厅…</p>}><MatchLobbyView onBondChat={openMatch}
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
