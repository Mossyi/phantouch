import React, { useEffect, useId, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { BookOpen, Layers3, Music2, X } from 'lucide-react';
import type { StoryPlayState } from '../../core/tavern/storyInteractions';
import type { ImmersiveTemplate, ImmersiveTemplateId, ImmersiveTemplateOverrides } from '../../core/tavern/immersiveTemplates';
import { ImmersiveTemplatePicker } from './ImmersiveTemplatePicker';
import { SCENE_SOUNDS, type SceneSound } from '../../core/tavern/sceneAudio';
import { immersiveBodyText } from '../../core/tavern/immersiveEnvelope';
import { defaultImmersiveGroupSettings, type ImmersiveGroupSettings } from '../../core/tavern/immersiveGroupSettings';
import type { TavernCharacterCard } from '../../core/tavern/tavernTypes';
import type { SceneAudioControls } from './useSceneAudio';
import { TavernAvatar } from './TavernAvatar';
import { useOverlayBack } from './useOverlayBack';
import './storyHub.css';

export type StoryHubTab = 'templates' | 'profile' | 'audio';
interface StoryMessage { id: string; role: 'user' | 'assistant' | 'system'; content: string }
interface Props {
  initialTab: StoryHubTab;
  card: TavernCharacterCard;
  group: ImmersiveGroupSettings | null;
  state: StoryPlayState;
  messages: StoryMessage[];
  templateId: ImmersiveTemplateId;
  templateOverrides: ImmersiveTemplateOverrides;
  templatesReady: boolean;
  onApplyTemplate: (id: ImmersiveTemplateId) => Promise<boolean>;
  onSaveTemplate: (id: ImmersiveTemplateId, template: ImmersiveTemplate | null) => Promise<boolean>;
  onGenerateTemplate: (idea: string, signal: AbortSignal) => Promise<ImmersiveTemplate | null>;
  onRemember: (title: string, sourceId: string) => boolean;
  onForget: (id: string) => boolean;
  onLocate: (id: string) => void;
  onGroupSettings: () => void;
  audio: SceneAudioControls;
  onClose: () => void;
}
export const TavernStoryHub: React.FC<Props> = props => {
  const [tab, setTab] = useState(props.initialTab);
  const [profileTab, setProfileTab] = useState<'dossier' | 'relations' | 'memories'>('dossier');
  const [flipped, setFlipped] = useState(false);
  const [person, setPerson] = useState('');
  const [memoryTitle, setMemoryTitle] = useState('');
  const [memorySource, setMemorySource] = useState('');
  const [notice, setNotice] = useState('');
  const dialog = useRef<HTMLDivElement>(null);
  const titleId = useId();
  useOverlayBack(props.onClose);
  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null;
    dialog.current?.focus();
    const trap = (event: KeyboardEvent) => {
      if (event.key !== 'Tab') return;
      const nodes = [...(dialog.current?.querySelectorAll<HTMLElement>('button:not(:disabled),input:not(:disabled),select:not(:disabled),textarea:not(:disabled)') || [])].filter(node => node.getClientRects().length);
      if (!nodes.length) return;
      if (event.shiftKey && (document.activeElement === nodes[0] || document.activeElement === dialog.current)) { event.preventDefault(); nodes.at(-1)?.focus(); }
      else if (!event.shiftKey && (document.activeElement === nodes.at(-1) || document.activeElement === dialog.current)) { event.preventDefault(); nodes[0].focus(); }
    };
    document.addEventListener('keydown', trap);
    return () => { document.removeEventListener('keydown', trap); previous?.focus(); };
  }, []);
  const group = props.group || defaultImmersiveGroupSettings(props.card.name);
  const selectedPerson = group.members.find(member => member.id === person);
  const recent = props.messages.filter(message => message.role !== 'system').slice(-40).reverse();
  return createPortal(<div className="story-hub-overlay" onClick={props.onClose}>
    <div className="story-hub-dialog" ref={dialog} role="dialog" aria-modal="true" aria-labelledby={titleId} tabIndex={-1} onClick={event => event.stopPropagation()}>
      <header className="story-hub-header"><div><span className="story-hub-eyebrow">STORY ROOM · {props.card.name}</span><h2 id={titleId}>故事游乐室</h2></div><button type="button" aria-label="关闭故事游乐室" onClick={props.onClose}><X size={20} /></button></header>
      <nav className="story-hub-tabs" aria-label="故事游乐室分区">{([
        ['templates', '沉浸剧情模板', Layers3], ['profile', '人物档案', BookOpen], ['audio', '场景声音', Music2],
      ] as const).map(([key, label, Icon]) => <button key={key} type="button" aria-pressed={tab === key} onClick={() => { setTab(key); setNotice(''); }}><Icon size={16} />{label}</button>)}</nav>
      <div className="story-hub-scroll" data-allow-scroll="true">
        {tab === 'templates' && <ImmersiveTemplatePicker selected={props.templateId} overrides={props.templateOverrides} ready={props.templatesReady}
          onApply={props.onApplyTemplate} onSave={props.onSaveTemplate} onGenerate={props.onGenerateTemplate} />}
        {tab === 'profile' && <><div className="story-profile-tabs">{([['dossier', '档案'], ['relations', '关系'], ['memories', '回忆']] as const).map(([key, label]) => <button key={key} type="button" aria-pressed={profileTab === key} onClick={() => { setProfileTab(key); setNotice(''); }}>{label}</button>)}</div>
          {profileTab === 'dossier' && <><button type="button" className="story-dossier" aria-label="翻看人物档案" aria-pressed={flipped} onClick={() => setFlipped(value => !value)}><span className="story-hub-eyebrow">{flipped ? 'INNER WORLD · 内页' : 'CHARACTER FILE · 人物卷宗'}</span><span className="story-dossier-avatar"><TavernAvatar avatar={props.card.avatar} name={props.card.name} /></span><strong>{props.card.name}</strong><span className="story-dossier-tag">{props.card.tag || '故事中的人'}</span><p>{flipped ? props.card.personality || '暂无性格资料，可在角色卡中填写。' : props.card.description || '暂无角色简介。'}</p><span className="story-dossier-turn">点击翻看{flipped ? '正面' : '内页'} ↻</span></button><section className="story-hub-paper"><h3>故事起点</h3><p>{props.card.scenario || '跟随当前对话展开故事。'}</p></section></>}
          {profileTab === 'relations' && <><p className="story-hub-note">关系资料来自你保存的群聊人设。</p><div className="story-relations">{group.members.map(member => <button key={member.id} type="button" aria-pressed={person === member.id} onClick={() => setPerson(member.id)}><b>{member.name}</b><span>{member.identity || (member.name === props.card.name ? '主角' : '配角')}{!member.enabled ? ' · 暂不出场' : ''}</span></button>)}</div>{selectedPerson && <section className="story-hub-paper"><h3>{selectedPerson.name}</h3><dl><dt>与主角的关系</dt><dd>{selectedPerson.relation || '尚未填写'}</dd><dt>性格</dt><dd>{selectedPerson.personality || '尚未填写'}</dd><dt>说话风格</dt><dd>{selectedPerson.speakingStyle || '尚未填写'}</dd></dl></section>}<button type="button" className="story-hub-primary" onClick={props.onGroupSettings}>编辑群聊人物与关系</button></>}
          {profileTab === 'memories' && <><section className="story-hub-paper"><h3>收录一段重要回忆</h3><label className="story-hub-field">选择原消息<select value={memorySource} onChange={event => setMemorySource(event.target.value)}><option value="">从最近 40 条对话中选择</option>{recent.map(message => <option key={message.id} value={message.id}>{message.role === 'user' ? '你' : '角色'}：{immersiveBodyText(message.content).slice(0, 60)}</option>)}</select></label><label className="story-hub-field">回忆标题<input maxLength={80} value={memoryTitle} onChange={event => setMemoryTitle(event.target.value)} placeholder="例如：第一次约定一起看海" /></label><button type="button" className="story-hub-primary" disabled={!memorySource || !memoryTitle.trim()} onClick={() => { if (props.onRemember(memoryTitle, memorySource)) { setNotice('已收录到当前分支的回忆。'); setMemoryTitle(''); } else setNotice('回忆未保存，请重试或检查本地空间。'); }}>确认收录回忆</button></section><div className="story-keepsakes">{!props.state.memories.length && <p>还没有收录回忆。选一段原文，亲手给它起个名字。</p>}{[...props.state.memories].reverse().map(memory => <article key={memory.id}><span className="story-hub-eyebrow">{new Date(memory.createdAt).toLocaleDateString()}</span><h3>{memory.title}</h3><p>{memory.excerpt}</p><div className="story-hub-actions"><button type="button" onClick={() => props.onLocate(memory.sourceMessageId)}>回到原消息</button><button type="button" onClick={() => { if (!props.onForget(memory.id)) setNotice('移除未保存，请重试。'); }}>移出回忆册</button></div></article>)}</div><p className="story-hub-note">回忆保留原文片段；随当前分支与存档保存。移出回忆册会保留原消息。</p></>}
        </>}
        {tab === 'audio' && <><div className="story-hub-intro"><Music2 size={22} /><h3>为这一幕选一种声音</h3><p>角色朗读时自动降低背景音量。退出对话、进入后台或开始语音输入时停止。</p></div><div className="story-sound-grid">{(Object.keys(SCENE_SOUNDS) as SceneSound[]).map(sound => <button type="button" key={sound} aria-pressed={props.audio.settings.sound === sound} onClick={() => props.audio.change({ ...props.audio.settings, sound })}>{SCENE_SOUNDS[sound]}</button>)}</div><label className="story-hub-field">场景音量 · {Math.round(props.audio.settings.volume * 100)}%<input type="range" aria-label="场景音量" min={0} max={100} value={Math.round(props.audio.settings.volume * 100)} onChange={event => props.audio.change({ ...props.audio.settings, volume: Number(event.target.value) / 100 })} /></label><label className="story-music-import">导入本地音乐<input type="file" accept="audio/*,.mp3,.m4a,.wav,.ogg,.aac,.flac" disabled={props.audio.loading} onChange={event => { const file = event.target.files?.[0]; if (file) void props.audio.importMusic(file); event.target.value = ''; }} /><span>{props.audio.loading ? '正在读取音乐…' : props.audio.musicName || '支持 MP3、M4A 等格式，最大 10 MB；文件保存在本机。'}</span></label><div className="story-hub-actions"><button type="button" className="story-hub-primary" disabled={props.audio.loading} onClick={() => void props.audio.play()}>{props.audio.playing ? '重新播放' : '播放声音'}</button><button type="button" disabled={!props.audio.playing} onClick={props.audio.stop}>停止声音</button></div><p className="story-hub-note" role="status">{props.audio.playing ? '声音播放中；切换场景后点击重新播放。' : '声音已停止，点击播放后开始。'}</p><button type="button" className="story-hub-link" onClick={() => { if (props.audio.saveDefault()) setNotice('已保存角色默认声音；下次打开对话后，点击播放即可。'); }}>保存为角色默认</button>{props.audio.error && <p className="story-hub-error" role="alert">{props.audio.error}</p>}</>}
        {notice && <p className="story-hub-note" role="status">{notice}</p>}
      </div>
      <footer className="story-hub-footer"><span>{props.card.name} · 当前对话分支</span><button type="button" onClick={props.onClose}>返回对话</button></footer>
    </div>
  </div>, document.body);
};
