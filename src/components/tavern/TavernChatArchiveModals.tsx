import React, { useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { isNonComposingEnter } from '../../utils/ime';
import { Archive, Check, Copy, Download, GitBranch, IdCard, Pencil, Save, Search, Sparkles, Tag, Trash2, Upload, X } from 'lucide-react';
import { MAX_TAVERN_CHAT_ARCHIVES, type TavernChatArchive } from '../../core/tavern/tavernData';

const ARCHIVE_QUICK_TAGS = ['主线', '糖', '刀', '待续', '高光'] as const;

const ArchiveMessageMatches = React.lazy(() =>
  import('./MessageFinderPanel').then((m) => ({ default: m.ArchiveMessageMatches })),
);

export interface TavernFlashImageModalProps {
  viewingFlashImage: { url: string; ephemeral?: boolean; saveUrl?: string } | null;
  flashCountdown: number;
  onClose: () => void;
  onDownload: (url: string) => void;
}

export const TavernFlashImageModal: React.FC<TavernFlashImageModalProps> = ({
  viewingFlashImage,
  flashCountdown,
  onClose,
  onDownload,
}) => {
  if (!viewingFlashImage || typeof document === 'undefined') return null;
  return createPortal(
    <div className="fixed inset-0 z-[100] bg-black/95 backdrop-blur-xl flex flex-col items-center justify-center p-4 select-none">
      <div className="text-center space-y-2 mb-4">
        {viewingFlashImage.ephemeral ? (
          <>
            <div className="text-2xl font-black text-pink-400 animate-pulse">倒计时销毁：{flashCountdown} 秒</div>
            <p className="text-xs text-neutral-300">倒计时结束后会移除本地会话中的图片引用，但无法保证清除浏览器缓存。</p>
          </>
        ) : (
          <>
            <div className="text-lg font-black text-cyan-300">本地剧情图卡</div>
            <p className="text-xs text-neutral-300">由当前角色与剧情文字在本机排版生成，不是网络 AI 绘图。</p>
          </>
        )}
      </div>

      <div className="max-w-xs max-h-[60vh] rounded-3xl overflow-hidden border-2 border-pink-500 shadow-2xl shadow-pink-500/50">
        <img src={viewingFlashImage.url} alt="私密闪照" className="w-full h-full object-cover" />
      </div>
      {!viewingFlashImage.ephemeral && (
        <div className="mt-4 flex w-full max-w-xs gap-2">
          <button onClick={onClose} className="flex-1 rounded-xl border border-white/25 bg-neutral-800 py-2.5 text-xs font-bold text-white hover:bg-neutral-700">关闭</button>
          <button onClick={() => onDownload(viewingFlashImage.saveUrl || viewingFlashImage.url)} className="flex flex-1 items-center justify-center gap-1 rounded-xl bg-cyan-600 py-2.5 text-xs font-bold text-white"><Download className="h-4 w-4" />保存</button>
        </div>
      )}
    </div>,
    document.body,
  );
};

export interface TavernImagePreviewModalProps {
  imageUrl: string | null;
  onClose: () => void;
}

export const TavernImagePreviewModal: React.FC<TavernImagePreviewModalProps> = ({ imageUrl, onClose }) => {
  if (!imageUrl || typeof document === 'undefined') return null;
  return createPortal(
    <div
      onClick={onClose}
      className="fixed inset-0 z-[130] flex items-center justify-center bg-black/90 p-4 backdrop-blur-md cursor-zoom-out"
    >
      <button
        type="button"
        onClick={onClose}
        aria-label="关闭大图预览"
        className="absolute top-[calc(max(1rem,env(safe-area-inset-top)+0.5rem))] right-4 rounded-full border border-white/25 bg-black/75 p-2 text-white hover:bg-black/90"
      >
        <X className="w-5 h-5" />
      </button>
      <img
        src={imageUrl}
        alt="大图预览"
        className="max-h-[90vh] max-w-[90vw] rounded-2xl object-contain shadow-2xl"
      />
    </div>,
    document.body,
  );
};

export interface TavernArchivesModalProps {
  open: boolean;
  archives: TavernChatArchive[];
  filteredArchives: TavernChatArchive[];
  archiveById: Map<string, TavernChatArchive>;
  activeArchiveId: string | null;
  archiveSearch: string;
  normalizedArchiveSearch: string;
  archiveRenamingId: string | null;
  archiveRenameDraft: string;
  onChangeSearch: (q: string) => void;
  onTriggerImport: () => void;
  onSaveCurrent: () => void;
  onExportLibrary: () => void;
  onExportJsonl: () => void;
  onExportHtml?: () => void;
  onOpenBranchTree: () => void;
  onStartRename: (archive: TavernChatArchive) => void;
  onChangeRenameDraft: (val: string) => void;
  onCommitRename: (archive: TavernChatArchive) => void;
  onCancelRename?: () => void;
  onTogglePin: (archive: TavernChatArchive) => void;
  onUpdateTags?: (archive: TavernChatArchive, operation: { tag: string; action: 'add' | 'remove' }) => void;
  onDuplicate: (archive: TavernChatArchive) => void;
  onDelete: (archive: TavernChatArchive) => void;
  onRestore: (archive: TavernChatArchive) => void;
  onMerge: (archive: TavernChatArchive) => void;
  onExportSingle: (archive: TavernChatArchive) => void;
  onClose: () => void;
}

export const TavernArchivesModal: React.FC<TavernArchivesModalProps> = ({
  open,
  archives,
  filteredArchives,
  archiveById,
  activeArchiveId,
  archiveSearch,
  normalizedArchiveSearch,
  archiveRenamingId,
  archiveRenameDraft,
  onChangeSearch,
  onTriggerImport,
  onSaveCurrent,
  onExportLibrary,
  onExportJsonl,
  onExportHtml,
  onOpenBranchTree,
  onStartRename,
  onChangeRenameDraft,
  onCommitRename,
  onCancelRename,
  onTogglePin,
  onUpdateTags,
  onDuplicate,
  onDelete,
  onRestore,
  onMerge,
  onExportSingle,
  onClose,
}) => {
  const [selectedArchiveTag, setSelectedArchiveTag] = useState<string>('');
  const [editingTagsArchiveId, setEditingTagsArchiveId] = useState<string | null>(null);
  const [tagDraft, setTagDraft] = useState('');

  const allArchiveTags = useMemo(() => {
    const counts = new Map<string, number>();
    for (const a of archives) {
      for (const t of a.tags || []) {
        counts.set(t, (counts.get(t) || 0) + 1);
      }
    }
    return [...counts.entries()].sort((a, b) => b[1] - a[1]);
  }, [archives]);

  const visibleArchives = useMemo(() => {
    if (!selectedArchiveTag) return filteredArchives;
    return filteredArchives.filter((a) => (a.tags || []).includes(selectedArchiveTag));
  }, [filteredArchives, selectedArchiveTag]);

  if (!open || typeof document === 'undefined') return null;

  const addTagToArchive = (archive: TavernChatArchive, rawTag: string) => {
    if (!onUpdateTags) return;
    const clean = rawTag.trim().replace(/^#+/, '').trim().slice(0, 16);
    if (!clean) return;
    const existing = archive.tags || [];
    if (existing.some((t) => t.toLowerCase() === clean.toLowerCase()) || existing.length >= 8) return;
    onUpdateTags(archive, { tag: clean, action: 'add' });
    setTagDraft('');
  };

  const removeTagFromArchive = (archive: TavernChatArchive, tagToRemove: string) => {
    if (!onUpdateTags) return;
    onUpdateTags(archive, { tag: tagToRemove, action: 'remove' });
    if (selectedArchiveTag === tagToRemove && !archives.some((a) => a.id !== archive.id && (a.tags || []).includes(tagToRemove))) {
      setSelectedArchiveTag('');
    }
  };
  return createPortal(
    <div className="fixed inset-0 z-[95] flex items-center justify-center bg-black/60 p-3 backdrop-blur-md" onClick={onClose}>
      <div className="flex max-h-[85vh] supports-[height:100dvh]:max-h-[85dvh] w-full max-w-md flex-col overflow-hidden rounded-3xl border border-pink-200/90 bg-white/[0.98] backdrop-blur-2xl shadow-2xl" onClick={(e) => e.stopPropagation()}>
        <header className="border-b border-pink-100 px-4 py-3 bg-gradient-to-r from-pink-50/50 via-white to-rose-50/40">
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0 flex-1">
              <h3 className="flex items-center gap-1.5 text-sm font-black text-slate-800"><Archive className="h-4 w-4 shrink-0 text-pink-500" />剧情档案库</h3>
              <p className="mt-1 text-[10px] leading-relaxed text-slate-500">保存 {archives.length}/{MAX_TAVERN_CHAT_ARCHIVES} · 按本地容量保留完整剧情 · 本地图片不复制</p>
            </div>
            <div className="flex shrink-0 items-center gap-1.5">
              <button
                type="button"
                onClick={onOpenBranchTree}
                className="flex shrink-0 items-center gap-1 whitespace-nowrap rounded-xl border border-pink-200 bg-pink-50/90 px-2.5 py-2 text-[10px] font-black text-pink-700 hover:bg-pink-100 shadow-xs"
              >
                <GitBranch className="h-3.5 w-3.5 shrink-0" />
                分支树
              </button>
              <button onClick={onClose} aria-label="关闭剧情档案库" className="shrink-0 rounded-xl border border-pink-100 bg-white p-2 text-slate-500 hover:text-slate-800 hover:bg-pink-50 shadow-xs"><X className="h-4 w-4" /></button>
            </div>
          </div>
          <div className="mt-3 flex items-center gap-2">
            <label className="flex min-w-0 flex-1 items-center gap-2 rounded-xl border border-pink-200/80 bg-white px-3 py-2 shadow-xs">
              <Search className="h-3.5 w-3.5 shrink-0 text-slate-400" />
              <input value={archiveSearch} onChange={(event) => onChangeSearch(event.target.value)} placeholder="搜索标题或全部消息..." className="min-w-0 flex-1 bg-transparent text-[11px] text-slate-800 outline-none placeholder:text-slate-400" />
            </label>
            <button onClick={onTriggerImport} className="flex shrink-0 items-center gap-1 whitespace-nowrap rounded-xl border border-pink-200 bg-pink-50/80 px-2.5 py-2 text-[10px] font-bold text-pink-700 hover:bg-pink-100 shadow-xs"><Upload className="h-3.5 w-3.5 shrink-0" />导入</button>
          </div>
          <div className={`mt-2 grid gap-1.5 ${onExportHtml ? 'grid-cols-4' : 'grid-cols-3'}`}>
            <button onClick={onSaveCurrent} className="flex items-center justify-center gap-1 whitespace-nowrap rounded-xl bg-gradient-to-r from-pink-500 to-rose-500 px-1.5 py-2 text-[10px] font-black text-white shadow-sm shadow-pink-500/20 active:scale-95"><Save className="h-3.5 w-3.5 shrink-0" />保存当前</button>
            <button onClick={onExportLibrary} className="flex items-center justify-center gap-1 whitespace-nowrap rounded-xl bg-white border border-pink-200 px-1.5 py-2 text-[10px] font-black text-pink-700 hover:bg-pink-50 shadow-xs active:scale-95"><Download className="h-3.5 w-3.5 shrink-0" />导出库</button>
            <button onClick={onExportJsonl} className="flex items-center justify-center gap-1 whitespace-nowrap rounded-xl bg-violet-50 border border-violet-200 px-1.5 py-2 text-[10px] font-black text-violet-700 hover:bg-violet-100 shadow-xs active:scale-95"><Download className="h-3.5 w-3.5 shrink-0" />JSONL</button>
            {onExportHtml && (
              <button onClick={onExportHtml} title="导出单文件离线 HTML 电子书阅读器" className="flex items-center justify-center gap-1 whitespace-nowrap rounded-xl bg-emerald-50 border border-emerald-200 px-1.5 py-2 text-[10px] font-black text-emerald-700 hover:bg-emerald-100 shadow-xs active:scale-95">📖 HTML</button>
            )}
          </div>
          {allArchiveTags.length > 0 && (
            <div data-archive-tag-filter className="mt-2 flex flex-wrap items-center gap-1">
              <button
                type="button"
                onClick={() => setSelectedArchiveTag('')}
                className={`rounded-full px-2 py-0.5 text-[9px] font-bold transition ${
                  !selectedArchiveTag
                    ? 'bg-pink-600 text-white shadow-xs'
                    : 'border border-pink-200 bg-white text-slate-600 hover:bg-pink-50'
                }`}
              >
                全部标签 ({archives.length})
              </button>
              {allArchiveTags.map(([tag, count]) => (
                <button
                  key={tag}
                  type="button"
                  onClick={() => setSelectedArchiveTag(selectedArchiveTag === tag ? '' : tag)}
                  className={`rounded-full px-2 py-0.5 text-[9px] font-bold transition ${
                    selectedArchiveTag === tag
                      ? 'bg-violet-600 text-white shadow-xs'
                      : 'border border-violet-200 bg-violet-50/70 text-violet-700 hover:bg-violet-100'
                  }`}
                >
                  #{tag} ({count})
                </button>
              ))}
            </div>
          )}
        </header>

        <div data-allow-scroll="true" className="min-h-0 flex-1 space-y-2 overflow-y-auto p-3 pb-[max(0.75rem,env(safe-area-inset-bottom,0px))]">
          {visibleArchives.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-pink-200 p-7 text-center text-[11px] text-slate-500">
              {archives.length === 0 ? '还没有存档，可先保存当前会话。' : selectedArchiveTag ? `没有带 #${selectedArchiveTag} 标签的存档。` : '没有找到匹配的标题或消息。'}
            </div>
          ) : visibleArchives.map((archive) => {
            const parent = archive.parentArchiveId ? archiveById.get(archive.parentArchiveId) : undefined;
            const kindLabel = archive.kind === 'branch' ? '分支' : archive.kind === 'auto' ? '自动' : archive.kind === 'checkpoint' ? '检查点' : '存档';
            const kindClass = archive.kind === 'branch'
              ? 'bg-pink-100 text-pink-700 border border-pink-200'
              : archive.kind === 'auto'
                ? 'bg-cyan-100 text-cyan-700 border border-cyan-200'
                : archive.kind === 'checkpoint'
                  ? 'bg-emerald-100 text-emerald-700 border border-emerald-200'
                  : 'bg-amber-100 text-amber-700 border border-amber-200';
            return (
              <article key={archive.id} className={`rounded-2xl border p-3 transition-all ${activeArchiveId === archive.id ? 'border-pink-400 bg-pink-50/60 shadow-sm' : 'border-pink-100 bg-white shadow-xs'}`}>
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      {archive.pinned && <span className="rounded border border-amber-200 bg-amber-50 px-1.5 py-0.5 text-[8px] font-black text-amber-700">📌 置顶</span>}
                      <span className={`rounded px-1.5 py-0.5 text-[8px] font-black ${kindClass}`}>{kindLabel}</span>
                      {activeArchiveId === archive.id && <span className="rounded bg-pink-600 px-1.5 py-0.5 text-[8px] font-black text-white">当前来源</span>}
                      <span className="text-[9px] text-slate-500 font-mono">{new Date(archive.updatedAt).toLocaleString('zh-CN')}</span>
                    </div>
                    {archiveRenamingId === archive.id ? (
                      <div className="mt-2 flex gap-1.5">
                        <input
                          autoFocus
                          value={archiveRenameDraft}
                          onChange={(event) => onChangeRenameDraft(event.target.value)}
                          onKeyDown={(event) => {
                            if (isNonComposingEnter(event)) {
                              onCommitRename(archive);
                            } else if (event.key === 'Escape') {
                              event.preventDefault();
                              event.stopPropagation();
                              onCancelRename?.();
                            }
                          }}
                          maxLength={80}
                          className="min-w-0 flex-1 rounded-lg border border-pink-500 bg-white px-2 py-1.5 text-[11px] text-slate-800 outline-none"
                        />
                        <button onClick={() => onCommitRename(archive)} aria-label="保存存档名称" className="rounded-lg bg-pink-600 p-1.5 text-white"><Check className="h-3.5 w-3.5" /></button>
                        {onCancelRename && (
                          <button type="button" onClick={onCancelRename} aria-label="取消重命名" className="rounded-lg border border-slate-200 bg-white p-1.5 text-slate-500 hover:bg-slate-50"><X className="h-3.5 w-3.5" /></button>
                        )}
                      </div>
                    ) : (
                      <button onClick={() => onStartRename(archive)} className="mt-1.5 flex max-w-full items-center gap-1 text-left text-[11px] font-black text-slate-800 hover:text-pink-600" title="点击重命名"><span className="truncate">{archive.title}</span><Pencil className="h-3 w-3 shrink-0 text-slate-400" /></button>
                    )}
                    <p className="mt-1 text-[9px] text-slate-500">{archive.messages.length} 条消息{parent ? ` · 来自「${parent.title}」` : archive.parentArchiveId ? ' · 来源存档已删除' : ' · 根节点'}</p>
                    {((archive.tags && archive.tags.length > 0) || onUpdateTags) && (
                      <div className="mt-1.5 flex flex-wrap items-center gap-1">
                        {(archive.tags || []).map((tag) => (
                          <span
                            key={tag}
                            className="inline-flex items-center gap-0.5 rounded-full border border-violet-200 bg-violet-50 px-1.5 py-0.5 text-[8.5px] font-bold text-violet-700"
                          >
                            <button
                              type="button"
                              onClick={() => setSelectedArchiveTag(selectedArchiveTag === tag ? '' : tag)}
                              className="hover:underline"
                            >
                              #{tag}
                            </button>
                            {onUpdateTags && (
                              <button
                                type="button"
                                aria-label={`移除标签 ${tag}`}
                                onClick={() => removeTagFromArchive(archive, tag)}
                                className="ml-0.5 text-violet-400 hover:text-rose-500"
                              >
                                ×
                              </button>
                            )}
                          </span>
                        ))}
                        {onUpdateTags && (
                          <button
                            type="button"
                            onClick={() => {
                              setEditingTagsArchiveId(editingTagsArchiveId === archive.id ? null : archive.id);
                              setTagDraft('');
                            }}
                            className="inline-flex items-center gap-0.5 rounded-full border border-dashed border-pink-200 bg-white px-1.5 py-0.5 text-[8.5px] font-bold text-slate-500 hover:border-violet-300 hover:text-violet-600"
                          >
                            <Tag className="h-2.5 w-2.5" />
                            {editingTagsArchiveId === archive.id ? '收起' : '+ 标签'}
                          </button>
                        )}
                      </div>
                    )}
                    {onUpdateTags && editingTagsArchiveId === archive.id && (
                      <div className="mt-1.5 space-y-1.5 rounded-xl border border-violet-100 bg-violet-50/40 p-2">
                        <div className="flex items-center gap-1">
                          <input
                            type="text"
                            value={tagDraft}
                            maxLength={16}
                            onChange={(e) => setTagDraft(e.target.value)}
                            onKeyDown={(e) => {
                              if (isNonComposingEnter(e)) {
                                e.preventDefault();
                                addTagToArchive(archive, tagDraft);
                              }
                            }}
                            placeholder="输入标签名回车（如 主线/甜/刀）"
                            className="min-w-0 flex-1 rounded-lg border border-violet-200 bg-white px-2 py-1 text-[10px] text-slate-800 outline-none focus:border-violet-400"
                          />
                          <button
                            type="button"
                            onClick={() => addTagToArchive(archive, tagDraft)}
                            className="shrink-0 rounded-lg bg-violet-600 px-2 py-1 text-[9.5px] font-bold text-white"
                          >
                            添加
                          </button>
                        </div>
                        <div className="flex flex-wrap items-center gap-1">
                          {ARCHIVE_QUICK_TAGS.map((preset) => {
                            const exists = (archive.tags || []).some((t) => t.toLowerCase() === preset.toLowerCase());
                            return (
                              <button
                                key={preset}
                                type="button"
                                disabled={exists}
                                onClick={() => addTagToArchive(archive, preset)}
                                className={`rounded-full px-2 py-0.5 text-[8.5px] font-bold ${
                                  exists
                                    ? 'bg-slate-100 text-slate-400'
                                    : 'border border-violet-200 bg-white text-violet-700 hover:bg-violet-100'
                                }`}
                              >
                                +{preset}
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    )}
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      onClick={() => onTogglePin(archive)}
                      title={archive.pinned ? '取消置顶存档' : '置顶到档案库顶部 (ST 1.16 Pin)'}
                      aria-label={`${archive.pinned ? '取消置顶' : '置顶'}存档 ${archive.title}`}
                      className={`rounded-lg px-1.5 py-1 text-[11px] transition ${archive.pinned ? 'bg-amber-100 text-amber-700' : 'text-slate-400 hover:bg-amber-50 hover:text-amber-600'}`}
                    >
                      📌
                    </button>
                    <button onClick={() => onDuplicate(archive)} title="复制存档副本 (duplicateChat)" aria-label={`复制存档 ${archive.title}`} className="rounded-lg p-1.5 text-slate-400 hover:bg-amber-50 hover:text-amber-600"><Copy className="h-3.5 w-3.5" /></button>
                    <button onClick={() => onDelete(archive)} aria-label={`删除存档 ${archive.title}`} className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600"><Trash2 className="h-3.5 w-3.5" /></button>
                  </div>
                </div>
                {normalizedArchiveSearch && (
                  <React.Suspense fallback={null}>
                    <ArchiveMessageMatches key={normalizedArchiveSearch} messages={archive.messages} query={archiveSearch} />
                  </React.Suspense>
                )}
                <div className="mt-2 grid grid-cols-[1fr_auto_auto] gap-2">
                  <button onClick={() => onRestore(archive)} className="rounded-xl bg-gradient-to-r from-pink-500 to-rose-500 py-2 text-[10px] font-black text-white shadow-xs active:scale-95">从此处继续</button>
                  <button onClick={() => onMerge(archive)} title="将此存档消息拼接追加到当前对话末尾" aria-label={`合并存档 ${archive.title}`} className="rounded-xl border border-indigo-200 bg-indigo-50 px-2.5 text-[10px] font-black text-indigo-700 hover:bg-indigo-100 shadow-xs">🔗 合并</button>
                  <button onClick={() => onExportSingle(archive)} aria-label={`导出存档 ${archive.title}`} className="rounded-xl border border-pink-200 bg-white px-3 text-slate-700 hover:bg-pink-50 shadow-xs"><Download className="h-3.5 w-3.5" /></button>
                </div>
              </article>
            );
          })}
        </div>
      </div>
    </div>,
    document.body,
  );
};

export interface TavernCardExtractionModalProps {
  open: boolean;
  sourceItems: Array<{ id: string; role: 'user' | 'assistant' | 'system'; speakerLabel: string; content: string }>;
  selectedIds: string[];
  extractionPrompt: string;
  onToggleId: (id: string) => void;
  onChangePrompt: (val: string) => void;
  onConfirm: () => void;
  onClose: () => void;
}

export const TavernCardExtractionModal: React.FC<TavernCardExtractionModalProps> = ({
  open,
  sourceItems,
  selectedIds,
  extractionPrompt,
  onToggleId,
  onChangePrompt,
  onConfirm,
  onClose,
}) => {
  if (!open || typeof document === 'undefined') return null;
  return createPortal(
    <div className="fixed inset-0 z-[95] flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm" onClick={onClose}>
      <section className="flex max-h-[85vh] supports-[height:100dvh]:max-h-[85dvh] w-full max-w-md flex-col overflow-hidden rounded-3xl border border-pink-300 bg-white shadow-2xl" onClick={(e) => e.stopPropagation()}>
        <header className="flex items-start justify-between gap-3 border-b border-pink-100 px-4 py-3.5">
          <div>
            <h3 className="flex items-center gap-1.5 text-sm font-black text-slate-800"><IdCard className="h-4 w-4 text-pink-500" />从对话生成角色卡</h3>
            <p className="mt-1 text-[10px] leading-relaxed text-slate-500">勾选能代表角色的几条对话。AI 会据此创作新卡草稿，不会直接保存或改变当前角色。</p>
          </div>
          <button type="button" onClick={onClose} aria-label="关闭对话角色卡生成" className="rounded-xl p-2 text-slate-500 hover:bg-pink-50 hover:text-pink-600"><X className="h-4 w-4" /></button>
        </header>

        <div data-allow-scroll="true" className="min-h-0 flex-1 space-y-3 overflow-y-auto px-4 py-3">
          <div className="flex items-center justify-between text-[10px]">
            <span className="font-bold text-slate-600">选择对话素材</span>
            <span className="rounded-full bg-pink-50 px-2 py-1 font-bold text-pink-600">已选 {selectedIds.length}/12</span>
          </div>
          <div className="space-y-2">
            {sourceItems.map((message) => {
              const selected = selectedIds.includes(message.id);
              return (
                <button key={message.id} type="button" onClick={() => onToggleId(message.id)} className={`flex w-full items-start gap-2 rounded-2xl border p-2.5 text-left transition-colors ${selected ? 'border-pink-400 bg-pink-50' : 'border-slate-200 bg-white hover:border-pink-200'}`}>
                  <span className={`mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded border ${selected ? 'border-pink-500 bg-pink-500 text-white' : 'border-slate-300 bg-white text-transparent'}`}><Check className="h-3 w-3" /></span>
                  <span className="min-w-0">
                    <span className={`block text-[10px] font-black ${message.role === 'user' ? 'text-pink-600' : 'text-violet-600'}`}>{message.speakerLabel}</span>
                    <span className="mt-0.5 block line-clamp-3 text-[10px] leading-relaxed text-slate-600">{message.content}</span>
                  </span>
                </button>
              );
            })}
          </div>
          <label className="block text-[10px] font-bold text-slate-600">补充提示（可留空）
            <textarea value={extractionPrompt} onChange={(event) => onChangePrompt(event.target.value)} maxLength={2000} rows={3} placeholder="例如：提炼成偏悬疑的成年角色；强化冷静、克制的说话方式。" className="mt-1.5 w-full resize-none rounded-2xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs leading-relaxed text-slate-800 outline-none placeholder:text-slate-400 focus:border-pink-400 focus:bg-white" />
          </label>
        </div>

        <footer className="flex gap-2 border-t border-pink-100 px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom,0px))]">
          <button type="button" onClick={onClose} className="flex-1 rounded-xl border border-slate-200 py-2.5 text-xs font-bold text-slate-600">取消</button>
          <button type="button" onClick={onConfirm} disabled={selectedIds.length === 0} className="flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-gradient-to-r from-pink-500 to-fuchsia-500 py-2.5 text-xs font-black text-white shadow-lg shadow-pink-200 disabled:opacity-40"><Sparkles className="h-4 w-4" />生成角色卡草稿</button>
        </footer>
      </section>
    </div>,
    document.body,
  );
};

export type TavernSlashDialogState =
  | { kind: 'buttons'; prompt: string; labels: string[] }
  | { kind: 'input'; prompt: string; value: string };

export interface TavernSlashDialogModalProps {
  dialog: TavernSlashDialogState | null;
  onChangeInput: (val: string) => void;
  onResolve: (result: string | null) => void;
}

export const TavernSlashDialogModal: React.FC<TavernSlashDialogModalProps> = ({
  dialog,
  onChangeInput,
  onResolve,
}) => {
  if (!dialog || typeof document === 'undefined') return null;
  return createPortal(
    <div
      className="fixed inset-0 z-[135] flex items-center justify-center bg-black/55 p-4 backdrop-blur-sm"
      onClick={() => onResolve(null)}
    >
      <div
        className="max-h-[85vh] supports-[height:100dvh]:max-h-[85dvh] w-full max-w-sm overflow-y-auto rounded-3xl border border-pink-100 bg-white p-4 pb-[max(1rem,env(safe-area-inset-bottom,0px))] shadow-2xl space-y-3"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between gap-2">
          <span className="text-xs font-black text-slate-800">
            {dialog.kind === 'buttons' ? '🎭 剧情分支选择 (/buttons)' : '✏️ 脚本输入 (/input)'}
          </span>
          <button
            type="button"
            onClick={() => onResolve(null)}
            className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
        <p className="whitespace-pre-wrap text-[11px] leading-relaxed text-slate-600">{dialog.prompt}</p>
        {dialog.kind === 'buttons' ? (
          <div className="grid grid-cols-1 gap-1.5 max-h-60 overflow-y-auto">
            {dialog.labels.map((label, idx) => (
              <button
                key={`${idx}_${label}`}
                type="button"
                onClick={() => onResolve(label)}
                className="w-full rounded-xl border border-pink-200 bg-pink-50/70 px-3 py-2 text-left text-[11px] font-bold text-pink-900 hover:bg-pink-100 active:scale-[0.98] transition"
              >
                {label}
              </button>
            ))}
          </div>
        ) : (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              onResolve(dialog.value);
            }}
            className="space-y-2.5"
          >
            <input
              type="text"
              autoFocus
              value={dialog.value}
              onChange={(e) => onChangeInput(e.target.value)}
              className="w-full rounded-xl border border-pink-200 bg-slate-50 px-3 py-2 text-xs text-slate-800 outline-none focus:border-pink-400 focus:bg-white"
              placeholder="请输入…"
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => onResolve(null)}
                className="rounded-xl border border-slate-200 px-3 py-1.5 text-[10.5px] font-bold text-slate-600"
              >
                取消
              </button>
              <button
                type="submit"
                className="rounded-xl bg-gradient-to-r from-pink-500 to-rose-500 px-4 py-1.5 text-[10.5px] font-black text-white shadow-sm"
              >
                确认
              </button>
            </div>
          </form>
        )}
      </div>
    </div>,
    document.body,
  );
};
