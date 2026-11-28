import React, { useEffect, useRef, useState } from 'react';
import { Sparkles } from 'lucide-react';
import { useOverlayBack } from './useOverlayBack';
import { readImmersiveTemplateDefinition } from '../../core/tavern/immersiveTemplateLibrary';
import {
  IMMERSIVE_GROUP_PLAY, IMMERSIVE_SKETCH_PLAY, IMMERSIVE_TEMPLATE_CATEGORIES,
  type ImmersiveTemplate,
} from '../../core/tavern/immersiveTemplates';

interface Props {
  initial: ImmersiveTemplate;
  existing: boolean;
  resetLabel?: '恢复默认' | '删除模板';
  onSave: (draft: ImmersiveTemplate | null) => Promise<boolean>;
  onGenerate: (idea: string, signal: AbortSignal) => Promise<ImmersiveTemplate | null>;
  onCancel: () => void;
}

const columns = [['group', '来讯'], ['sketch', '场外片段'], ['memory', '记忆'], ['moves', '下一步']] as const;
const colorLabels = ['背景', '面板', '强调色'] as const;

export const ImmersiveTemplateEditor: React.FC<Props> = ({ initial, existing, resetLabel, onSave, onGenerate, onCancel }) => {
  const [draft, setDraft] = useState(initial);
  const [idea, setIdea] = useState('');
  const [busy, setBusy] = useState<'generate' | 'save' | null>(null);
  const [notice, setNotice] = useState('');
  const [confirming, setConfirming] = useState(false);
  const request = useRef<AbortController | null>(null);
  const saving = useRef(false);
  useEffect(() => () => request.current?.abort(), []);
  useOverlayBack(() => {
    if (busy !== 'save') onCancel();
  }, true);
  useOverlayBack(() => setConfirming(false), confirming);

  const generate = async () => {
    if (!idea.trim() || request.current || saving.current) return;
    const controller = new AbortController();
    request.current = controller;
    setBusy('generate');
    setNotice('');
    try {
      const result = await onGenerate(idea.trim(), controller.signal);
      if (controller.signal.aborted) return;
      if (result) {
        setDraft(result);
        setNotice('草稿已生成，可以修改后保存。');
      } else setNotice('AI 返回的模板缺少必需设置或配色对比不足，请重试。');
    } catch {
      if (!controller.signal.aborted) setNotice('AI 生成失败，请检查酒馆模型设置后重试。');
    } finally {
      request.current = null;
      if (!controller.signal.aborted) setBusy(null);
    }
  };

  const save = async (reset = false) => {
    if (saving.current || request.current) return;
    const parsed = reset ? null : readImmersiveTemplateDefinition(draft);
    if (!reset && !parsed) {
      setNotice('请填好模板名与栏目名，并选用深色背景、深色面板和清晰可见的浅色强调色。');
      return;
    }
    saving.current = true;
    setBusy('save');
    setNotice('');
    try {
      if (!await onSave(parsed)) setNotice('模板未能保存，请重试。');
    } catch {
      setNotice('模板未能保存，请重试。');
    } finally {
      saving.current = false;
      setBusy(null);
    }
  };

  return <section className="story-template-editor" aria-label={existing ? '编辑模板' : '自制模板'}>
    <div className="story-template-editor-heading">
      <h3>{existing ? '编辑模板' : '自制模板'}</h3>
      <button type="button" disabled={busy === 'save'} onClick={onCancel}>返回模板库</button>
    </div>
    <div className="story-template-ai">
      <label className="story-hub-field">让 AI 生成模板草稿<textarea value={idea} maxLength={600} rows={2} onChange={event => setIdea(event.target.value)} placeholder="例如：深青色修仙模板，按人物查传音，逐条翻修真消息" /></label>
      <button type="button" disabled={Boolean(busy) || !idea.trim()} onClick={() => void generate()}><Sparkles size={14} aria-hidden="true" />{busy === 'generate' ? '生成中…' : '生成草稿'}</button>
    </div>
    <fieldset disabled={Boolean(busy) || confirming}>
      <div className="story-template-form-grid">
        <label className="story-hub-field">模板名称<input value={draft.title} maxLength={24} onChange={event => setDraft({ ...draft, title: event.target.value })} /></label>
        <label className="story-hub-field">风格分类<select value={draft.category} onChange={event => setDraft({ ...draft, category: event.target.value as ImmersiveTemplate['category'] })}>
          {IMMERSIVE_TEMPLATE_CATEGORIES.map(category => <option key={category}>{category}</option>)}
        </select></label>
      </div>
      <div className="story-template-form-colors">{colorLabels.map((color, index) => <label className="story-hub-field" key={color}>{color}
        <input type="color" value={draft.colors[index]} onChange={event => {
          const colors: [string, string, string] = [...draft.colors];
          colors[index] = event.target.value;
          setDraft({ ...draft, colors });
        }} />
      </label>)}</div>
      <div className="story-template-form-grid">
        {columns.map(([key, label]) => <React.Fragment key={key}>
          <label className="story-hub-field">{label}栏目名<input value={draft[key][0]} maxLength={20} onChange={event => setDraft({ ...draft, [key]: [event.target.value, draft[key][1]] })} /></label>
          <label className="story-hub-field">{label}副标题<input value={draft[key][1]} maxLength={32} onChange={event => setDraft({ ...draft, [key]: [draft[key][0], event.target.value] })} /></label>
        </React.Fragment>)}
        <label className="story-hub-field">来讯玩法<select value={draft.groupPlay} onChange={event => setDraft({ ...draft, groupPlay: event.target.value as ImmersiveTemplate['groupPlay'] })}>
          {Object.entries(IMMERSIVE_GROUP_PLAY).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
        </select></label>
        <label className="story-hub-field">片段玩法<select value={draft.sketchPlay} onChange={event => setDraft({ ...draft, sketchPlay: event.target.value as ImmersiveTemplate['sketchPlay'] })}>
          {Object.entries(IMMERSIVE_SKETCH_PLAY).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
        </select></label>
      </div>
    </fieldset>
    {notice && <p className="story-hub-note" role="status">{notice}</p>}
    {confirming
      ? <div className="story-hub-actions"><button type="button" disabled={Boolean(busy)} onClick={() => setConfirming(false)}>取消</button><button type="button" disabled={Boolean(busy)} onClick={() => void save(true)}>确认{resetLabel}</button></div>
      : <div className="story-hub-actions">
        {resetLabel && <button type="button" disabled={Boolean(busy)} onClick={() => setConfirming(true)}>{resetLabel}</button>}
        <button type="button" className="story-hub-primary" disabled={Boolean(busy)} onClick={() => void save()}>{busy === 'save' ? '保存中…' : '保存模板'}</button>
      </div>}
  </section>;
};
