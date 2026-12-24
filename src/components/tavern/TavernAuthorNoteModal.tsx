import React, { useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Pencil, X } from 'lucide-react';
import { isNonComposingEnter } from '../../utils/ime';
import { TavernMacroAutocompletePopover } from './TavernMacroAutocomplete';
import {
  deleteCustomAuthorNoteTemplate,
  listAllAuthorNoteTemplates,
  saveCustomAuthorNoteTemplate,
  TAVERN_AUTHOR_NOTE_MAX_DEPTH,
  TAVERN_AUTHOR_NOTE_MAX_FREQUENCY,
  TAVERN_AUTHOR_NOTE_MAX_LENGTH,
  type TavernAuthorNoteCharPosition,
  type TavernAuthorNoteState,
} from '../../core/tavern/tavernAuthorNote';

export interface TavernAuthorNoteModalProps {
  open: boolean;
  onClose: () => void;
  authorNoteDraft: TavernAuthorNoteState;
  setAuthorNoteDraft: React.Dispatch<React.SetStateAction<TavernAuthorNoteState>>;
  nextAuthorNoteWillInject: boolean;
  authorNoteTemplatesVersion: number;
  setAuthorNoteTemplatesVersion: React.Dispatch<React.SetStateAction<number>>;
  onSave: () => void;
  onNotice: (message: string) => void;
}

export const TavernAuthorNoteModal: React.FC<TavernAuthorNoteModalProps> = ({
  open,
  onClose,
  authorNoteDraft,
  setAuthorNoteDraft,
  nextAuthorNoteWillInject,
  authorNoteTemplatesVersion,
  setAuthorNoteTemplatesVersion,
  onSave,
  onNotice,
}) => {
  const noteTextareaRef = useRef<HTMLTextAreaElement>(null);
  const [noteCursor, setNoteCursor] = useState(0);
  const [macroForceOpen, setMacroForceOpen] = useState(false);
  const [showSaveTplInput, setShowSaveTplInput] = useState(false);
  const [saveTplTitleDraft, setSaveTplTitleDraft] = useState('');
  if (!open || typeof document === 'undefined') return null;

  return createPortal(
    <div className="fixed inset-0 z-[95] flex items-center justify-center bg-black/60 p-3 backdrop-blur-sm" onClick={onClose}>
      <section className="flex max-h-[85vh] supports-[height:100dvh]:max-h-[85dvh] w-full max-w-md flex-col overflow-hidden rounded-3xl border border-amber-300 bg-white shadow-2xl" onClick={(e) => e.stopPropagation()}>
        <header className="flex items-start justify-between gap-3 border-b border-amber-100 bg-amber-50/40 px-4 py-3">
          <div className="min-w-0 flex-1">
            <h3 className="flex items-center gap-1.5 text-sm font-black text-slate-800"><Pencil className="h-4 w-4 shrink-0 text-amber-600" />作者注释 / 场景导演笔记</h3>
            <p className="mt-1 text-[10px] leading-relaxed text-slate-600">控制下一幕方向与文风，按角色独立保存，不写入聊天记录。</p>
          </div>
          <button onClick={onClose} aria-label="关闭作者注释" className="shrink-0 rounded-xl border border-amber-200/80 bg-white p-2 text-slate-500 hover:bg-amber-50 hover:text-slate-800"><X className="h-4 w-4" /></button>
        </header>

        <div data-allow-scroll="true" className="min-h-0 flex-1 space-y-3 overflow-y-auto p-4">
          <label className="flex items-center justify-between rounded-2xl border border-amber-200 bg-amber-50 px-3 py-2.5">
            <span><span className="block text-[11px] font-black text-[#4b2b12]">启用作者注释</span><span className="mt-0.5 block text-[9px] text-[#76502f]">关闭后保留内容，但不会发送给模型</span></span>
            <input type="checkbox" checked={authorNoteDraft.enabled} onChange={(event) => setAuthorNoteDraft({ ...authorNoteDraft, enabled: event.target.checked })} className="h-4 w-4 accent-amber-600" />
          </label>

          <div>
            <div className="mb-1 flex items-center justify-between"><label htmlFor="tavern-author-note" className="text-[10px] font-black text-slate-800">本轮导演要求（输入 &#123;&#123; 或 Ctrl+Space 联想宏）</label><span className="text-[9px] text-slate-500">{authorNoteDraft.note.length}/{TAVERN_AUTHOR_NOTE_MAX_LENGTH}</span></div>
            <textarea
              ref={noteTextareaRef}
              id="tavern-author-note"
              value={authorNoteDraft.note}
              onChange={(event) => {
                setNoteCursor(event.target.selectionStart ?? event.target.value.length);
                setMacroForceOpen(false);
                setAuthorNoteDraft({ ...authorNoteDraft, note: event.target.value.slice(0, TAVERN_AUTHOR_NOTE_MAX_LENGTH) });
              }}
              onKeyUp={(e) => setNoteCursor(e.currentTarget.selectionStart ?? 0)}
              onClick={(e) => setNoteCursor(e.currentTarget.selectionStart ?? 0)}
              onKeyDown={(e) => {
                if (e.ctrlKey && e.code === 'Space') {
                  e.preventDefault();
                  setNoteCursor(e.currentTarget.selectionStart ?? authorNoteDraft.note.length);
                  setMacroForceOpen(true);
                } else if (e.key === 'Escape' && macroForceOpen) {
                  setMacroForceOpen(false);
                }
              }}
              rows={7}
              placeholder="例如：下一幕转入雨夜车站；保持克制、悬疑的慢节奏；角色知道真相但暂时不说破；不要替玩家决定行动。"
              className="w-full resize-y rounded-2xl border border-amber-200 bg-white p-3 text-xs leading-relaxed text-slate-800 outline-none focus:border-amber-500"
            />
            <TavernMacroAutocompletePopover
              value={authorNoteDraft.note}
              cursorPos={noteCursor}
              forceOpen={macroForceOpen}
              onDismiss={() => setMacroForceOpen(false)}
              onSelect={(nextText, nextCursor) => {
                const clipped = nextText.slice(0, TAVERN_AUTHOR_NOTE_MAX_LENGTH);
                setAuthorNoteDraft({ ...authorNoteDraft, note: clipped });
                setMacroForceOpen(false);
                setNoteCursor(Math.min(nextCursor, clipped.length));
                window.requestAnimationFrame(() => {
                  noteTextareaRef.current?.focus();
                  noteTextareaRef.current?.setSelectionRange(nextCursor, nextCursor);
                });
              }}
            />
          </div>

          <div className="grid grid-cols-1 gap-3 rounded-2xl border border-amber-200/80 bg-amber-50/40 p-3">
            <div className="grid grid-cols-2 gap-2">
              <label className="text-[10px] font-bold text-slate-800">注入位置（ST 1.19）
                <select
                  value={authorNoteDraft.position || 'in_chat'}
                  onChange={(event) => setAuthorNoteDraft({ ...authorNoteDraft, position: event.target.value as TavernAuthorNoteState['position'] })}
                  className="mt-1 w-full rounded-xl border border-amber-200 bg-white px-2 py-1.5 text-[10px] text-slate-800"
                >
                  <option value="in_chat">聊天深度 @D</option>
                  <option value="before_scenario">场景设定之前</option>
                  <option value="after_scenario">场景设定之后</option>
                </select>
              </label>
              <label className="text-[10px] font-bold text-slate-800">注入角色
                <select
                  value={authorNoteDraft.role || 'system'}
                  onChange={(event) => setAuthorNoteDraft({ ...authorNoteDraft, role: event.target.value as TavernAuthorNoteState['role'] })}
                  className="mt-1 w-full rounded-xl border border-amber-200 bg-white px-2 py-1.5 text-[10px] text-slate-800"
                >
                  <option value="system">System</option>
                  <option value="user">User</option>
                  <option value="assistant">Assistant</option>
                </select>
              </label>
            </div>
            <label className="text-[10px] font-bold text-slate-800">与角色卡内置 depth_prompt 融合方式（ST chara_note_position）
              <select
                value={authorNoteDraft.characterNotePosition || 'after'}
                onChange={(event) => setAuthorNoteDraft({
                  ...authorNoteDraft,
                  characterNotePosition: event.target.value as TavernAuthorNoteCharPosition,
                })}
                className="mt-1 w-full rounded-xl border border-amber-200 bg-white px-2 py-1.5 text-[10px] text-slate-800"
              >
                <option value="after">追加在角色卡 depth_prompt 之后（默认）</option>
                <option value="before">前置在角色卡 depth_prompt 之前</option>
                <option value="replace">完全覆写角色卡内置 depth_prompt</option>
              </select>
            </label>
            <label className="flex items-start gap-2 text-[10px] font-bold text-amber-800 cursor-pointer">
              <input
                type="checkbox"
                checked={authorNoteDraft.scan === true}
                onChange={(event) => setAuthorNoteDraft({ ...authorNoteDraft, scan: event.target.checked })}
                className="mt-0.5 h-3.5 w-3.5 shrink-0 accent-amber-500"
              />
              <span>纳入世界书关键词扫描（作者注释中的词也可触发世界书，支持 &#123;&#123;char&#125;&#125;/&#123;&#123;getvar&#125;&#125; 宏）</span>
            </label>
            <label className="text-[10px] font-bold text-slate-800">注入深度：距最新消息 {authorNoteDraft.insertionDepth} 条
              <input aria-label="作者注释注入深度" type="range" min="0" max={TAVERN_AUTHOR_NOTE_MAX_DEPTH} value={authorNoteDraft.insertionDepth} onChange={(event) => setAuthorNoteDraft({ ...authorNoteDraft, insertionDepth: Number(event.target.value) })} className="mt-2 w-full accent-amber-500" />
              <span className="mt-1 block text-[9px] font-normal text-slate-500">0 表示紧贴最新消息；数值越大，注释越靠近较早的剧情。</span>
            </label>
            <label className="text-[10px] font-bold text-slate-800">注入频率：每 {authorNoteDraft.frequency} 轮（支持 `/note-interval`）
              <input aria-label="作者注释注入频率" type="range" min="1" max={TAVERN_AUTHOR_NOTE_MAX_FREQUENCY} value={authorNoteDraft.frequency} onChange={(event) => setAuthorNoteDraft({ ...authorNoteDraft, frequency: Number(event.target.value) })} className="mt-2 w-full accent-amber-500" />
              <span className="mt-1 block text-[9px] font-normal text-slate-500">按玩家发言轮数计算；设为 1 时每轮生效，设为 3 可每隔 3 轮提醒防脱敏。</span>
            </label>
          </div>

          <div className={`rounded-xl border px-3 py-2 text-[10px] font-bold ${nextAuthorNoteWillInject ? 'border-emerald-300 bg-emerald-50 text-emerald-700' : 'border-slate-200 bg-slate-50 text-slate-600'}`}>
            {nextAuthorNoteWillInject ? '下一条消息：将注入作者注释' : authorNoteDraft.note ? '下一条消息：未到设定轮次，不注入' : '填写导演要求后才会注入'}
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <p className="text-[10px] font-black text-slate-700">📚 导演模板库（内置 + 自定义）</p>
              {authorNoteDraft.note.trim() && (
                <button
                  type="button"
                  onClick={() => {
                    setSaveTplTitleDraft('');
                    setShowSaveTplInput((prev) => !prev);
                  }}
                  className="rounded-lg border border-amber-300 bg-amber-100/80 px-2 py-0.5 text-[9px] font-black text-amber-900 hover:bg-amber-200"
                >
                  ⭐ 存为模板
                </button>
              )}
            </div>
            {showSaveTplInput && (
              <div className="flex items-center gap-1.5 rounded-xl border border-amber-200 bg-amber-50/70 p-2">
                <input
                  type="text"
                  value={saveTplTitleDraft}
                  onChange={(e) => setSaveTplTitleDraft(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Escape') { setShowSaveTplInput(false); return; }
                    if (!isNonComposingEnter(e)) return;
                    e.preventDefault();
                    const title = saveTplTitleDraft.trim();
                    if (!title) return;
                    saveCustomAuthorNoteTemplate(title, authorNoteDraft.note.trim());
                    setAuthorNoteTemplatesVersion((v) => v + 1);
                    setShowSaveTplInput(false);
                    setSaveTplTitleDraft('');
                    onNotice(`已保存自定义作者注释模板「${title}」`);
                  }}
                  maxLength={40}
                  placeholder="输入模板名称（如：慢热悬疑风）"
                  className="min-w-0 flex-1 rounded-lg border border-amber-200 bg-white px-2.5 py-1 text-[10.5px] text-slate-800 outline-none focus:border-amber-400"
                />
                <button
                  type="button"
                  onClick={() => {
                    const title = saveTplTitleDraft.trim();
                    if (!title) return;
                    saveCustomAuthorNoteTemplate(title, authorNoteDraft.note.trim());
                    setAuthorNoteTemplatesVersion((v) => v + 1);
                    setShowSaveTplInput(false);
                    setSaveTplTitleDraft('');
                    onNotice(`已保存自定义作者注释模板「${title}」`);
                  }}
                  disabled={!saveTplTitleDraft.trim()}
                  className="rounded-lg bg-amber-500 px-2.5 py-1 text-[9.5px] font-black text-white disabled:opacity-40 hover:bg-amber-600"
                >
                  保存
                </button>
                <button
                  type="button"
                  onClick={() => setShowSaveTplInput(false)}
                  className="rounded-lg border border-amber-200 bg-white px-2 py-1 text-[9.5px] font-bold text-slate-500"
                >
                  取消
                </button>
              </div>
            )}
            <div key={authorNoteTemplatesVersion} className="flex flex-wrap gap-1.5">
              {listAllAuthorNoteTemplates().map((tpl) => (
                <span key={tpl.id} className="inline-flex items-center overflow-hidden rounded-lg border border-amber-200 bg-amber-50">
                  <button
                    type="button"
                    title={tpl.content}
                    onClick={() => setAuthorNoteDraft({
                      ...authorNoteDraft,
                      note: [authorNoteDraft.note, tpl.content].filter(Boolean).join('\n').slice(0, TAVERN_AUTHOR_NOTE_MAX_LENGTH),
                    })}
                    className="px-2 py-1 text-left text-[9.5px] font-bold text-[#76502f] hover:bg-amber-100"
                  >
                    {tpl.builtIn ? '✦ ' : '★ '}{tpl.title}
                  </button>
                  {!tpl.builtIn && (
                    <button
                      type="button"
                      aria-label={`删除模板 ${tpl.title}`}
                      onClick={() => {
                        deleteCustomAuthorNoteTemplate(tpl.id);
                        setAuthorNoteTemplatesVersion((v) => v + 1);
                      }}
                      className="border-l border-amber-200 px-1.5 py-1 text-[9px] font-black text-rose-500 hover:bg-rose-50"
                    >
                      ×
                    </button>
                  )}
                </span>
              ))}
            </div>
          </div>
        </div>

        <footer className="grid grid-cols-[auto_1fr] gap-2 border-t border-amber-100 bg-white px-4 py-3">
          <button onClick={() => setAuthorNoteDraft({ ...authorNoteDraft, note: '' })} className="rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-xs font-bold text-slate-600 hover:bg-slate-50">清空</button>
          <button onClick={onSave} className="rounded-xl bg-gradient-to-r from-amber-500 to-orange-500 py-2.5 text-xs font-black text-white">保存作者注释</button>
        </footer>
      </section>
    </div>,
    document.body,
  );
};
