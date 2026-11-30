import React, { useId, useState } from 'react';
import { ChevronDown, Settings2 } from 'lucide-react';
import { storySegments, type ImmersiveMemoryFacts, type ImmersiveStoryView } from '../../core/tavern/immersiveStory';
import { DEFAULT_IMMERSIVE_TEMPLATE, IMMERSIVE_TEMPLATES, immersiveTemplateColors, type ImmersiveTemplate } from '../../core/tavern/immersiveTemplates';
import { IMMERSIVE_PLAYER_FIELDS, IMMERSIVE_PLAYER_KEYS } from '../../core/tavern/immersivePlayerStatus';
import { ImmersiveGroupActivity, ImmersiveSketchActivity } from './ImmersiveTemplatePlay';
import { TavernMessageContent } from './TavernMessageContent';
import './immersiveStory.css';

interface ImmersiveStoryCardProps {
  view: ImmersiveStoryView;
  memory: ImmersiveMemoryFacts;
  template?: ImmersiveTemplate;
  onPickMove: (text: string) => void;
  onOpenGroupSettings?: () => void;
  fontSize?: number;
  searchQuery?: string;
  forbidExternalMedia?: boolean;
  onAllowExternalMedia?: () => void;
  wrapProse?: (prose: React.ReactNode, length: number) => React.ReactNode;
}

const Section: React.FC<{
  id: string; title: string; subtitle: string; open: boolean; onToggle: () => void;
  onSettings?: () => void; children: React.ReactNode;
}> = ({ id, title, subtitle, open, onToggle, onSettings, children }) => {
  const [visited, setVisited] = useState(false);
  return (
  <section className="story-section">
    <div className="story-section-heading">
      <button type="button" aria-expanded={open} aria-controls={id} onClick={() => { setVisited(true); onToggle(); }} className="story-section-toggle">
        <span className="story-section-title">{title}</span>
        {subtitle && <span className="story-section-subtitle">{subtitle}</span>}
        <ChevronDown size={13} className={open ? 'story-chevron-open' : ''} aria-hidden="true" />
      </button>
      {onSettings && <button type="button" className="story-settings-button" onClick={onSettings} aria-label="剧情群聊设置" title="设置群名、成员与人物设定"><Settings2 size={14} /></button>}
    </div>
    <div id={id} hidden={!open} className="story-section-content">{(open || visited) && children}</div>
  </section>
  );
};

const Prose: React.FC<{
  text: string;
  searchQuery?: string;
  forbidExternalMedia?: boolean;
  onAllowExternalMedia?: () => void;
}> = ({ text, searchQuery = '', forbidExternalMedia = false, onAllowExternalMedia }) => <>
  {storySegments(text).flatMap((segment, index) => segment.kind === 'dialogue'
    ? [<blockquote key={`dialogue-${index}`}><TavernMessageContent content={segment.text} searchQuery={searchQuery} enabled={false} isUser={false} isDark forbidExternalMedia={forbidExternalMedia} onAllowExternalMedia={onAllowExternalMedia} /></blockquote>]
    : segment.text.split(/\r?\n/).filter(line => line.trim()).map((line, part) => <p key={`prose-${index}-${part}`}><TavernMessageContent content={line} searchQuery={searchQuery} enabled={false} isUser={false} isDark forbidExternalMedia={forbidExternalMedia} onAllowExternalMedia={onAllowExternalMedia} /></p>))}
</>;

export const ImmersiveStoryCard: React.FC<ImmersiveStoryCardProps> = ({ view, memory, template = IMMERSIVE_TEMPLATES[DEFAULT_IMMERSIVE_TEMPLATE], onPickMove, onOpenGroupSettings, fontSize = 14, searchQuery = '', forbidExternalMedia = false, onAllowExternalMedia, wrapProse }) => {
  const prefix = useId();
  const [open, setOpen] = useState({ status: false, group: false, sketch: false, memory: false, moves: false });
  const toggle = (key: keyof typeof open) => setOpen(current => ({ ...current, [key]: !current[key] }));
  const { status } = view;
  const style = {
    '--story-font-size': `${fontSize}px`,
    ...immersiveTemplateColors(template),
  } as React.CSSProperties;
  const rows = IMMERSIVE_PLAYER_KEYS.flatMap(key => {
    const value = view.playerStatus[key];
    return value ? [{ key, label: IMMERSIVE_PLAYER_FIELDS[key].label, value }] : [];
  });
  const prose = <div className="story-prose"><Prose text={view.body} searchQuery={searchQuery} forbidExternalMedia={forbidExternalMedia} onAllowExternalMedia={onAllowExternalMedia} /></div>;
  const groupLabel = template === IMMERSIVE_TEMPLATES.classic ? view.groupTitle || template.group[0] : template.group[0];
  return <article className="immersive-story" style={style}>
    {(status.date || status.time || status.clock) && <header className="story-date-header">
      <span className="story-date-diamond" aria-hidden="true">◆</span>
      <div className="story-date">{status.date || status.time}</div>
      {(status.weekday || status.season) && <div className="story-season">{[status.weekday, status.season].filter(Boolean).join(' · ')}</div>}
      {status.clock && <time className="story-clock">{status.clock}</time>}
    </header>}
    {wrapProse ? wrapProse(prose, view.body.length) : prose}
    <div className="story-sections">
      <Section id={`${prefix}-status`} title="玩家状态栏" subtitle="Player status" open={open.status} onToggle={() => toggle('status')}>
        {rows.length ? <dl className="story-table">
          {rows.map(row => <div key={row.key}><dt>{row.label}</dt><dd>{row.value}</dd></div>)}
        </dl> : <p className="story-empty">本轮没有记录玩家状态。</p>}
      </Section>
      <Section id={`${prefix}-group`} title={groupLabel} subtitle={template.group[1]} open={open.group} onToggle={() => toggle('group')} onSettings={onOpenGroupSettings}>
        <div className="story-scene-caption"><span>{view.groupTitle || groupLabel} · {new Set(view.group.map(line => line.name)).size} 人</span>{view.groupTime && <time>{view.groupTime}</time>}</div>
        {view.group.length
          ? <ImmersiveGroupActivity key={`${template.groupPlay}-${JSON.stringify(view.group)}`} mode={template.groupPlay} lines={view.group} />
          : <p className="story-empty">本回合暂无{template.group[0]}。可在设置中选择成员。</p>}
      </Section>
      <Section id={`${prefix}-sketch`} title={template.sketch[0]} subtitle={template.sketch[1]} open={open.sketch} onToggle={() => toggle('sketch')}>
        {view.sketch
          ? <ImmersiveSketchActivity key={`${template.sketchPlay}-${view.sketch}`} mode={template.sketchPlay} text={view.sketch} />
          : <p className="story-empty">本回合暂无{template.sketch[0]}。</p>}
      </Section>
      <Section id={`${prefix}-memory`} title={template.memory[0]} subtitle={template.memory[1]} open={open.memory} onToggle={() => toggle('memory')}>
        <dl className="story-table story-memory-table">
          {memory.pinned && <div><dt>固定事实</dt><dd>{memory.pinned}</dd></div>}
          <div><dt>已整合</dt><dd>{memory.summaryInjected ? memory.summary : memory.enabled ? '当前分支还没有可注入的摘要。' : '长期记忆已关闭，摘要未注入。'}</dd></div>
          <div><dt>待整合</dt><dd>{memory.pendingPreview || '暂无待整理的对话。'}</dd></div>
          <div><dt>整理进度</dt><dd className="story-progress">{memory.pendingReplies ?? 0} / {memory.autoEvery}<span>{memory.autoOn ? '条角色回复 · 自动整理已开启' : '条角色回复 · 自动整理关闭'}</span></dd></div>
        </dl>
        {memory.staleSummary && <p className="story-memory-note">原文已变化，旧摘要未注入：{memory.staleSummary}</p>}
        {memory.unplaced && <p className="story-memory-note">未归属摘要：{memory.unplaced}</p>}
        <p className="story-footnote">待整合 {memory.pendingCount} 条对话 · 进度来自当前分支的实际记录</p>
      </Section>
      <Section id={`${prefix}-moves`} title={template.moves[0]} subtitle={template.moves[1]} open={open.moves} onToggle={() => toggle('moves')}>
        {view.moves.length ? <ol className="story-moves">{view.moves.map((move, index) => <li key={move}>
          <button type="button" onClick={() => onPickMove(move)}><span className={`story-move-number story-move-${index}`}>{index + 1}</span><span>{move}</span></button>
        </li>)}</ol> : <p className="story-empty">本回合暂无建议，可直接输入。</p>}
        <p className="story-footnote">点击后填入输入框，编辑后自行发送。</p>
      </Section>
    </div>
  </article>;
};
