import type {MatchRecap} from '../../core/match/matchRecapModel';
const MatchVoiceTuning=React.lazy(()=>import('./MatchVoiceTuning').then(m=>({default:m.MatchVoiceTuning})));
import { exportTextFileWithResult } from '../../core/ui/exportFile';
import React, { useEffect, useRef, useState } from 'react';
import {
  BookMarked,
  Brain,
  Cpu,
  Download,
  ExternalLink,
  Heart,
  Loader2,
  Moon,
  Pin,
  Plus,
  RotateCcw,
  ShieldAlert,
  ShieldOff,
  Sparkles,
  Sun,
  Trash2,
  UserRound,
  Volume2,
  X,
  Zap,
} from 'lucide-react';
import type { TTSEngineType } from '../../types';
import { MatchModal } from './MatchModal';
import type { MatchProfile } from '../../core/match/matchProfiles';
import {
  formatMatchTranscriptExport,
  MAX_ROOM_MEMORIES,
  MATCH_HISTORY_LIMITS,
  matchTextCount,
  matchSummaryDueAt, MATCH_MILESTONE_NAMES, MATCH_WALLPAPERS, MATCH_IMAGE_ACCEPT,
  type MatchHistoryLimit,
  getMatchAffinityStage,
  type MatchGlobalSettings,
  type MatchRoom,
  type MatchRoomMemoryItem,
  type MatchRoomSettings,
} from '../../core/match/matchRooms';
import type { TavernConnectionProfile } from '../../core/tavern/tavernConnectionProfiles';
import { getTavernTtsVoiceOptions } from '../../core/tavern/tavernVoice';
import type {MatchPromiseAction} from '../../core/match/matchSocial';
import type {LLMConfig} from '../../types';
import type {MatchSecretEntry} from '../../core/match/matchSecrets';
import {MatchRoomExtras,type MatchAmbientControls} from './MatchRoomExtras';
const MatchRoomTransferSection=React.lazy(()=>import('./MatchRoomTransferSection').then(m=>({default:m.MatchRoomTransferSection})));
import type {MatchBranchAction} from './MatchBranchesPanel';
import { MatchAvatar } from './MatchAvatar';

export type MatchDrawerTab = 'profile' | 'memory' | 'model';

export interface MatchProfileDrawerProps {
  initialTab?: MatchDrawerTab;
  profile: MatchProfile;
  room: MatchRoom;
  isFavorite: boolean;
  favoritesReady: boolean;
  globalSettings: MatchGlobalSettings;
  connectionProfiles: readonly TavernConnectionProfile[];
  jailbreakEnabled: boolean;
  jailbreakPresetName: string;
  ttsEngine: TTSEngineType;
  emergencyLocked: boolean;
  summarizingMemory: boolean;
  exportingToTavern: boolean;
  exportedToTavern: boolean;
  onClose: () => void;
  onToggleFavorite: () => void;
  onTogglePin: () => void;
  onUpdateRoomSettings: (patch: Partial<MatchRoomSettings>) => void;
  onUpdateGlobalSettings: (patch: Partial<MatchGlobalSettings>) => void;
  onAddMemory: (text: string) => void;
  onRemoveMemory: (memoryId: string) => void;
  onEditMemory: (memoryId: string, text: string) => void;
  onQuotes:()=>void;
  ambient:MatchAmbientControls;
  onBranch:(action:MatchBranchAction)=>Promise<void>;
  branchBusy:boolean;
  config:LLMConfig;onPromise(action:MatchPromiseAction):Promise<void>;openLetters():void;onSecret(entry:MatchSecretEntry,signal:AbortSignal,original:MatchRoom):Promise<void>;onImportRoom(room:MatchRoom,original:MatchRoom):Promise<void>;
  onRecap(recap:MatchRecap,original:MatchRoom,signal:AbortSignal):Promise<void>;
  wallpaperPreview?:string;
  onWallpaper:(file:File)=>Promise<void>;
  onPreviewAvatar: () => void;
  runtimeLabel: string;
  onSummarizeMemory: () => void;
  onOpenJailbreakModal: () => void;
  onResetRoom: (keepMemories: boolean) => void;
  onDeleteRoom: () => void;
  onExportToTavern: () => void;
  onJumpToTavern: () => void;
}

export const MatchProfileDrawer: React.FC<MatchProfileDrawerProps> = ({
  initialTab = 'profile',
  profile,
  room,
  isFavorite,
  favoritesReady,
  globalSettings,
  connectionProfiles,
  jailbreakEnabled,
  jailbreakPresetName,
  ttsEngine,
  emergencyLocked,
  summarizingMemory,
  exportingToTavern,
  exportedToTavern,
  onClose,
  onToggleFavorite,
  onTogglePin,
  onUpdateRoomSettings,
  onUpdateGlobalSettings,
  onAddMemory,
  onRemoveMemory,
  onEditMemory,
  onPreviewAvatar, onQuotes, onWallpaper, wallpaperPreview, ambient,onBranch,branchBusy,config,onPromise,openLetters,onSecret,onImportRoom,onRecap,
  runtimeLabel,
  onSummarizeMemory,
  onOpenJailbreakModal,
  onResetRoom,
  onDeleteRoom,
  onExportToTavern,
  onJumpToTavern,
}) => {
  const [tab, setTab] = useState<MatchDrawerTab>(initialTab);
  const [newMemoryText, setNewMemoryText] = useState('');
  const [confirmReset, setConfirmReset] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [dim,setDim]=useState(room.settings?.wallpaperDim??.35);
  const dimTask=useRef<number|undefined>(undefined);
  const dimPatch=useRef(onUpdateRoomSettings); dimPatch.current=onUpdateRoomSettings;
  const pendingDim=useRef<number|undefined>(undefined);
  const flushDim=()=>{window.clearTimeout(dimTask.current);dimTask.current=undefined;const value=pendingDim.current;pendingDim.current=undefined;if(value!==undefined)dimPatch.current({wallpaperDim:value});};
  useEffect(()=>()=>flushDim(),[room.profileId]);
  const [exportNotice, setExportNotice] = useState('');
  const roomSettings = room.settings || {};
  const sourceFields = {
    userCallName: roomSettings.userCallName ?? '',
    userProfile: roomSettings.userProfile ?? '',
    customSceneNote: roomSettings.customSceneNote ?? '',
    globalCallName: globalSettings.userCallName,
    globalUserProfile: globalSettings.userProfile,
  };
  type Field = keyof typeof sourceFields;
  const [fields, setFields] = useState(sourceFields);
  const [editingMemory, setEditingMemory] = useState<{id: string; text: string} | null>(null);
  const pending = useRef<Partial<Record<Field, string>>>({});
  const timer = useRef<ReturnType<typeof setTimeout>>();
  const commitRef = useRef({ onUpdateRoomSettings, onUpdateGlobalSettings });
  commitRef.current = { onUpdateRoomSettings, onUpdateGlobalSettings };
  const flush = () => {
    clearTimeout(timer.current);
    const { globalCallName, globalUserProfile, ...roomPatch } = pending.current;
    pending.current = {};
    if (Object.keys(roomPatch).length) commitRef.current.onUpdateRoomSettings(roomPatch);
    if (globalCallName !== undefined || globalUserProfile !== undefined) commitRef.current.onUpdateGlobalSettings({
      ...(globalCallName !== undefined ? { userCallName: globalCallName } : {}),
      ...(globalUserProfile !== undefined ? { userProfile: globalUserProfile } : {}),
    });
  };
  const changeField = (key: Field, text: string) => {
    pending.current[key] = text;
    setFields(previous => ({ ...previous, [key]: text }));
    clearTimeout(timer.current);
    timer.current = setTimeout(flush, 300);
  };
  const blurField = (key: Field) => {
    flush();
    setFields(previous => ({ ...previous, [key]: previous[key].trim() }));
  };
  useEffect(() => () => flush(), []);
  const close = () => { flush(); onClose(); };
  const affinity = getMatchAffinityStage(room.affinity);
  const memories: readonly MatchRoomMemoryItem[] = room.memories || [];
  const voiceOptions = getTavernTtsVoiceOptions(ttsEngine);

  const handleExportTxt = async () => {
    setExportNotice('');
    try {
      const name = profile.name.replace(/[\\/:*?"<>|\u0000-\u001f]/g, '_');
      const result = await exportTextFileWithResult('匹配聊天_' + name + '.txt', formatMatchTranscriptExport(profile, room));
      if (result !== 'cancelled') setExportNotice(result === 'shared' ? '已分享聊天记录。' : '已开始下载聊天记录。');
    } catch { setExportNotice('导出失败，请稍后重试。'); }
  };

  const handleAddMemorySubmit = (event: React.FormEvent) => {
    event.preventDefault();
    const trimmed = newMemoryText.trim();
    if (!trimmed) return;
    onAddMemory(trimmed);
    setNewMemoryText('');
  };

  return (
    <MatchModal className="match-drawer" labelledBy="match-drawer-title" theme={globalSettings.theme} onClose={close}>
      <header className="match-drawer-head">
        <div>
          <h2 id="match-drawer-title">角色与聊天设定</h2>
          <span>{profile.name} · {profile.presentation ?? profile.gender} · {profile.age} 岁</span>
        </div>
        <button type="button" className="match-icon" aria-label="关闭设定面板" onClick={close}>
          <X size={20} />
        </button>
      </header>

      <nav className="match-drawer-tabs" aria-label="设定分类">
        <button type="button" aria-pressed={tab === 'profile'} onClick={() => setTab('profile')}>
          <UserRound size={14} aria-hidden="true" /> 角色与关系
        </button>
        <button type="button" aria-pressed={tab === 'memory'} onClick={() => setTab('memory')}>
          <Brain size={14} aria-hidden="true" /> 身份与记忆
        </button>
        <button type="button" aria-pressed={tab === 'model'} onClick={() => setTab('model')}>
          <Cpu size={14} aria-hidden="true" /> 破甲与体验
        </button>
      </nav>

      <div className="match-drawer-body" data-allow-scroll="true">
        {tab === 'profile' && (
          <div className="match-drawer-section">
            <div className="match-profile-card">
              <button type="button" className="match-avatar-preview" aria-label="查看高清头像" onClick={onPreviewAvatar}><MatchAvatar profile={profile} size="lg" /></button>
              <div className="match-profile-card-info">
                <strong>
                  {profile.name}
                  <span className="match-badge">{profile.style}</span>
                  {profile.presentation && <span className="match-badge">{profile.presentation}</span>}
                </strong>
                <small>{profile.gender}组 · {profile.age} 岁 · 场景：{profile.scene}</small>
                <p>{profile.voice}</p>
              </div>
            </div>

            <div className="match-affinity-box">
              <div className="match-affinity-head">
                <span><Sparkles size={13} aria-hidden="true" /> 关系亲密度</span>
                <strong>{affinity.label} ({affinity.score}/100)</strong>
              </div>
              <div className="match-affinity-track" aria-hidden="true">
                <div className="match-affinity-fill" style={{ width: `${affinity.score}%` }} />
              </div>
            </div>

            <div className="match-quick-row">
              <button
                type="button"
                className="match-action-chip"
                aria-pressed={isFavorite}
                disabled={!favoritesReady}
                onClick={onToggleFavorite}
              >
                <Heart size={15} fill={isFavorite ? 'currentColor' : 'none'} />
                {isFavorite ? '已收藏角色' : '收藏角色'}
              </button>
              <button
                type="button"
                className="match-action-chip"
                aria-pressed={room.pinned}
                onClick={onTogglePin}
              >
                <Pin size={15} />
                {room.pinned ? '已置顶会话' : '置顶会话'}
              </button>
            </div>

            <div className="match-setting-card">
              <h3><BookMarked size={14} aria-hidden="true" /> 跨模块联动与备份</h3>
              <React.Suspense fallback={null}><MatchRoomTransferSection key={profile.id} profile={profile} room={room} onImport={onImportRoom} busy={branchBusy}/></React.Suspense>
              <p className="match-setting-hint">
                聊得特别合拍？一键把 TA 的头像、人设、记忆和当前聊天记录转存为酒馆正式角色卡，解锁世界书、VN 舞台与多分支。
              </p>
              <div className="match-btn-stack">
                <button
                  type="button"
                  className="match-btn-primary"
                  disabled={exportingToTavern}
                  onClick={onExportToTavern}
                >
                  {exportingToTavern ? <Loader2 size={15} className="animate-spin" /> : <BookMarked size={15} />}
                  {exportedToTavern ? '已更新到酒馆角色库' : '一键转为酒馆角色卡'}
                </button>
                {exportedToTavern && (
                  <button type="button" className="match-btn-accent" onClick={onJumpToTavern}>
                    <ExternalLink size={15} /> 前往酒馆继续聊
                  </button>
                )}
                <button type="button" className="match-btn-ghost" onClick={() => void handleExportTxt()}>
                  <Download size={15} /> 导出聊天记录 (.txt)
                </button>
              </div>
              <div className="match-discovery-actions"><button type="button" onClick={onQuotes}>⭐ 心动金句</button><button type="button" onClick={async()=>{setExportNotice('');try{const r=await (await import('./matchExports')).exportMatchBook(profile.name,room,globalSettings.userCallName);if(r!=='cancelled')setExportNotice(r==='shared'?'已分享故事书。':'已开始下载故事书。');}catch{setExportNotice('故事书导出失败。');}}}>📖 导出离线 HTML 故事书</button></div>
              <section className="match-round2-feature match-wallpaper-options"><div className="match-wallpaper-preview" aria-label="壁纸预览" data-wallpaper={room.settings?.wallpaperPreset??"default"} style={{"--match-bg-dim":dim,"--match-wallpaper":room.settings?.wallpaperPreset==="custom"&&wallpaperPreview?"url("+wallpaperPreview+")":undefined} as React.CSSProperties}/><label className="match-field">房间壁纸<select value={room.settings?.wallpaperPreset??'default'} onChange={e=>{const w=MATCH_WALLPAPERS.find(p=>p===e.target.value);if(w&&w!=='custom')onUpdateRoomSettings({wallpaperPreset:w,wallpaperImageId:undefined});}}>{MATCH_WALLPAPERS.filter(p=>p!=='custom'||room.settings?.wallpaperPreset==='custom').map((p,i)=><option value={p} key={p}>{['默认','玫瑰','午夜','雨天','落日','本地图'][i]}</option>)}</select></label>
              <label className="match-field">暗度 {Math.round((dim)*100)}%<input type="range" min=".15" max=".75" step=".01" value={dim} onPointerUp={flushDim} onBlur={flushDim} onChange={e=>{const next=e.target.valueAsNumber;setDim(next);pendingDim.current=next;window.clearTimeout(dimTask.current);dimTask.current=window.setTimeout(flushDim,200);}}/></label>
              <label className="match-field">上传本地壁纸<input type="file" accept={MATCH_IMAGE_ACCEPT} onChange={e=>{const file=e.target.files?.[0];e.target.value='';if(file)void onWallpaper(file).catch(()=>setExportNotice('壁纸无法保存，原设置未改变。'));}}/></label></section>
              <button type="button" className="match-btn-ghost" onClick={()=>onUpdateGlobalSettings({theme:globalSettings.theme==="dark"?"light":"dark"})}>{globalSettings.theme==="dark"?"切换日间模式":"切换护眼夜间模式"}</button>
              <MatchRoomExtras onRecap={onRecap} onSecret={onSecret} config={config} onPromise={onPromise} openLetters={openLetters} profile={profile} room={room} globalSettings={globalSettings} update={onUpdateRoomSettings} updateGlobal={onUpdateGlobalSettings} ambient={ambient} onBranch={onBranch} branchBusy={branchBusy}/>
              {exportNotice && <p className="match-inline-status" role="status">{exportNotice}</p>}
            </div>

            <div className="match-setting-card match-danger-card">
              <h3>会话清理</h3>
              {!confirmReset ? (
                <button
                  type="button"
                  className="match-btn-ghost"
                  onClick={() => { setConfirmReset(true); setConfirmDelete(false); }}
                >
                  <RotateCcw size={14} /> 清空当前记录重新开局
                </button>
              ) : (
                <div className="match-confirm-box">
                  <p>确认清空与 {profile.name} 的全部消息并回到开场白？</p>
                  <div className="match-confirm-actions">
                    <button type="button" onClick={() => setConfirmReset(false)}>取消</button>
                    <button type="button" className="match-btn-accent" onClick={() => { setConfirmReset(false); onResetRoom(true); }}>
                      清空但留记忆
                    </button>
                    <button type="button" className="match-btn-danger" onClick={() => { setConfirmReset(false); onResetRoom(false); }}>
                      彻底重开
                    </button>
                  </div>
                </div>
              )}

              {!confirmDelete ? (
                <button
                  type="button"
                  className="match-btn-danger-outline"
                  onClick={() => { setConfirmDelete(true); setConfirmReset(false); }}
                >
                  <Trash2 size={14} /> 删除好友与会话
                </button>
              ) : (
                <div className="match-confirm-box">
                  <p>确认从 AI 好友列表中删除 {profile.name} 及其本地图片？之后仍可在匹配大厅重新偶遇。</p>
                  <div className="match-confirm-actions">
                    <button type="button" onClick={() => setConfirmDelete(false)}>取消</button>
                    <button type="button" className="match-btn-danger" onClick={() => { setConfirmDelete(false); onDeleteRoom(); }}>
                      确认删除
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>
        )}

        {tab === 'memory' && (
          <div className="match-drawer-section">
            <div className="match-setting-card">
              <h3>我的称呼与身份（防 AI 叫错称呼）</h3>
              <label className="match-field">
                <span>希望 {profile.name} 怎么叫你（仅本会话）</span>
                <input
                  type="text"
                  maxLength={40}
                  value={fields.userCallName}
                  placeholder={globalSettings.userCallName ? `留空则沿用全局「${globalSettings.userCallName}」` : '例如：阿杰 / 宝宝 / 老板'}
                  onChange={(event) => changeField('userCallName', event.target.value)} onBlur={() => blurField('userCallName')}
                />
              </label>
              <label className="match-field">
                <span>全局默认称呼（对所有匹配生效）</span>
                <input
                  type="text"
                  maxLength={40}
                  value={fields.globalCallName}
                  placeholder="例如：你的昵称"
                  onChange={(event) => changeField('globalCallName', event.target.value)} onBlur={() => blurField('globalCallName')}
                />
              </label>
              <label className="match-field">
                <span>给 {profile.name} 的专属自我介绍（可选）</span>
                <textarea
                  rows={2}
                  maxLength={600}
                  value={fields.userProfile}
                  placeholder="例如：我是个夜猫子设计师，喜欢直来直去的沟通风格。"
                  onChange={(event) => changeField('userProfile', event.target.value)} onBlur={() => blurField('userProfile')}
                />
              </label>
              <label className="match-field">
                <span>全局默认：我的身份简介（本会话留空时使用）</span>
                <textarea rows={2} maxLength={600} value={fields.globalUserProfile}
                  onChange={event => changeField('globalUserProfile', event.target.value)} onBlur={() => blurField('globalUserProfile')} />
              </label>
              <label className="match-toggle-row">
                <div>
                  <strong>同步酒馆玩家身份设定</strong>
                  <small>自动附带你在酒馆里配置好的玩家 Persona 与已启用预设</small>
                </div>
                <input
                  type="checkbox"
                  checked={globalSettings.useTavernPersona}
                  onChange={(event) => onUpdateGlobalSettings({ useTavernPersona: event.target.checked })}
                />
              </label>
            </div>

            <div className="match-setting-card">
              <h3>临时场景 / 关系备注</h3>
              <label className="match-field">
                <span>实时生效，随时调整氛围、关系阶段或聊天边界</span>
                <textarea
                  rows={3}
                  maxLength={600}
                  value={fields.customSceneNote}
                  placeholder="例如：我们已经网聊了一周，今晚都在失眠，彼此都很坦诚。"
                  onChange={(event) => changeField('customSceneNote', event.target.value)} onBlur={() => blurField('customSceneNote')}
                />
              </label>
            </div>

            <div className="match-setting-card">
              <div className="match-card-head-row">
                <h3>长期记忆本 ({memories.length}/{MAX_ROOM_MEMORIES})</h3>
                <button
                  type="button"
                  className="match-mini-btn"
                  disabled={summarizingMemory || room.messages.length < 3}
                  onClick={onSummarizeMemory}
                >
                  {summarizingMemory ? <Loader2 size={13} className="animate-spin" /> : <Sparkles size={13} />}
                  {summarizingMemory ? '提炼中…' : 'AI 自动总结'}
                </button>
              </div>
              <p className="match-setting-hint">
                记忆会随对话带给 {profile.name}。距下次自动总结还需 {Math.max(0, matchSummaryDueAt(room) - matchTextCount(room))} 条文字消息。
              </p>

              <form className="match-memory-add" onSubmit={handleAddMemorySubmit}>
                <input
                  type="text"
                  maxLength={300}
                  value={newMemoryText}
                  placeholder="手动记一条希望 TA 记住的事…"
                  onChange={(event) => setNewMemoryText(event.target.value)}
                />
                <button type="submit" disabled={!newMemoryText.trim()} aria-label="添加记忆">
                  <Plus size={16} />
                </button>
              </form>

              {memories.length === 0 ? (
                <p className="match-empty-mini">还没有长期记忆，聊几轮后可以点「AI 自动总结」或手动添加。</p>
              ) : (
                <ul className="match-memory-list">
                  {memories.map((item) => (
                    <li key={item.id}>
                      <span className={`match-mem-tag match-mem-tag-${item.source}`}>
                        {item.source === 'manual' ? '手动' : '自动'}
                      </span>
                      {editingMemory?.id === item.id ? (
                        <form className="match-memory-edit" onSubmit={event => {
                          event.preventDefault();
                          if (!editingMemory.text.trim()) return;
                          onEditMemory(item.id, editingMemory.text);
                          setEditingMemory(null);
                        }}>
                          <input maxLength={300} value={editingMemory.text} aria-label="编辑记忆" onChange={event => setEditingMemory({ id: item.id, text: event.target.value })} />
                          <button type="submit" disabled={!editingMemory.text.trim()}>保存</button>
                          <button type="button" onClick={() => setEditingMemory(null)}>取消</button>
                        </form>
                      ) : <button type="button" className="match-memory-text" onClick={() => setEditingMemory({ id: item.id, text: item.text })} title="点击编辑">{item.text}</button>}
                      <button
                        type="button"
                        aria-label="删除这条记忆"
                        onClick={() => onRemoveMemory(item.id)}
                      >
                        <X size={14} />
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        )}

        {tab === 'model' && (
          <div className="match-drawer-section">
            <div className="match-setting-card">
              <div className="match-card-head-row">
                <h3><ShieldOff size={14} aria-hidden="true" /> 破甲 / 预设提示词编排</h3>
                <span className={`match-status-pill${jailbreakEnabled ? ' is-on' : ''}`}>
                  {jailbreakEnabled ? `已生效 · ${jailbreakPresetName}` : '未开启'}
                </span>
              </div>
              <p className="match-setting-hint">
                与酒馆共享全套破甲预设（支持 SillyTavern JSON 导入、@D 深度注入、Prefill 预填、5 档后处理与思考标签剥离）。
              </p>
              <div className="match-grid-2">
                <label className="match-field">
                  <span>本会话破甲模式</span>
                  <select
                    value={roomSettings.jailbreakMode ?? 'inherit'}
                    onChange={(event) => {
                      const val = event.target.value;
                      onUpdateRoomSettings({
                        jailbreakMode: val === 'on' || val === 'off' ? val : undefined,
                      });
                    }}
                  >
                    <option value="inherit">跟随匹配全局</option>
                    <option value="on">本会话强制启用</option>
                    <option value="off">本会话关闭</option>
                  </select>
                </label>
                <label className="match-field">
                  <span>匹配全局破甲策略</span>
                  <select
                    value={globalSettings.jailbreakMode}
                    onChange={(event) => onUpdateGlobalSettings({
                      jailbreakMode: event.target.value as MatchGlobalSettings['jailbreakMode'],
                    })}
                  >
                    <option value="sync">跟随破甲总开关（推荐）</option>
                    <option value="on">匹配始终启用当前预设</option>
                    <option value="off">匹配全局关闭破甲</option>
                  </select>
                </label>
              </div>
              <button type="button" className="match-btn-primary" onClick={onOpenJailbreakModal}>
                <ShieldOff size={15} /> 打开破甲预设编辑器 / 切换方案
              </button>
            </div>

            <div className="match-setting-card">
              <h3>独立模型连接通道</h3>
              <p className="match-setting-hint">当前：{runtimeLabel}</p>
              <p className="match-setting-hint">
                可直接复用你在酒馆里配置好的任意 API 连接方案（支持 Claude / Gemini / OpenAI 原生协议与抗复读采样参数）。
              </p>
              <label className="match-field">
                <span>本会话专用通道</span>
                <select
                  value={roomSettings.connectionProfileId ?? ''}
                  onChange={(event) => onUpdateRoomSettings({ connectionProfileId: event.target.value || undefined })}
                >
                  <option value="">跟随匹配全局通道</option>
                  <option value="tavern">使用酒馆当前通道</option>
                  {connectionProfiles.map((cp) => (
                    <option key={cp.id} value={cp.id}>{cp.name} ({cp.model})</option>
                  ))}
                </select>
              </label>
              <label className="match-field">
                <span>匹配全局默认通道</span>
                <select
                  value={globalSettings.connectionProfileId}
                  onChange={(event) => onUpdateGlobalSettings({ connectionProfileId: event.target.value })}
                >
                  <option value="">系统默认文字模型</option>
                  <option value="tavern">酒馆当前文字模型</option>
                  {connectionProfiles.map((cp) => (
                    <option key={cp.id} value={cp.id}>{cp.name} ({cp.model})</option>
                  ))}
                </select>
              </label>
            </div>

            <div className="match-setting-card">
              <h3>对话风格、语音与界面</h3>
              <div className="match-grid-2">
                <label className="match-field"><span>上下文消息数</span>
                  <select value={globalSettings.historyMessages} onChange={event => onUpdateGlobalSettings({ historyMessages: Number(event.target.value) as MatchHistoryLimit })}>
                    {MATCH_HISTORY_LIMITS.map(n => <option key={n} value={n}>{n} 条</option>)}
                  </select>
                </label>
                <label className="match-field"><span>聊天字号</span>
                  <select value={globalSettings.fontSize} onChange={event => onUpdateGlobalSettings({ fontSize: event.target.value as MatchGlobalSettings['fontSize'] })}>
                    <option value="small">小</option><option value="normal">标准</option><option value="large">大</option>
                  </select>
                </label>
              </div>
              <div className="match-grid-2">
                <label className="match-field">
                  <span>本会话文风</span>
                  <select
                    value={roomSettings.narrativeStyle ?? 'inherit'}
                    onChange={(event) => {
                      const v = event.target.value;
                      onUpdateRoomSettings({
                        narrativeStyle: v === 'chat' || v === 'immersive' ? v : undefined,
                      });
                    }}
                  >
                    <option value="inherit">跟随全局（{globalSettings.narrativeStyle === 'immersive' ? '沉浸动作' : '私聊口语'}）</option>
                    <option value="chat">纯私聊口语风</option>
                    <option value="immersive">沉浸动作描写风</option>
                  </select>
                </label>
                <label className="match-field">
                  <span>多气泡分段连发</span>
                  <select
                    value={roomSettings.splitMultiBubbles ?? 'inherit'}
                    onChange={(event) => {
                      const v = event.target.value;
                      onUpdateRoomSettings({
                        splitMultiBubbles: v === 'on' || v === 'off' ? v : undefined,
                      });
                    }}
                  >
                    <option value="inherit">跟随全局（{globalSettings.splitMultiBubbles ? '开启' : '关闭'}）</option>
                    <option value="on">开启（按换行拆短气泡）</option>
                    <option value="off">关闭（整条发送）</option>
                  </select>
                </label>
              </div>

              <label className="match-toggle-row">
                <div>
                  <strong><Volume2 size={13} aria-hidden="true" /> 自动朗读 AI 新回复</strong>
                  <small>复用系统 / 硅基 / 火山 / 酒馆自定义 TTS 语音引擎</small>
                </div>
                <input
                  type="checkbox"
                  checked={globalSettings.autoPlayVoice}
                  onChange={(event) => onUpdateGlobalSettings({ autoPlayVoice: event.target.checked })}
                />
              </label>

              <React.Suspense fallback={null}><MatchVoiceTuning settings={roomSettings} update={onUpdateRoomSettings}/></React.Suspense>
              {voiceOptions.length > 0 && (
                <label className="match-field">
                  <span>{profile.name} 专属音色（{ttsEngine === 'siliconflow' ? '硅基流动' : '火山引擎'}）</span>
                  <select
                    value={roomSettings.voiceId ?? ''}
                    onChange={(event) => onUpdateRoomSettings({ voiceId: event.target.value || undefined })}
                  >
                    <option value="">自动匹配角色性别默认声线</option>
                    {voiceOptions.map((opt) => (
                      <option key={opt.id} value={opt.id}>
                        {opt.name} · {opt.gender} · {opt.detail}
                      </option>
                    ))}
                  </select>
                </label>
              )}

              <div className="match-theme-row">
                <span>匹配界面配色</span>
                <div className="match-segmented">
                  <button
                    type="button"
                    aria-pressed={globalSettings.theme === 'light'}
                    onClick={() => onUpdateGlobalSettings({ theme: 'light' })}
                  >
                    <Sun size={13} /> 浅粉日间
                  </button>
                  <button
                    type="button"
                    aria-pressed={globalSettings.theme === 'dark'}
                    onClick={() => onUpdateGlobalSettings({ theme: 'dark' })}
                  >
                    <Moon size={13} /> 深夜护眼
                  </button>
                </div>
              </div>
            </div>

            <div className="match-setting-card">
              <label className="match-toggle-row">
                <div>
                  <strong><Zap size={13} aria-hidden="true" /> 允许 {profile.name} 控制已连接硬件</strong>
                  <small>
                    {emergencyLocked
                      ? '当前处于急停锁状态，硬件控制已强制关闭。请先在顶栏解除急停锁。'
                      : '默认关闭；开启后仅在本地通道上限、单次限时归零与急停锁保护下生效。'}
                  </small>
                </div>
                <input
                  type="checkbox"
                  disabled={emergencyLocked}
                  checked={!emergencyLocked && roomSettings.hardwareEnabled === true}
                  onChange={(event) => onUpdateRoomSettings({ hardwareEnabled: event.target.checked })}
                />
              </label>
              {!emergencyLocked && roomSettings.hardwareEnabled && (
                <p className="match-hw-active-note">
                  <ShieldAlert size={13} aria-hidden="true" /> 硬件联动已为本会话开启，所有电击指令均受限时自动归零保护。
                </p>
              )}
            </div>
          </div>
        )}
      </div>
    </MatchModal>
  );
};
