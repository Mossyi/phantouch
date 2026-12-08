import {useMatchScopedSpeech} from './useMatchScopedSpeech';
import React,{lazy,Suspense} from 'react';
import {Moon,ShieldAlert,ShieldOff,Sun,Volume2,Zap} from 'lucide-react';
import {getTavernTtsVoiceOptions} from '../../core/tavern/tavernVoice';
import {MATCH_HISTORY_LIMITS,type MatchHistoryLimit,type MatchGlobalSettings} from '../../core/match/matchRooms';
import type {MatchProfileDrawerProps} from './MatchProfileDrawer';
const MatchVoiceTuning=lazy(()=>import('./MatchVoiceTuning').then(m=>({default:m.MatchVoiceTuning})));
type Props=Pick<MatchProfileDrawerProps,'profile'|'room'|'ttsEngine'|'globalSettings'|'jailbreakEnabled'|'jailbreakPresetName'|'onOpenJailbreakModal'|'runtimeLabel'|'connectionProfiles'|'onUpdateRoomSettings'|'onUpdateGlobalSettings'|'emergencyLocked'|'stopSpeech'>;
export function MatchDrawerModelTab({profile,room,ttsEngine,globalSettings,jailbreakEnabled,jailbreakPresetName,onOpenJailbreakModal,runtimeLabel,connectionProfiles,onUpdateRoomSettings,onUpdateGlobalSettings,emergencyLocked,stopSpeech}:Props){
 const roomSettings=room.settings??{},voiceOptions=getTavernTtsVoiceOptions(ttsEngine);
 const [notice,setNotice]=React.useState('');
 const preview=useMatchScopedSpeech(room.profileId+':'+(roomSettings.voiceId??''),ttsEngine,setNotice);
 return (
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

              <React.Suspense fallback={null}><MatchVoiceTuning key={room.profileId} settings={roomSettings} update={onUpdateRoomSettings}
                previewPlaying={!!preview.playing} onStop={preview.stop} notice={notice} onPreview={(rate,pitch)=>{
                  stopSpeech();setNotice('');void preview.speak('sample','这样听起来还顺耳吗？',profile,{...roomSettings,voiceRate:rate,voicePitch:pitch});
                }}/></React.Suspense>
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
 );
}
