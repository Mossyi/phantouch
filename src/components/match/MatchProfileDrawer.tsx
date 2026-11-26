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
import { useBackLayer } from '../tavern/useOverlayBack';
import type { MatchProfile } from '../../core/match/matchProfiles';
import {
  formatMatchTranscriptExport,
  getMatchAffinityStage,
  type MatchGlobalSettings,
  type MatchRoom,
  type MatchRoomMemoryItem,
  type MatchRoomSettings,
} from '../../core/match/matchRooms';
import type { TavernConnectionProfile } from '../../core/tavern/tavernConnectionProfiles';
import { getTavernTtsVoiceOptions } from '../../core/tavern/tavernVoice';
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
  const [exportNotice, setExportNotice] = useState('');
  const dialogRef = useRef<HTMLDialogElement>(null);
  useBackLayer(true, onClose);

  useEffect(() => {
    const el = dialogRef.current;
    if (el && !el.open) el.showModal();
    return () => { if (el?.open) el.close(); };
  }, []);

  const roomSettings = room.settings || {};
  const affinity = getMatchAffinityStage(room.affinity);
  const memories: readonly MatchRoomMemoryItem[] = room.memories || [];
  const voiceOptions = getTavernTtsVoiceOptions(ttsEngine);

  const handleExportTxt = async () => {
    const content = formatMatchTranscriptExport(profile, room);
    try {
      const blob = new Blob([content], { type: 'text/plain;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `匹配聊天_${profile.name}_${new Date().toISOString().slice(0, 10)}.txt`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 10_000);
      setExportNotice('已导出聊天记录文件。');
    } catch {
      try {
        await navigator.clipboard.writeText(content);
        setExportNotice('已复制全部聊天记录到剪贴板。');
      } catch {
        setExportNotice('导出失败，请稍后重试。');
      }
    }
  };

  const handleAddMemorySubmit = (event: React.FormEvent) => {
    event.preventDefault();
    const trimmed = newMemoryText.trim();
    if (!trimmed) return;
    onAddMemory(trimmed);
    setNewMemoryText('');
  };

  return (
    <dialog
      ref={dialogRef}
      className="match-drawer"
      aria-labelledby="match-drawer-title"
      onCancel={(event) => { event.preventDefault(); onClose(); }}
      onClick={(event) => { if (event.currentTarget === event.target) onClose(); }}
    >
      <header className="match-drawer-head">
        <div>
          <h2 id="match-drawer-title">角色与聊天设定</h2>
          <span>{profile.name} · {profile.presentation ?? profile.gender} · {profile.age} 岁</span>
        </div>
        <button type="button" className="match-icon" aria-label="关闭设定面板" onClick={onClose}>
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
              <MatchAvatar profile={profile} size="lg" />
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
                  value={roomSettings.userCallName ?? ''}
                  placeholder={globalSettings.userCallName ? `留空则沿用全局「${globalSettings.userCallName}」` : '例如：阿杰 / 宝宝 / 老板'}
                  onChange={(event) => onUpdateRoomSettings({ userCallName: event.target.value })}
                />
              </label>
              <label className="match-field">
                <span>全局默认称呼（对所有匹配生效）</span>
                <input
                  type="text"
                  maxLength={40}
                  value={globalSettings.userCallName}
                  placeholder="例如：你的昵称"
                  onChange={(event) => onUpdateGlobalSettings({ userCallName: event.target.value })}
                />
              </label>
              <label className="match-field">
                <span>给 {profile.name} 的专属自我介绍（可选）</span>
                <textarea
                  rows={2}
                  maxLength={600}
                  value={roomSettings.userProfile ?? ''}
                  placeholder="例如：我是个夜猫子设计师，喜欢直来直去的沟通风格。"
                  onChange={(event) => onUpdateRoomSettings({ userProfile: event.target.value })}
                />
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
                  value={roomSettings.customSceneNote ?? ''}
                  placeholder="例如：我们已经网聊了一周，今晚都在失眠，彼此都很坦诚。"
                  onChange={(event) => onUpdateRoomSettings({ customSceneNote: event.target.value })}
                />
              </label>
            </div>

            <div className="match-setting-card">
              <div className="match-card-head-row">
                <h3>长期记忆本 ({memories.length}/30)</h3>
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
                聊超过 24 条也不失忆：这里记下的内容每轮都会注入给 {profile.name}。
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
                      <p>{item.text}</p>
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
    </dialog>
  );
};
