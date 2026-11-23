import React, { useId, useState } from 'react';
import type { ImmersiveGroupLine } from '../../core/tavern/immersiveStory';
import type { ImmersiveGroupPlay, ImmersiveSketchPlay } from '../../core/tavern/immersiveTemplates';

const GroupLines: React.FC<{
  lines: Array<{ message: ImmersiveGroupLine; index: number }>;
  pinned?: number[];
  onPin?: (index: number) => void;
}> = ({ lines, pinned, onPin }) => <ol className="story-group-lines">{lines.map(({ message, index }) => <li key={index}>
  <span className={`story-speaker story-speaker-${Array.from(message.name).reduce((sum, char) => sum + char.codePointAt(0)!, 0) % 3}`}>{message.name}</span>
  <span>{message.line}</span>
  {onPin && <button type="button" className="story-play-button story-play-pin" aria-label={`收藏第 ${index + 1} 条来讯`} aria-pressed={pinned?.includes(index)} onClick={() => onPin(index)}>{pinned?.includes(index) ? '已收藏' : '收藏'}</button>}
</li>)}</ol>;

const toggleIndex = (indices: number[], index: number) => indices.includes(index)
  ? indices.filter(item => item !== index) : [...indices, index];

export const ImmersiveGroupActivity: React.FC<{
  mode: ImmersiveGroupPlay;
  lines: ImmersiveGroupLine[];
}> = ({ mode, lines }) => {
  const indexed = lines.map((message, index) => ({ message, index }));
  const names = [...new Set(lines.map(message => message.name))];
  const [speaker, setSpeaker] = useState('');
  const [otherSpeaker, setOtherSpeaker] = useState(names[1] || '');
  const [query, setQuery] = useState('');
  const [revealed, setRevealed] = useState(1);
  const [pinned, setPinned] = useState<number[]>([]);
  const [onlyPinned, setOnlyPinned] = useState(false);
  const queryKey = query.trim().toLowerCase();

  switch (mode) {
    case 'filter':
      return <>
        <div className="story-play-toolbar" role="group" aria-label="选择发信人">
          <button type="button" className="story-play-button" aria-pressed={!speaker} onClick={() => setSpeaker('')}>全部</button>
          {names.map(name => <button type="button" key={name} className="story-play-button" aria-pressed={speaker === name} onClick={() => setSpeaker(name)}>{name}</button>)}
        </div>
        <GroupLines lines={speaker ? indexed.filter(({ message }) => message.name === speaker) : indexed} />
      </>;
    case 'reveal':
      return <>
        <GroupLines lines={indexed.slice(0, revealed)} />
        <div className="story-play-toolbar story-play-bottom">
          <button type="button" className="story-play-button" disabled={revealed >= lines.length} onClick={() => setRevealed(value => Math.min(value + 1, lines.length))}>接收下一条</button>
          <button type="button" className="story-play-button" disabled={revealed <= 1} onClick={() => setRevealed(1)}>从头查看</button>
          <span role="status">{revealed} / {lines.length} 条</span>
        </div>
      </>;
    case 'search': {
      const matches = indexed.filter(({ message }) => `${message.name} ${message.line}`.toLowerCase().includes(queryKey));
      return <>
        <label className="story-play-field">查找来讯<input type="search" value={query} maxLength={80} onChange={event => setQuery(event.target.value)} placeholder="输入人物或关键词" /></label>
        {matches.length ? <GroupLines lines={matches} /> : <p className="story-empty" role="status">没有符合的来讯。</p>}
      </>;
    }
    case 'pin': {
      const visible = onlyPinned ? indexed.filter(({ index }) => pinned.includes(index)) : indexed;
      return <>
        <div className="story-play-toolbar"><button type="button" className="story-play-button" aria-pressed={onlyPinned} onClick={() => setOnlyPinned(value => !value)}>仅看收藏（{pinned.length}）</button></div>
        {visible.length
          ? <GroupLines lines={visible} pinned={pinned} onPin={index => setPinned(current => toggleIndex(current, index))} />
          : <p className="story-empty">还没有收藏本回合的来讯。</p>}
      </>;
    }
    case 'compare': {
      if (names.length < 2) return <GroupLines lines={indexed} />;
      const first = speaker || names[0];
      const second = first === otherSpeaker ? names.find(name => name !== first)! : otherSpeaker;
      return <div className="story-play-compare">
        <div>
          <label className="story-play-field">发言人一<select value={first} onChange={event => setSpeaker(event.target.value)}>{names.map(name => <option key={name}>{name}</option>)}</select></label>
          <GroupLines lines={indexed.filter(({ message }) => message.name === first)} />
        </div>
        <div>
          <label className="story-play-field">发言人二<select value={second} onChange={event => setOtherSpeaker(event.target.value)}>{names.filter(name => name !== first).map(name => <option key={name}>{name}</option>)}</select></label>
          <GroupLines lines={indexed.filter(({ message }) => message.name === second)} />
        </div>
      </div>;
    }
  }
};

const splitFragments = (text: string): string[] => {
  const lines = text.split(/\r?\n/).map(line => line.trim()).filter(Boolean);
  if (lines.length !== 1) return lines;
  // Match runs with their trailing punctuation and quotation marks intact.
  const fragments = (lines[0].match(/[^。！？!?]+[。！？!?]*(?:[」』”’])?|[。！？!?]+/gu) || lines).map(line => line.trim()).filter(Boolean);
  return fragments.length <= 8 ? fragments : [...fragments.slice(0, 7), fragments.slice(7).join('')];
};

const shuffledOrder = (length: number): number[] => {
  const order = Array.from({ length }, (_, index) => index);
  for (let index = length - 1; index > 0; index--) {
    const swap = Math.floor(Math.random() * (index + 1));
    [order[index], order[swap]] = [order[swap], order[index]];
  }
  if (length > 1 && order.every((value, index) => value === index)) order.push(order.shift()!);
  return order;
};

export const ImmersiveSketchActivity: React.FC<{ mode: ImmersiveSketchPlay; text: string }> = ({ mode, text }) => {
  const id = useId();
  const fragments = splitFragments(text);
  const count = fragments.length;
  const [position, setPosition] = useState(0);
  const [marked, setMarked] = useState<number[]>([]);
  const [onlyMarked, setOnlyMarked] = useState(false);
  const [order, setOrder] = useState(() => mode === 'draw' || mode === 'sequence' ? shuffledOrder(count) : []);
  const [attempt, setAttempt] = useState<number[]>([]);
  const [checked, setChecked] = useState(false);
  if (count < 2 && (mode === 'pages' || mode === 'sequence')) return <p className="story-play-fragment">{text}</p>;

  switch (mode) {
    case 'pages':
      return <>
        <p className="story-play-fragment" aria-live="polite">{fragments[position]}</p>
        <div className="story-play-toolbar story-play-bottom">
          <button type="button" className="story-play-button" disabled={!position} onClick={() => setPosition(value => Math.max(0, value - 1))}>上一条</button>
          <button type="button" className="story-play-button" disabled={position >= count - 1} onClick={() => setPosition(value => Math.min(value + 1, count - 1))}>下一条</button>
          <span>{position + 1} / {count}</span>
        </div>
      </>;
    case 'mark': {
      const visible = fragments.map((fragment, index) => ({ fragment, index })).filter(({ index }) => !onlyMarked || marked.includes(index));
      return <>
        <div className="story-play-toolbar"><button type="button" className="story-play-button" aria-pressed={onlyMarked} onClick={() => setOnlyMarked(value => !value)}>仅看已标记（{marked.length}）</button></div>
        {visible.length ? <ul className="story-play-fragments">{visible.map(({ fragment, index }) => <li key={index}>
          <label><input type="checkbox" checked={marked.includes(index)} onChange={() => setMarked(current => toggleIndex(current, index))} /><span>{fragment}</span></label>
        </li>)}</ul> : <p className="story-empty">还没有标记任何片段。</p>}
      </>;
    }
    case 'draw':
      return <>
        {position > 0 && <ol className="story-play-fragments" aria-label="已抽取片段">{order.slice(0, position).map(index => <li key={index}>{fragments[index]}</li>)}</ol>}
        <div className="story-play-toolbar story-play-bottom">
          <button type="button" className="story-play-button" disabled={position >= count} onClick={() => setPosition(value => Math.min(value + 1, count))}>抽取片段</button>
          <button type="button" className="story-play-button" disabled={!position} onClick={() => { setPosition(0); setOrder(shuffledOrder(count)); }}>重新抽取</button>
          <span role="status">已抽取 {position} / {count}</span>
        </div>
      </>;
    case 'sequence': {
      const solved = checked && attempt.every((index, position) => fragments[index] === fragments[position]);
      return <>
        <p id={id} className="story-empty">按原本的先后顺序点选片段。</p>
        <details className="story-play-source"><summary>查看原顺序</summary><ol className="story-play-fragments story-play-ordered">{fragments.map((fragment, index) => <li key={index}>{fragment}</li>)}</ol></details>
        <div className="story-play-order" aria-describedby={id}>{order.filter(index => !attempt.includes(index)).map(index =>
          <button type="button" className="story-play-button" key={index} onClick={() => { setAttempt(current => current.includes(index) ? current : [...current, index]); setChecked(false); }}>{fragments[index]}</button>)}
        </div>
        {attempt.length > 0 && <ol className="story-play-fragments story-play-ordered" aria-label="你选择的顺序">{attempt.map(index => <li key={index}>{fragments[index]}</li>)}</ol>}
        <div className="story-play-toolbar story-play-bottom">
          <button type="button" className="story-play-button" disabled={!attempt.length} onClick={() => { setAttempt(current => current.slice(0, -1)); setChecked(false); }}>撤回</button>
          <button type="button" className="story-play-button" disabled={attempt.length !== count || checked} onClick={() => setChecked(true)}>检查顺序</button>
          <button type="button" className="story-play-button" disabled={!attempt.length} onClick={() => { setAttempt([]); setChecked(false); }}>重排</button>
        </div>
        {checked && <p className="story-play-result" role="status">{solved ? '顺序正确。' : '顺序还没对上，可以撤回或重排。'}</p>}
      </>;
    }
  }
};
