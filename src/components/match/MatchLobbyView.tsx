import type {MatchDailyQuestsState,MatchQuestId} from '../../core/match/matchQuestState';
import React, { lazy,Suspense,useMemo,useState } from 'react';
import { Check, ChevronRight, Dices, Heart, MessageCircle, Moon, Pin, Search, Settings, ShieldOff, Shuffle, Sparkles, Sun, Trash2, X } from 'lucide-react';
import { MatchAvatar } from './MatchAvatar';
import { matchMessageSummary, matchPreviewText, timeLabel } from './MatchMessageMedia';
import { MATCH_AGE_BANDS, getMatchAffinityStage, matchTextIncludes, type MatchAgeFilter, type MatchGlobalSettings, type MatchMessage, type MatchRoom, type MatchRooms } from '../../core/match/matchRooms';
import {MATCH_ROOM_TAGS,normalizeMatchRoomTag,type MatchRoomTag} from '../../core/match/matchSocial';
import { MATCH_STYLES, getCombinedMatchProfiles, findMatchProfile, type MatchGroupFilter, type MatchProfile, type MatchStyle } from '../../core/match/matchProfiles';

type MatchMode = 'blind' | 'choose' | 'scene' | 'swipe';
const MatchDailyQuestsBar=lazy(()=>import('./MatchDailyQuestsBar').then(m=>({default:m.MatchDailyQuestsBar})));
const MatchBondWallModal=lazy(()=>import('./MatchBondWallModal').then(m=>({default:m.MatchBondWallModal})));
const MatchGlobalHistory=lazy(()=>import('./MatchGlobalHistory').then(m=>({default:m.MatchGlobalHistory})));
const MatchSwipeDeck=lazy(()=>import('./MatchSwipeDeck').then(m=>({default:m.MatchSwipeDeck})));
export type MatchFriendFilter = 'all' | 'favorites' | 'affinity' | 'unread';
interface Props {
  onQuestClaim(id:MatchQuestId,target:string):Promise<MatchDailyQuestsState>;
  onBondChat(profile:MatchProfile):void;
  onLocateHistory(profile:MatchProfile,id:string):void;
  onMoments():void;onGroups():void;onGlobalSettings():void;onMarkRead():void;
  swipeProfiles:readonly MatchProfile[];swipeReset():void;onSwipeChat(profile:MatchProfile):void;
  customProfiles:readonly MatchProfile[]; onlyNew:boolean; toggleOnlyNew():void; openCustom():void;
  daily?:MatchProfile; rotateDaily():void; returnProfile?:MatchProfile; onReturn():void; onSnooze():void;
  globalSettings: MatchGlobalSettings;
  lobbyJbEnabled: boolean;
  openPreset: () => void;
  toggleTheme: () => void;
  mode: MatchMode; setMode: (v: MatchMode) => void;
  group: MatchGroupFilter; setGroup: (v: MatchGroupFilter) => void;
  style: MatchStyle | '不限'; setStyle: (v: MatchStyle | '不限') => void;
  age: MatchAgeFilter; setAge: (v: MatchAgeFilter) => void;
  onlyFavorites: boolean; toggleOnlyFavorites: () => void;
  favoriteSet: ReadonlySet<string>; favoritesReady: boolean; favoritesNotice: string;
  toggleFavorite: (id: string) => void;
  ready: boolean;
  rooms: MatchRooms;
  drafts: Readonly<Record<string,string>>;
  pending: Readonly<Record<string, string | undefined>>;
  eligible: readonly MatchProfile[];
  visibleBatch: readonly MatchProfile[];
  roundFinished: boolean; roundRemaining: number;
  candidateSearch: string; setCandidateSearch: (v: string) => void;
  search: string; setSearch: (v: string) => void;
  friendFilter: MatchFriendFilter; setFriendFilter: (v: MatchFriendFilter) => void;
  resetRound: () => void; resetFilters: () => void;
  canBackBatch: boolean; previousBatch: () => void;
  togglePreference: () => void;
  match: () => void; openMatch: (profile: MatchProfile, starter?: boolean) => void;
  confirmLobbyDeleteId: string | null; setConfirmLobbyDeleteId: (v: string | null) => void;
  handleDeleteRoom: (id: string) => void;
  toggleRoomPin: (id: string) => void;
  cleanUntouchedRooms: () => void;
  toast: string; notice: string;
}
const MODES = [
  { id: 'blind', label: '盲盒匹配', icon: Dices },
  { id: 'choose', label: '挑一个聊', icon: Search },
  { id: 'scene', label: '场景开局', icon: Sparkles },
  { id: 'swipe', label: '滑一滑', icon: Heart },
] as const;

export const MatchLobbyView = React.memo(function MatchLobbyView({
  onQuestClaim,onBondChat,onLocateHistory,onMoments,onGroups,onGlobalSettings,onMarkRead,swipeProfiles,swipeReset,onSwipeChat,customProfiles,onlyNew,toggleOnlyNew,openCustom,daily,rotateDaily,returnProfile,onReturn,onSnooze,
  globalSettings, lobbyJbEnabled, openPreset, toggleTheme, mode, setMode, group, setGroup, style, setStyle, age, setAge, onlyFavorites, toggleOnlyFavorites, favoriteSet, favoritesReady, favoritesNotice, toggleFavorite, ready, rooms, drafts, pending, eligible, visibleBatch, roundFinished, roundRemaining, candidateSearch, setCandidateSearch, search, setSearch, friendFilter, setFriendFilter, resetRound, resetFilters, canBackBatch, previousBatch, togglePreference, match, openMatch, confirmLobbyDeleteId, setConfirmLobbyDeleteId, handleDeleteRoom, toggleRoomPin, cleanUntouchedRooms, toast, notice
}: Props) {
  const [bondWall,setBondWall]=useState(false);
  const [searchAll,setSearchAll]=useState(false),[overview,setOverview]=useState(false);
  const allProfiles=useMemo(()=>getCombinedMatchProfiles(customProfiles),[customProfiles]);
  const [tag,setTag]=useState<MatchRoomTag>();
  const friends = useMemo(() => Object.values(rooms)
    .map(room => ({
      room,
      profile: findMatchProfile(room.profileId,customProfiles),
      last: room.messages.at(-1),
    }))
    .filter((item): item is { room: MatchRoom; profile: MatchProfile; last: MatchMessage } => Boolean(item.profile && item.last))
    .filter(({ profile, last,room }) =>
      [profile.name,room.settings?.remarkName??"", profile.presentation ?? '', profile.style, matchMessageSummary(last)]
        .some(value => matchTextIncludes(value, search)),
    )
    .filter(({ profile,room }) => (friendFilter !== 'favorites' || favoriteSet.has(profile.id)) && (friendFilter !== 'unread' || room.unread) && (!tag||room.settings?.tag===tag))
    .sort((a, b) => Number(b.room.pinned) - Number(a.room.pinned)
      || (friendFilter === 'affinity' ? (b.room.affinity ?? 10) - (a.room.affinity ?? 10) : 0)
      || b.last.timestamp - a.last.timestamp), [rooms, search, friendFilter, favoriteSet,customProfiles,tag]);
  return (
    <section className="match-view match-lobby" data-theme={globalSettings.theme} aria-label="AI 匹配" data-allow-scroll="true">
      {bondWall&&<Suspense fallback={null}><MatchBondWallModal profiles={allProfiles} rooms={rooms} favorites={favoriteSet} theme={globalSettings.theme} onClose={()=>setBondWall(false)} onOpen={p=>{setBondWall(false);onBondChat(p);}}/></Suspense>}
      <div className="match-inner">
        {ready&&<Suspense fallback={null}><MatchDailyQuestsBar profiles={allProfiles} rooms={rooms} onClaim={onQuestClaim}/></Suspense>}
        {daily && <section className="match-round2-feature"><MatchAvatar profile={daily} /><div><strong>今日缘分 · {daily.name}</strong><small>{daily.scene}</small></div><div className="match-discovery-actions"><button type="button" onClick={()=>openMatch(daily)}>查看资料 / 打招呼</button><button type="button" onClick={rotateDaily}>换一位</button></div></section>}
        {returnProfile && <section className="match-round2-feature"><MatchAvatar profile={returnProfile}/><div><strong>💌 TA 好像有话想对你说</strong><small>{returnProfile.name}</small></div><div className="match-discovery-actions"><button type="button" onClick={onReturn}>回访</button><button type="button" onClick={onSnooze}>今日忽略</button></div></section>}
        <section className="match-hero" aria-labelledby="match-title">
          <header>
            <div><p>仅匹配成人 AI 角色</p><h1 id="match-title">想和谁聊？</h1></div>
            <div className="match-hero-actions">
              <button type="button" className="match-hero-pill" onClick={()=>setBondWall(true)}>缘分墙</button>
              <button type="button" className="match-hero-pill" onClick={onMoments}>动态</button>
              <button type="button" className="match-hero-pill" onClick={onGroups}>3 人小群</button>
              <button type="button" className="match-hero-icon-btn" aria-label="全局匹配设置" onClick={onGlobalSettings}><Settings size={17}/></button>
              <button
                type="button"
                className={`match-hero-pill${lobbyJbEnabled ? ' is-on' : ''}`}
                aria-label="破甲预设"
                onClick={openPreset}
              >
                <ShieldOff size={14} />
                <span>{lobbyJbEnabled ? '破甲开' : '破甲'}</span>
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
          <div className="match-discovery-actions match-chip-strip" aria-label="角色组">{(["不限","男","女","伪娘"] as const).map(g=><button type="button" key={g} aria-pressed={group===g} onClick={()=>{setGroup(g);resetRound();}}>{g==="不限"?"不限性别":g}</button>)}</div>
          <div className="match-discovery-actions match-chip-strip" aria-label="聊天风格">{(["不限",...MATCH_STYLES] as const).map(g=><button type="button" key={g} aria-pressed={style===g} onClick={()=>{setStyle(g);resetRound();}}>{g==="不限"?"不限风格":g}</button>)}</div>
          <div className="match-filters">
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
                onClick={() => { toggleOnlyFavorites(); resetRound(); }}
              >
                <Heart size={14} fill={onlyFavorites ? 'currentColor' : 'none'} /> 只看收藏 <small>{favoriteSet.size}</small>
              </button>
            </div>
          </div>
          {mode !== 'blind' && (
            <label className="match-candidate-search">
              搜索角色
              <input
                type="search"
                placeholder="昵称、场景、语气或风格"
                value={candidateSearch}
                onChange={event => { setCandidateSearch(event.target.value); resetRound(); }}
              />
            </label>
          )}
          <div className="match-discovery-actions">
            {mode !== 'blind' && mode !== 'swipe' && !candidateSearch.trim() && <button type="button" disabled={!canBackBatch} onClick={previousBatch}>上一批</button>}
            <button type="button" onClick={openCustom} disabled={!ready}>＋ 捏一个匹配对象</button>
            <button type="button" onClick={toggleOnlyNew} aria-pressed={onlyNew}>仅看未聊过</button>
            <button type="button" onClick={resetFilters}>重置筛选</button>
            <button type="button" aria-pressed={globalSettings.preferFavorites} onClick={togglePreference}>偏好优先</button>
          </div>
          {(mode!=="swipe"||candidateSearch.trim())&&<button className="match-primary" type="button" disabled={!ready || (!eligible.length && !(mode !== 'blind' && candidateSearch.trim()))} onClick={() => {
            if (mode !== 'blind' && candidateSearch.trim()) { setCandidateSearch(''); resetRound(); }
            else match();
          }}>
            <Shuffle size={17} />
            {mode !== 'blind' && candidateSearch.trim() ? '清空搜索' : roundFinished ? '再看一轮' : mode === 'blind' ? '随机匹配' : visibleBatch.length ? '换一批 AI' : mode === 'scene' ? '挑一个开场' : '查看候选 AI'}
          </button>}
          {eligible.length ? (
            <p className="match-filter-empty" role="status">符合条件 {eligible.length} 位{!(mode !== 'blind' && candidateSearch.trim()) && ' · 本轮还有 ' + roundRemaining + ' 位没看'}</p>
          ) : (
            <p className="match-filter-empty" role="status">
              {onlyFavorites
                ? '此筛选下没有收藏，试试取消「只看收藏」。'
                : mode !== 'blind' && candidateSearch.trim()
                  ? '没有找到符合筛选条件的角色。'
                  : '这个组合暂无角色，试试换一个筛选条件。'}
            </p>
          )}
          {favoritesNotice && <p className="match-filter-empty" role="status">{favoritesNotice}</p>}
        </section>

        {mode==="swipe"&&ready&&<Suspense fallback={<p role="status">正在打开卡片组…</p>}><MatchSwipeDeck profiles={swipeProfiles} favorites={favoriteSet} onFavorite={toggleFavorite} onReset={swipeReset} onChat={onSwipeChat}/></Suspense>}
        {mode!=="swipe"&&visibleBatch.length > 0 && (
          <section className="match-candidates">
            <h2>{mode === 'scene' ? '挑一个场景' : '候选 AI'}</h2>
            {visibleBatch.map(profile => (
              <div className="match-candidate-item" key={profile.id}>
                <button className="match-row" type="button" onClick={() => openMatch(profile, mode === 'scene')}>
                  <MatchAvatar profile={profile} />
                  <span className="match-row-content">
                    <strong>{profile.name} <small>{profile.presentation ?? profile.gender} · {profile.age} · {profile.style}</small></strong>
                    <span>{matchPreviewText(mode === 'scene' ? profile.scene + ' · ' + profile.opener : profile.opener)}</span>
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
            <button type="button" className="match-btn-ghost" aria-expanded={overview} onClick={()=>setOverview(v=>!v)}>我的匹配总览</button>
            <span>{Object.keys(rooms).length} 位</span>
          </div>
          {Object.keys(rooms).length > 0 && (<>
            <div className="match-discovery-actions" aria-label="搜索范围"><button type="button" aria-pressed={!searchAll} onClick={()=>setSearchAll(false)}>搜好友</button><button type="button" aria-pressed={searchAll} onClick={()=>setSearchAll(true)}>搜全部聊天</button></div>
            <div className="match-friend-search">
              <Search size={17} aria-hidden="true" />
              <input
                type="search"
                aria-label={searchAll?"搜全部聊天":"搜索好友会话"}
                placeholder={searchAll?"搜正文，可输入多个词":"搜索名字或最后一句"}
                value={search}
                onChange={event => setSearch(event.target.value)}
              />
              {search && <button type="button" aria-label="清空搜索" onClick={() => setSearch('')}><X size={16} /></button>}
            </div>
          </>)}
          {(overview||searchAll)&&<Suspense fallback={null}><MatchGlobalHistory rooms={rooms} profiles={allProfiles} query={search} showSearch={searchAll} overview={overview} onLocate={onLocateHistory}/></Suspense>}
          {!searchAll && Object.keys(rooms).length > 0 && <div className="match-discovery-actions">
            {([['all','全部'],['favorites','收藏'],['unread','未读'],['affinity','按亲密度']] as const).map(([key,label]) =>
              <button type="button" key={key} aria-pressed={friendFilter === key} onClick={() => setFriendFilter(key)}>{label}</button>)}
            {Object.values(rooms).some(r=>r.unread)&&<button type="button" onClick={onMarkRead}>全部标为已读</button>}
            <label className="match-tag-filter">标签<select value={tag??""} onChange={e=>setTag(normalizeMatchRoomTag(e.target.value))}><option value="">全部标签</option>{Object.entries(MATCH_ROOM_TAGS).map(([id,label])=><option key={id} value={id}>{label}</option>)}</select></label>
            {Object.keys(rooms).length > 0 && <button type="button" onClick={cleanUntouchedRooms}>清理未聊会话</button>}
          </div>}
          {searchAll ? null : friends.length ? (
            <div className="match-friend-list">
              {friends.map(({ room, profile, last }) => (
                <div className="match-friend-row-wrap" key={profile.id}>
                  <button className="match-row" type="button" onClick={() => openMatch(profile)}>
                    <MatchAvatar profile={profile} />
                    <span className="match-row-content">
                      <strong>
                        {room.settings?.remarkName||profile.name}
                        {room.settings?.tag&&<small>{MATCH_ROOM_TAGS[room.settings.tag]}</small>}
                        {profile.presentation && <small>{profile.presentation}</small>}
                        {room.pinned && <Pin size={13} aria-label="已置顶" />}
                      </strong>
                      <span>{pending[profile.id] === 'pending' ? '正在输入…' : drafts[profile.id]?.trim() ? '[草稿] ' + drafts[profile.id] : matchMessageSummary(last)}</span>
                      <small className="match-friend-affinity">{room.settings?.remarkName?profile.name+" · ":""}{getMatchAffinityStage(room.affinity).label}</small>
                    </span>
                    {room.unread && <i className="match-unread-dot" aria-label="未读回复" />}
                    <time dateTime={new Date(last.timestamp).toISOString()}>{timeLabel(last.timestamp)}</time>
                  </button>
                  <button type="button" className="match-icon" aria-label={room.pinned ? '取消置顶' : '置顶'} aria-pressed={room.pinned} onClick={() => toggleRoomPin(profile.id)}><Pin size={15} /></button>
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
              <p>{!ready ? '正在读取会话…' : search ? '没有找到好友会话' : friendFilter==='unread'?'没有未读消息':tag?'这个标签下没有会话':friendFilter==='favorites' && Object.keys(rooms).length ? '还没有收藏的好友，在聊天资料或列表点星标即可收藏' : '匹配后，好友和会话会出现在这里'}</p>
            </div>
          )}
          {(toast || notice) && <p className="match-system" role="status">{toast || notice}</p>}
        </section>
      </div>

    </section>
  );
});
