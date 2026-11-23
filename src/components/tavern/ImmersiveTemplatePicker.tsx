import React, { useRef, useState } from 'react';
import { Check, Pencil, Plus } from 'lucide-react';
import { createCustomImmersiveTemplateId, MAX_CUSTOM_IMMERSIVE_TEMPLATES } from '../../core/tavern/immersiveTemplateLibrary';
import {
  BUILTIN_IMMERSIVE_TEMPLATE_IDS, DEFAULT_IMMERSIVE_TEMPLATE, IMMERSIVE_GROUP_PLAY, IMMERSIVE_SKETCH_PLAY,
  IMMERSIVE_TEMPLATE_CATEGORIES, getImmersiveTemplate, immersiveTemplateColors, isBuiltinImmersiveTemplate,
  type ImmersiveTemplate, type ImmersiveTemplateCategory, type ImmersiveTemplateId, type ImmersiveTemplateOverrides,
} from '../../core/tavern/immersiveTemplates';
import { ImmersiveTemplateEditor } from './ImmersiveTemplateEditor';
import './immersiveStory.css';

interface Props {
  selected: ImmersiveTemplateId;
  overrides: ImmersiveTemplateOverrides;
  ready: boolean;
  onApply: (id: ImmersiveTemplateId) => Promise<boolean>;
  onSave: (id: ImmersiveTemplateId, template: ImmersiveTemplate | null) => Promise<boolean>;
  onGenerate: (idea: string, signal: AbortSignal) => Promise<ImmersiveTemplate | null>;
}

const tileColors = (template: ImmersiveTemplate) => immersiveTemplateColors(template) as React.CSSProperties;

export const ImmersiveTemplatePicker: React.FC<Props> = ({ selected, overrides, ready, onApply, onSave, onGenerate }) => {
  const [category, setCategory] = useState<ImmersiveTemplateCategory | '全部' | '我的模板'>('全部');
  const [previewId, setPreviewId] = useState(selected);
  const [editing, setEditing] = useState<ImmersiveTemplateId | 'new' | null>(null);
  const [saving, setSaving] = useState(false);
  const [failed, setFailed] = useState(false);
  const pending = useRef(false);
  const modified = Object.keys(overrides) as ImmersiveTemplateId[];
  const custom = modified.filter(id => !isBuiltinImmersiveTemplate(id));
  const visible = [...BUILTIN_IMMERSIVE_TEMPLATE_IDS, ...custom].filter(id => (
    category === '全部' || (category === '我的模板' ? Boolean(overrides[id]) : getImmersiveTemplate(id, overrides).category === category)
  ));
  const activePreviewId = isBuiltinImmersiveTemplate(previewId) || overrides[previewId] ? previewId : DEFAULT_IMMERSIVE_TEMPLATE;
  const preview = getImmersiveTemplate(activePreviewId, overrides);

  const apply = async () => {
    if (pending.current || selected === activePreviewId) return;
    pending.current = true;
    setSaving(true);
    setFailed(false);
    try {
      setFailed(!await onApply(activePreviewId));
    } catch {
      setFailed(true);
    } finally {
      pending.current = false;
      setSaving(false);
    }
  };

  if (editing) {
    const isNew = editing === 'new';
    const initial = isNew ? { ...preview, title: '' } : getImmersiveTemplate(editing, overrides);
    const resetLabel = !isNew && overrides[editing]
      ? isBuiltinImmersiveTemplate(editing) ? '恢复默认' : '删除模板'
      : undefined;
    return <ImmersiveTemplateEditor key={editing} initial={initial} existing={!isNew} resetLabel={resetLabel}
      onCancel={() => setEditing(null)} onGenerate={onGenerate}
      onSave={async template => {
        const id = isNew ? createCustomImmersiveTemplateId() : editing;
        if (!await onSave(id, template)) return false;
        if (isNew) setCategory('我的模板');
        setPreviewId(template || isBuiltinImmersiveTemplate(id) ? id : DEFAULT_IMMERSIVE_TEMPLATE);
        setEditing(null);
        return true;
      }} />;
  }

  return <section className="story-template-picker" aria-label="沉浸剧情模板库">
    <div className="story-template-preview" style={tileColors(preview)}>
      <div className="story-template-preview-heading">
        <div><strong>{preview.title}</strong><span>{IMMERSIVE_GROUP_PLAY[preview.groupPlay]} · {IMMERSIVE_SKETCH_PLAY[preview.sketchPlay]}</span></div>
        <button type="button" className="story-template-apply" onClick={() => void apply()} disabled={saving || selected === activePreviewId}>
          {saving ? '保存中…' : selected === activePreviewId ? '使用中' : '应用模板'}
        </button>
      </div>
      <div className="story-template-preview-labels" aria-label="栏目名称预览">
        {['玩家状态栏', preview.group[0], preview.sketch[0], preview.memory[0], preview.moves[0]].map((label, index) => <span key={index}>{label}</span>)}
      </div>
      {failed && <p className="story-hub-error" role="alert">模板未能保存，请重试。</p>}
    </div>
    <div className="story-template-management">
      <button type="button" disabled={!ready || saving || custom.length >= MAX_CUSTOM_IMMERSIVE_TEMPLATES} onClick={() => setEditing('new')}><Plus size={14} />自制模板</button>
      <button type="button" disabled={!ready || saving} onClick={() => setEditing(activePreviewId)}><Pencil size={13} />编辑当前预览</button>
    </div>
    <nav className="story-template-filters" aria-label="模板分类">
      {(['全部', ...IMMERSIVE_TEMPLATE_CATEGORIES, '我的模板'] as const).map(label => <button key={label} type="button" aria-pressed={label === category} onClick={() => setCategory(label)}>{label}</button>)}
    </nav>
    {category === '我的模板' && !visible.length && <p className="story-hub-note">自制模板和修改过的内置模板会出现在这里。</p>}
    <div className="story-template-grid" aria-label="模板列表">
      {visible.map(id => {
        const template = getImmersiveTemplate(id, overrides);
        return <button key={id} type="button" className="story-template-tile" aria-pressed={id === activePreviewId} disabled={saving}
          onClick={() => { setPreviewId(id); setFailed(false); }} style={tileColors(template)}>
          <span className="story-template-swatch" aria-hidden="true"><i /><i /><i /></span>
          <strong>{template.title}</strong>
          {selected === id && <Check size={14} className="story-template-selected" aria-label="使用中" />}
        </button>;
      })}
    </div>
  </section>;
};
