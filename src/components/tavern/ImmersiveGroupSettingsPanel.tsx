import React, { useEffect, useId, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { isNonComposingEnter } from '../../utils/ime';
import { ArrowDown, ArrowUp, Loader2, Plus, Sparkles, Trash2, Users, X } from 'lucide-react';
import { createImmersiveGroupMember, normalizeImmersiveGroupSettings, type ImmersiveGroupMember, type ImmersiveGroupSettings } from '../../core/tavern/immersiveGroupSettings';
import type { TavernCharacterCard } from '../../core/tavern/tavernTypes';
import { useOverlayBack } from './useOverlayBack';
import './immersiveStory.css';

interface Props {
  value: ImmersiveGroupSettings;
  protagonist: string;
  cards: TavernCharacterCard[];
  onSave: (settings: ImmersiveGroupSettings) => boolean | Promise<boolean>;
  onGenerateMember?: (brief: string, currentDraft: ImmersiveGroupSettings) => Promise<ImmersiveGroupMember>;
  onClose: () => void;
}

export const ImmersiveGroupSettingsPanel: React.FC<Props> = ({
  value,
  protagonist,
  cards,
  onSave,
  onGenerateMember,
  onClose,
}) => {
  const [draft, setDraft] = useState<ImmersiveGroupSettings>(() => ({ ...value, members: value.members.map(member => ({ ...member })) }));
  const [error, setError] = useState('');
  const [selectedCard, setSelectedCard] = useState('');
  const [aiBrief, setAiBrief] = useState('');
  const [aiGenerating, setAiGenerating] = useState(false);
  const [aiNotice, setAiNotice] = useState('');
  const [saving, setSaving] = useState(false);
  const titleId = useId();
  const dialogRef = useRef<HTMLDivElement>(null);
  useOverlayBack(onClose);
  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null;
    const node = dialogRef.current;
    node?.focus();
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') { event.preventDefault(); onClose(); }
      if (event.key !== 'Tab' || !node) return;
      const focusable = [...node.querySelectorAll<HTMLElement>('button:not(:disabled),input:not(:disabled),textarea:not(:disabled),select:not(:disabled)')];
      const first = focusable[0]; const last = focusable.at(-1);
      if (event.shiftKey && (document.activeElement === first || document.activeElement === node)) { event.preventDefault(); last?.focus(); }
      else if (!event.shiftKey && (document.activeElement === last || document.activeElement === node)) { event.preventDefault(); first?.focus(); }
    };
    document.addEventListener('keydown', onKey);
    return () => { document.removeEventListener('keydown', onKey); previous?.focus(); };
  }, [onClose]);
  const update = (index: number, patch: Partial<ImmersiveGroupMember>) => setDraft(current => ({ ...current, members: current.members.map((member, at) => at === index ? { ...member, ...patch } : member) }));
  const add = (member: ImmersiveGroupMember) => {
    setError('');
    setDraft(current => ({ ...current, members: [...current.members, member].slice(0, 12) }));
  };
  const move = (index: number, offset: number) => setDraft(current => {
    const members = [...current.members];
    [members[index], members[index + offset]] = [members[index + offset], members[index]];
    return { ...current, members };
  });
  const handleAiGenerateMember = async () => {
    if (!onGenerateMember || aiGenerating || draft.members.length >= 12) return;
    setError('');
    setAiNotice('');
    setAiGenerating(true);
    try {
      const created = await onGenerateMember(aiBrief.trim(), draft);
      add(created);
      setAiBrief('');
      setAiNotice(`AI 已创建配角「${created.name}」，可继续微调或直接点底部保存。`);
    } catch (err) {
      setError(err instanceof Error ? `AI 创建角色失败：${err.message}` : 'AI 创建角色失败，请检查模型配置后重试。');
    } finally {
      setAiGenerating(false);
    }
  };
  const save = async () => {
    if (saving) return;
    if (draft.members.some(member => !member.name.trim())) { setError('请给每位成员填写姓名。'); return; }
    const names = draft.members.map(member => member.name.trim());
    if (new Set(names).size !== names.length) { setError('成员姓名不能重复，请修改后保存。'); return; }
    if (!draft.name.trim()) { setError('请填写群聊名称。'); return; }
    const normalized = normalizeImmersiveGroupSettings(draft, protagonist);
    if (normalized.members.length !== draft.members.length) { setError('请填写有效且不重复的成员姓名。'); return; }
    setSaving(true);
    try {
      const ok = await onSave(normalized);
      if (!ok) {
        setError('保存失败，本地存储暂不可用。你的编辑仍保留在这里。');
        return;
      }
      onClose();
    } finally {
      setSaving(false);
    }
  };
  const available = cards.filter(card => !draft.members.some(member => member.name === card.name));
  return createPortal(<div className="story-cast-overlay">
    <div ref={dialogRef} role="dialog" aria-modal="true" aria-labelledby={titleId} tabIndex={-1} className="story-cast-dialog">
      <header className="story-cast-header"><div><span className="story-cast-eyebrow">STORY CAST</span><h2 id={titleId}><Users size={18} />剧情群聊设置</h2><p>为「{protagonist}」单独保存 · 新回合使用这些人物设定</p></div><button type="button" aria-label="关闭剧情群聊设置" onClick={onClose}><X size={19} /></button></header>
      <div className="story-cast-scroll" data-allow-scroll="true">
        <div className="story-cast-basics">
          <label>群聊名称<input value={draft.name} maxLength={60} placeholder="例如：旧书店夜话" onChange={event => setDraft(current => ({ ...current, name: event.target.value }))} /></label>
          <div className="story-cast-options"><label className="story-cast-check"><input type="checkbox" checked={draft.enabled} onChange={event => setDraft(current => ({ ...current, enabled: event.target.checked }))} />在新回合生成剧情群聊</label><label>每轮最多<input type="number" aria-label="每轮群聊最多条数" min={1} max={24} value={draft.maxLines} onChange={event => setDraft(current => ({ ...current, maxLines: Math.min(24, Math.max(1, Number(event.target.value) || 1)) }))} />条</label></div>
        </div>
        <div className="story-cast-list-heading"><h3>出场成员 <span>{draft.members.filter(member => member.enabled).length} / {draft.members.length}</span></h3><span>最多 12 人</span></div>

        {onGenerateMember && (
          <div className="story-cast-ai-box">
            <div className="story-cast-ai-title">
              <Sparkles size={14} />
              <span>AI 一键创建群聊配角</span>
            </div>
            <div className="story-cast-ai-row">
              <input
                value={aiBrief}
                maxLength={240}
                disabled={aiGenerating || draft.members.length >= 12}
                placeholder="输入人设方向（如：毒舌老板 / 爱八卦学妹），留空自动构思"
                onChange={(event) => setAiBrief(event.target.value)}
                onKeyDown={(event) => {
                  if (isNonComposingEnter(event) && !aiGenerating) {
                    event.preventDefault();
                    void handleAiGenerateMember();
                  }
                }}
              />
              <button
                type="button"
                className="story-cast-ai-btn"
                disabled={aiGenerating || draft.members.length >= 12}
                onClick={() => void handleAiGenerateMember()}
              >
                {aiGenerating ? <Loader2 size={14} className="animate-spin" /> : <Sparkles size={14} />}
                <span>{aiGenerating ? '构思中…' : 'AI 生成'}</span>
              </button>
            </div>
            {aiNotice && <p className="story-cast-ai-notice">{aiNotice}</p>}
          </div>
        )}

        {draft.members.map((member, index) => <fieldset className="story-cast-member" key={member.id}>
          <legend>{member.name || '新配角'}{member.id === 'protagonist' ? ' · 主角' : ''}</legend>
          <div className="story-cast-member-tools">
            <label className="story-cast-check"><input type="checkbox" checked={member.enabled} onChange={event => update(index, { enabled: event.target.checked })} />允许出场</label>
            <div><button type="button" aria-label={`上移${member.name || '成员'}`} disabled={index === 0} onClick={() => move(index, -1)}><ArrowUp size={14} /></button><button type="button" aria-label={`下移${member.name || '成员'}`} disabled={index === draft.members.length - 1} onClick={() => move(index, 1)}><ArrowDown size={14} /></button><button type="button" aria-label={`移除${member.name || '成员'}`} onClick={() => setDraft(current => ({ ...current, members: current.members.filter((_, at) => at !== index) }))}><Trash2 size={14} /></button></div>
          </div>
          <div className="story-cast-fields"><label>姓名<input value={member.name} maxLength={32} onChange={event => update(index, { name: event.target.value })} placeholder="成员姓名" /></label><label>身份<input value={member.identity} maxLength={120} onChange={event => update(index, { identity: event.target.value })} placeholder="店员、同事、朋友……" /></label></div>
          <label>与主角的关系<input value={member.relation} maxLength={160} onChange={event => update(index, { relation: event.target.value })} placeholder="如何相识、亲疏或矛盾" /></label>
          <label>性格设定<textarea aria-label="性格设定" value={member.personality} maxLength={400} rows={2} onChange={event => update(index, { personality: event.target.value })} placeholder="动机、态度、处事方式" /></label>
          <label>说话风格<textarea aria-label="说话风格" value={member.speakingStyle} maxLength={240} rows={2} onChange={event => update(index, { speakingStyle: event.target.value })} placeholder="例如：惜字如金、熟人间爱开玩笑" /></label>
        </fieldset>)}
        {!draft.members.length && <p className="story-cast-empty">还没有成员。添加主角或配角后，勾选允许出场。</p>}

        <div className="story-cast-add"><button type="button" disabled={draft.members.length >= 12} onClick={() => add(createImmersiveGroupMember())}><Plus size={15} />手动添加配角</button><div><select aria-label="从已有角色卡添加" value={selectedCard} disabled={draft.members.length >= 12} onChange={event => setSelectedCard(event.target.value)}><option value="">从已有角色卡选择</option>{available.map(card => <option key={card.id} value={card.id}>{card.name}</option>)}</select><button type="button" disabled={!selectedCard || draft.members.length >= 12} onClick={() => { const card = available.find(item => item.id === selectedCard); if (!card) return; add({ ...createImmersiveGroupMember(card.name), identity: card.tag || '', personality: (card.personality || card.description || '').slice(0, 400) }); setSelectedCard(''); }}>添加</button></div></div>
        <p className="story-cast-note">只有勾选的成员会参与新的剧情群聊。人物设定与顺序用于本轮演绎；历史群聊保留原文。这里的群聊由当前聊天模型生成。</p>
        {error && <p className="story-cast-error" role="alert">{error}</p>}
      </div>
      <footer className="story-cast-footer"><button type="button" onClick={onClose}>取消</button><button type="button" className="story-cast-save" disabled={saving} onClick={() => void save()}>{saving ? '保存中…' : '保存设置'}</button></footer>
    </div>
  </div>, document.body);
};
