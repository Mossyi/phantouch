// Wave 64 + 74: Gallery, card theme & imagine modals (TavernWallpaperModal split into ./TavernWallpaperModal)
import React, { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  Check,
  ChevronLeft,
  ChevronRight,
  Download,
  Image as ImageIcon,
  Palette,
  Pause,
  Play,
  Plus,
  RotateCcw,
  Sparkles,
  Trash2,
  UserCheck,
  X,
} from 'lucide-react';
import { useOverlayBack } from './useOverlayBack';
import {
  TAVERN_CARD_THEME_PRESETS,
  type TavernCardThemeOverride,
} from '../../core/tavern/tavernCardThemes';
import {
  composeImaginePrompt,
  getCardImagePrompt,
  listAllTavernImageStylePresets,
  loadTavernImageStyleSettings,
  saveCardImagePromptChecked,
  MAX_CARD_IMAGE_PROMPT_LENGTH,
  saveTavernImageStyleSettings,
  TAVERN_IMAGINE_MODES,
  type TavernImageStylePreset,
  type TavernImagineMode,
} from '../../core/tavern/tavernImageModes';

export interface TavernGalleryMediaItem {
  id: string;
  url: string;
  label: string;
  source: 'uploaded' | 'generated' | 'card_asset';
  timestamp?: number;
}

export interface TavernGalleryModalProps {
  open: boolean;
  cardName: string;
  items: TavernGalleryMediaItem[];
  onClose: () => void;
  onPreview: (url: string) => void;
  onDownload?: (url: string) => void;
  onSetWallpaper?: (url: string) => void;
  onSetAvatar?: (url: string) => void;
  onDeleteItems?: (ids: string[]) => void;
}

export const TavernGalleryModal: React.FC<TavernGalleryModalProps> = ({
  open,
  cardName,
  items,
  onClose,
  onPreview,
  onDownload,
  onSetWallpaper,
  onSetAvatar,
  onDeleteItems,
}) => {
  const [filter, setFilter] = useState<'all' | 'uploaded' | 'generated' | 'card_asset'>('all');
  const [sortBy, setSortBy] = useState<'newest' | 'oldest' | 'name'>('newest');
  const [lightboxIdx, setLightboxIdx] = useState<number | null>(null);
  const [slideshowPlaying, setSlideshowPlaying] = useState(false);
  useOverlayBack(() => {
    setSlideshowPlaying(false);
    setLightboxIdx(null);
  }, open && lightboxIdx !== null);
  const [selectMode, setSelectMode] = useState(false);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const touchStartXRef = React.useRef<number | null>(null);

  const visible = useMemo(() => {
    const filtered = filter === 'all' ? [...items] : items.filter((it) => it.source === filter);
    if (sortBy === 'name') {
      filtered.sort((a, b) => a.label.localeCompare(b.label, 'zh-Hans-CN'));
    } else if (sortBy === 'oldest') {
      filtered.sort((a, b) => (a.timestamp || 0) - (b.timestamp || 0));
    } else {
      filtered.sort((a, b) => (b.timestamp || 0) - (a.timestamp || 0));
    }
    return filtered;
  }, [items, filter, sortBy]);

  useEffect(() => {
    if (!open) {
      setLightboxIdx(null);
      setSlideshowPlaying(false);
      setSelectMode(false);
      setSelectedIds([]);
    }
  }, [open]);

  useEffect(() => {
    if (lightboxIdx !== null && visible.length === 0) {
      setLightboxIdx(null);
      setSlideshowPlaying(false);
    } else if (lightboxIdx !== null && lightboxIdx >= visible.length) {
      setLightboxIdx(Math.max(0, visible.length - 1));
    }
  }, [visible.length, lightboxIdx]);

  useEffect(() => {
    if (!open || lightboxIdx === null || !slideshowPlaying || visible.length <= 1) return;
    const timer = window.setInterval(() => {
      setLightboxIdx((cur) => (cur === null ? null : (cur + 1) % visible.length));
    }, 3500);
    return () => window.clearInterval(timer);
  }, [open, lightboxIdx, slideshowPlaying, visible.length]);

  useEffect(() => {
    if (!open || lightboxIdx === null) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        setSlideshowPlaying(false);
        setLightboxIdx(null);
      } else if (e.key === 'ArrowRight' && visible.length > 1) {
        setLightboxIdx((cur) => (cur === null ? 0 : (cur + 1) % visible.length));
      } else if (e.key === 'ArrowLeft' && visible.length > 1) {
        setLightboxIdx((cur) => (cur === null ? 0 : (cur - 1 + visible.length) % visible.length));
      } else if (e.key === ' ') {
        e.preventDefault();
        setSlideshowPlaying((v) => !v);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, lightboxIdx, visible.length]);

  if (!open) return null;

  const sourceBadge: Record<TavernGalleryMediaItem['source'], string> = {
    uploaded: '上传',
    generated: 'AI 生图',
    card_asset: '卡内素材',
  };

  const activeLightboxItem = lightboxIdx !== null ? visible[lightboxIdx] : null;
  const toggleSelectId = (id: string) => {
    setSelectedIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  const content = (
    <div
      className="fixed inset-0 z-[95] flex items-center justify-center bg-black/55 p-3 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        className="flex max-h-[86vh] w-full max-w-2xl flex-col overflow-hidden rounded-3xl border border-pink-100 bg-white shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-pink-100 bg-pink-50/60 px-4 py-3">
          <div className="flex items-center gap-2">
            <ImageIcon className="h-4 w-4 text-pink-500" />
            <span className="text-xs font-black text-slate-800">{cardName} · 媒体画廊 ({visible.length}/{items.length})</span>
          </div>
          <div className="flex items-center gap-1.5">
            {visible.length > 0 && (
              <button
                type="button"
                onClick={() => {
                  setLightboxIdx(0);
                  setSlideshowPlaying(visible.length > 1);
                }}
                className="flex items-center gap-1 rounded-xl border border-pink-200 bg-white px-2.5 py-1 text-[10px] font-bold text-pink-700 hover:bg-pink-50"
                title="全屏灯箱并自动幻灯片放映"
              >
                <Play className="h-3 w-3 fill-current" />幻灯片
              </button>
            )}
            {onDeleteItems && visible.some((it) => it.source !== 'card_asset') && (
              <button
                type="button"
                onClick={() => {
                  setSelectMode((v) => !v);
                  setSelectedIds([]);
                }}
                className={`rounded-xl border px-2.5 py-1 text-[10px] font-bold transition ${
                  selectMode
                    ? 'border-rose-300 bg-rose-50 text-rose-700'
                    : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                }`}
              >
                {selectMode ? '退出清理' : '多选清理'}
              </button>
            )}
            <button type="button" onClick={onClose} aria-label="关闭" className="rounded-xl p-1.5 text-slate-400 hover:bg-white hover:text-slate-700">
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 px-4 py-2">
          <div className="flex flex-wrap gap-1.5">
            {([
              ['all', '全部'],
              ['generated', 'AI 生图'],
              ['uploaded', '对话上传'],
              ['card_asset', '角色卡立绘/表情'],
            ] as const).map(([id, label]) => (
              <button
                key={id}
                type="button"
                onClick={() => setFilter(id)}
                className={`rounded-full px-2.5 py-0.5 text-[10px] font-bold transition ${
                  filter === id ? 'bg-pink-500 text-white' : 'border border-pink-100 bg-pink-50/60 text-pink-700'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
          <select
            aria-label="画廊排序方式"
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value as 'newest' | 'oldest' | 'name')}
            className="rounded-lg border border-slate-200 bg-white px-2 py-0.5 text-[10px] font-bold text-slate-600 outline-none"
          >
            <option value="newest">最新优先</option>
            <option value="oldest">最早优先</option>
            <option value="name">按名称 A-Z</option>
          </select>
        </div>

        {selectMode && onDeleteItems && (
          <div className="flex items-center justify-between gap-2 border-b border-rose-100 bg-rose-50/70 px-4 py-2 text-[10px]">
            <span className="font-bold text-rose-800">已选 {selectedIds.length} 张聊天/AI 生图素材</span>
            <button
              type="button"
              disabled={selectedIds.length === 0}
              onClick={() => {
                if (typeof window !== 'undefined' && typeof window.confirm === 'function'
                  && !window.confirm(`确定永久删除已选中的 ${selectedIds.length} 张聊天/AI 生图素材吗？此操作无法撤销。`)) {
                  return;
                }
                onDeleteItems(selectedIds);
                setSelectedIds([]);
                setSelectMode(false);
              }}
              className="flex items-center gap-1 rounded-xl bg-rose-600 px-3 py-1 font-black text-white disabled:opacity-40"
            >
              <Trash2 className="h-3 w-3" />删除所选
            </button>
          </div>
        )}

        <div className="overflow-y-auto p-4">
          {visible.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-slate-200 py-10 text-center text-xs text-slate-500">
              当前分类下还没有图片素材。
            </div>
          ) : (
            <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3">
              {visible.map((item, idx) => {
                const deletable = item.source !== 'card_asset';
                const checked = selectedIds.includes(item.id);
                return (
                  <div
                    key={item.id}
                    className={`group relative overflow-hidden rounded-2xl border bg-slate-50 transition ${
                      checked ? 'border-rose-400 ring-2 ring-rose-300/60' : 'border-pink-100'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => {
                        if (selectMode) {
                          if (deletable) toggleSelectId(item.id);
                          return;
                        }
                        setLightboxIdx(idx);
                      }}
                      className="block aspect-square w-full overflow-hidden"
                    >
                      <img src={item.url} alt={item.label} className="h-full w-full object-cover transition group-hover:scale-105" />
                    </button>
                    {selectMode && deletable && (
                      <span
                        className={`pointer-events-none absolute right-2 top-2 flex h-5 w-5 items-center justify-center rounded-full border text-[10px] font-black ${
                          checked ? 'border-rose-500 bg-rose-500 text-white' : 'border-white bg-black/45 text-white'
                        }`}
                      >
                        {checked ? '✓' : ''}
                      </span>
                    )}
                    <div className="flex items-center justify-between gap-1 bg-white/95 px-2 py-1.5">
                      <span className="truncate text-[9.5px] font-bold text-slate-700" title={item.label}>
                        {sourceBadge[item.source]} · {item.label}
                      </span>
                      <div className="flex shrink-0 items-center gap-0.5">
                        {onSetWallpaper && (
                          <button
                            type="button"
                            onClick={() => onSetWallpaper(item.url)}
                            aria-label="设为聊天壁纸"
                            title="一键设为聊天壁纸"
                            className="rounded-lg p-1 text-slate-500 hover:bg-sky-50 hover:text-sky-600"
                          >
                            <Sparkles className="h-3 w-3" />
                          </button>
                        )}
                        {onSetAvatar && (
                          <button
                            type="button"
                            onClick={() => onSetAvatar(item.url)}
                            aria-label="设为角色头像"
                            title="一键设为角色头像"
                            className="rounded-lg p-1 text-slate-500 hover:bg-violet-50 hover:text-violet-600"
                          >
                            <UserCheck className="h-3 w-3" />
                          </button>
                        )}
                        {onDownload && (
                          <button
                            type="button"
                            onClick={() => onDownload(item.url)}
                            aria-label="下载图片"
                            title="下载图片"
                            className="rounded-lg p-1 text-slate-500 hover:bg-pink-50 hover:text-pink-600"
                          >
                            <Download className="h-3 w-3" />
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );

  // Separate body portal: a lightbox is not part of the gallery stacking context.
  const lightbox = activeLightboxItem && lightboxIdx !== null && (
        <div
          className="fixed inset-0 z-[130] flex flex-col bg-slate-950/95 text-white backdrop-blur-md"
          onClick={(e) => {
            e.stopPropagation();
            setSlideshowPlaying(false);
            setLightboxIdx(null);
          }}
          onTouchStart={(e) => {
            touchStartXRef.current = e.touches[0]?.clientX ?? null;
          }}
          onTouchEnd={(e) => {
            const startX = touchStartXRef.current;
            const endX = e.changedTouches[0]?.clientX;
            touchStartXRef.current = null;
            if (startX === null || endX === undefined || visible.length <= 1) return;
            const dx = endX - startX;
            if (dx > 48) setLightboxIdx((lightboxIdx - 1 + visible.length) % visible.length);
            else if (dx < -48) setLightboxIdx((lightboxIdx + 1) % visible.length);
          }}
        >
          <div className="flex items-center justify-between gap-2 px-4 py-3" onClick={(e) => e.stopPropagation()}>
            <div className="min-w-0">
              <div className="truncate text-xs font-black">
                {sourceBadge[activeLightboxItem.source]} · {activeLightboxItem.label}
              </div>
              <div className="font-mono text-[10px] text-slate-400">
                {lightboxIdx + 1} / {visible.length}{slideshowPlaying ? ' · 幻灯片播放中 (3.5s)' : ''}
              </div>
            </div>
            <div className="flex items-center gap-1.5">
              {visible.length > 1 && (
                <button
                  type="button"
                  onClick={() => setSlideshowPlaying((v) => !v)}
                  className={`flex items-center gap-1 rounded-xl border px-2.5 py-1.5 text-[10.5px] font-bold ${
                    slideshowPlaying
                      ? 'border-pink-400 bg-pink-600 text-white'
                      : 'border-white/20 bg-white/10 text-white hover:bg-white/20'
                  }`}
                >
                  {slideshowPlaying ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
                  {slideshowPlaying ? '暂停轮播' : '自动轮播'}
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  setSlideshowPlaying(false);
                  setLightboxIdx(null);
                }}
                aria-label="关闭灯箱"
                className="rounded-xl border border-white/20 bg-white/10 p-1.5 hover:bg-white/20"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          </div>

          <div className="relative flex flex-1 items-center justify-center overflow-hidden px-10 py-2" onClick={(e) => e.stopPropagation()}>
            {visible.length > 1 && (
              <button
                type="button"
                aria-label="上一张"
                onClick={() => setLightboxIdx((lightboxIdx - 1 + visible.length) % visible.length)}
                className="absolute left-2 z-10 flex h-10 w-10 items-center justify-center rounded-full border border-white/20 bg-black/50 text-white hover:bg-black/75 active:scale-95"
              >
                <ChevronLeft className="h-5 w-5" />
              </button>
            )}
            <img
              src={activeLightboxItem.url}
              alt={activeLightboxItem.label}
              onClick={() => onPreview(activeLightboxItem.url)}
              className="max-h-full max-w-full rounded-2xl object-contain shadow-2xl"
            />
            {visible.length > 1 && (
              <button
                type="button"
                aria-label="下一张"
                onClick={() => setLightboxIdx((lightboxIdx + 1) % visible.length)}
                className="absolute right-2 z-10 flex h-10 w-10 items-center justify-center rounded-full border border-white/20 bg-black/50 text-white hover:bg-black/75 active:scale-95"
              >
                <ChevronRight className="h-5 w-5" />
              </button>
            )}
          </div>

          <div className="flex flex-wrap items-center justify-center gap-2 border-t border-white/10 bg-black/40 px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom,0px))]" onClick={(e) => e.stopPropagation()}>
            {onSetWallpaper && (
              <button
                type="button"
                onClick={() => onSetWallpaper(activeLightboxItem.url)}
                className="flex items-center gap-1 rounded-xl border border-sky-400/50 bg-sky-500/20 px-3 py-1.5 text-[11px] font-bold text-sky-200 hover:bg-sky-500/35"
              >
                <Sparkles className="h-3.5 w-3.5" />设为聊天壁纸
              </button>
            )}
            {onSetAvatar && (
              <button
                type="button"
                onClick={() => onSetAvatar(activeLightboxItem.url)}
                className="flex items-center gap-1 rounded-xl border border-violet-400/50 bg-violet-500/20 px-3 py-1.5 text-[11px] font-bold text-violet-200 hover:bg-violet-500/35"
              >
                <UserCheck className="h-3.5 w-3.5" />设为角色头像
              </button>
            )}
            {onDownload && (
              <button
                type="button"
                onClick={() => onDownload(activeLightboxItem.url)}
                className="flex items-center gap-1 rounded-xl border border-pink-400/50 bg-pink-500/20 px-3 py-1.5 text-[11px] font-bold text-pink-200 hover:bg-pink-500/35"
              >
                <Download className="h-3.5 w-3.5" />下载原图
              </button>
            )}
          </div>
        </div>
  );
  return typeof document !== 'undefined' ? <>{createPortal(content, document.body)}{lightbox && createPortal(lightbox, document.body)}</> : <>{content}{lightbox}</>;
};


// ============================================================
// 8. ST 1.19 剧情便签本（extensions/attachments/notepad.html）
// ============================================================

export interface TavernCardThemeModalProps {
  open: boolean;
  cardName: string;
  value: TavernCardThemeOverride | null;
  onSave: (next: TavernCardThemeOverride | null) => void;
  onClose: () => void;
}

export const TavernCardThemeModal: React.FC<TavernCardThemeModalProps> = ({
  open,
  cardName,
  value,
  onSave,
  onClose,
}) => {
  const [draft, setDraft] = useState<TavernCardThemeOverride>(() => value || {});

  useEffect(() => {
    if (open) setDraft(value ? { ...value } : {});
  }, [open, value]);

  const handleCloseWithGuard = () => {
    const baseline = value || {};
    const isDirty = JSON.stringify(draft) !== JSON.stringify(baseline);
    if (isDirty && typeof window !== 'undefined' && typeof window.confirm === 'function' && !window.confirm('角色专属主题与 CSS 有未保存修改，确定放弃并关闭吗？')) {
      return;
    }
    onClose();
  };
  useOverlayBack(handleCloseWithGuard, open);

  if (!open) return null;

  const updateField = <K extends keyof TavernCardThemeOverride>(key: K, nextVal: TavernCardThemeOverride[K]) => {
    setDraft((prev) => ({ ...prev, presetId: key === 'presetId' ? (nextVal as string) : prev.presetId, [key]: nextVal }));
  };

  const colorFields: Array<{ key: keyof TavernCardThemeOverride; label: string; fallback: string }> = [
    { key: 'accentColor', label: '主题强调色', fallback: '#ec4899' },
    { key: 'aiBubbleBg', label: 'AI 气泡底色', fallback: '#ffffff' },
    { key: 'aiBubbleText', label: 'AI 气泡字色', fallback: '#1e293b' },
    { key: 'userBubbleBg', label: '玩家气泡底色', fallback: '#fce7f3' },
    { key: 'userBubbleText', label: '玩家气泡字色', fallback: '#1e293b' },
    { key: 'dialogueColor', label: '台词引号色', fallback: '#db2777' },
    { key: 'italicsColor', label: '旁白斜体色', fallback: '#64748b' },
  ];

  const content = (
    <div
      className="fixed inset-0 z-[96] flex items-center justify-center bg-black/55 p-3 backdrop-blur-sm"
      onClick={handleCloseWithGuard}
    >
      <div
        className="flex max-h-[86vh] w-full max-w-lg flex-col overflow-hidden rounded-3xl border border-pink-100 bg-white shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-pink-100 bg-gradient-to-r from-pink-50/80 to-violet-50/70 px-4 py-3">
          <div className="flex items-center gap-2">
            <Palette className="h-4 w-4 text-pink-500" />
            <span className="text-xs font-black text-slate-800">角色专属主题与气泡样式 · {cardName}</span>
          </div>
          <button type="button" onClick={handleCloseWithGuard} aria-label="关闭" className="rounded-xl p-1.5 text-slate-400 hover:bg-white hover:text-slate-700">
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="overflow-y-auto p-4 space-y-4">
          <div className="space-y-1.5">
            <div className="text-[10.5px] font-black text-slate-700">一键精选皮肤预设（仅对当前角色生效）</div>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
              {TAVERN_CARD_THEME_PRESETS.map((preset) => {
                const active = draft.presetId === preset.id;
                return (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => setDraft({ ...preset.override, customCss: draft.customCss })}
                    className={`rounded-2xl border p-2.5 text-left transition ${
                      active
                        ? 'border-pink-400 bg-pink-50/70 shadow-xs'
                        : 'border-slate-200 bg-white hover:border-pink-200 hover:bg-slate-50'
                    }`}
                  >
                    <div className="flex items-center gap-2">
                      <span
                        className="h-3.5 w-3.5 shrink-0 rounded-full border border-black/10 shadow-xs"
                        style={{ backgroundColor: preset.swatch }}
                      />
                      <span className="text-[11px] font-black text-slate-800">{preset.name}</span>
                    </div>
                    <div className="mt-1 text-[9.5px] text-slate-500">{preset.badge}</div>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            <label className="space-y-1 text-[10px] font-bold text-slate-700">
              <span>对话排版模式</span>
              <select
                value={draft.chatDisplayMode || 'inherit'}
                onChange={(e) => updateField('chatDisplayMode', e.target.value as TavernCardThemeOverride['chatDisplayMode'])}
                className="w-full rounded-xl border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-[11px] text-slate-800 outline-none focus:border-pink-400 focus:bg-white"
              >
                <option value="inherit">继承全局设置</option>
                <option value="bubbles">气泡对话模式</option>
                <option value="document">轻小说文档模式</option>
                <option value="single">单屏视觉小说模式</option>
              </select>
            </label>
            <label className="space-y-1 text-[10px] font-bold text-slate-700">
              <span>头像外观形状</span>
              <select
                value={draft.avatarShape || 'inherit'}
                onChange={(e) => updateField('avatarShape', e.target.value as TavernCardThemeOverride['avatarShape'])}
                className="w-full rounded-xl border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-[11px] text-slate-800 outline-none focus:border-pink-400 focus:bg-white"
              >
                <option value="inherit">继承全局设置</option>
                <option value="circle">经典圆形头像</option>
                <option value="rounded">圆角方形头像</option>
                <option value="portrait">竖幅立绘卡</option>
              </select>
            </label>
          </div>

          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-[10px] font-bold text-slate-700">
              <span>气泡圆角弧度</span>
              <span className="font-mono text-pink-600">{draft.bubbleRadius ?? 18}px</span>
            </div>
            <input
              type="range"
              min={6}
              max={28}
              step={1}
              value={draft.bubbleRadius ?? 18}
              onChange={(e) => updateField('bubbleRadius', Number(e.target.value))}
              className="w-full accent-pink-500"
            />
          </div>

          <div className="space-y-1.5">
            <div className="text-[10.5px] font-black text-slate-700">精细调色盘（可选）</div>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
              {colorFields.map((field) => {
                const current = (draft[field.key] as string | undefined) || '';
                return (
                  <label key={field.key} className="flex items-center justify-between gap-1.5 rounded-xl border border-slate-200 bg-slate-50/70 px-2.5 py-1.5 text-[10px] font-bold text-slate-700">
                    <span className="truncate">{field.label}</span>
                    <div className="flex items-center gap-1">
                      <input
                        type="color"
                        value={current || field.fallback}
                        onChange={(e) => updateField(field.key, e.target.value as never)}
                        className="h-5 w-6 cursor-pointer rounded border-0 bg-transparent p-0"
                      />
                      {current && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.preventDefault();
                            updateField(field.key, undefined as never);
                          }}
                          className="text-[9px] text-slate-400 hover:text-rose-500"
                          title="清除该项配色"
                        >
                          ×
                        </button>
                      )}
                    </div>
                  </label>
                );
              })}
            </div>
          </div>

          <div className="space-y-1">
            <label className="text-[10px] font-black text-slate-700">角色专属补充 CSS（自动安全净化，禁用外部资源）</label>
            <textarea
              rows={3}
              value={draft.customCss || ''}
              onChange={(e) => updateField('customCss', e.target.value)}
              placeholder=".tavern-chat-root .liquid-bubble-ai { box-shadow: 0 8px 24px rgba(236,72,153,0.14); }"
              className="w-full rounded-2xl border border-slate-200 bg-slate-50/70 p-2.5 font-mono text-[10.5px] text-slate-800 outline-none focus:border-pink-400 focus:bg-white"
            />
          </div>
        </div>

        <div className="flex items-center justify-between gap-2 border-t border-pink-100 bg-slate-50/80 px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom,0px))]">
          <button
            type="button"
            onClick={() => {
              onSave(null);
              onClose();
            }}
            className="flex items-center gap-1 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-[10.5px] font-bold text-slate-600 hover:bg-rose-50 hover:text-rose-600"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            恢复全局默认
          </button>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleCloseWithGuard}
              className="rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-[10.5px] font-bold text-slate-600"
            >
              取消
            </button>
            <button
              type="button"
              onClick={() => {
                onSave(draft);
                onClose();
              }}
              className="flex items-center gap-1 rounded-xl bg-gradient-to-r from-pink-500 to-violet-500 px-4 py-1.5 text-[10.5px] font-black text-white shadow-sm active:scale-95"
            >
              <Check className="h-3.5 w-3.5" />
              保存此角色皮肤
            </button>
          </div>
        </div>
      </div>
    </div>
  );
  return typeof document !== 'undefined' ? createPortal(content, document.body) : content;
};

// ============================================================
// Wave 27: AI 伴聊多模式画图引擎 & 画风预设弹窗 (ST SD Imagine)
// ============================================================

export interface TavernImagineModalProps {
  open: boolean;
  cardId?: string;
  charName: string;
  charDescription?: string;
  scenario?: string;
  lastMessage?: string;
  userPersona?: string;
  generating: boolean;
  onGenerate: (params: {
    mode: TavernImagineMode;
    prompt: string;
    negativePrompt: string;
    styleName: string;
    setAsWallpaper?: boolean;
  }) => Promise<void> | void;
  onClose: () => void;
}

export const TavernImagineModal: React.FC<TavernImagineModalProps> = ({
  open,
  cardId,
  charName,
  charDescription,
  scenario,
  lastMessage,
  userPersona,
  generating,
  onGenerate,
  onClose,
}) => {
  const [styleSettings, setStyleSettings] = useState(() => loadTavernImageStyleSettings());
  const [mode, setMode] = useState<TavernImagineMode>('last');
  const [freeSubject, setFreeSubject] = useState('');
  const [cardAppearance, setCardAppearance] = useState(() => getCardImagePrompt(cardId));
  const [showAppearanceEditor, setShowAppearanceEditor] = useState(false);
  const [appearanceSaveFailed, setAppearanceSaveFailed] = useState(false);
  const [promptOverride, setEditedPrompt] = useState<string | null>(null);
  const [negativeOverride, setEditedNegative] = useState<string | null>(null);
  const [showNewStyleForm, setShowNewStyleForm] = useState(false);
  const [newStyleName, setNewStyleName] = useState('');
  const [newStylePrefix, setNewStylePrefix] = useState('');
  const [newStyleNeg, setNewStyleNeg] = useState('');

  useEffect(() => {
    if (!open) return;
    setCardAppearance(getCardImagePrompt(cardId));
    setAppearanceSaveFailed(false);
    setEditedPrompt(null);
    setEditedNegative(null);
  }, [open, cardId]);

  const allStyles = useMemo(() => listAllTavernImageStylePresets(styleSettings), [styleSettings]);
  const activeStyle: TavernImageStylePreset = useMemo(
    () => allStyles.find((s) => s.id === styleSettings.activeStyleId) || allStyles[0],
    [allStyles, styleSettings.activeStyleId],
  );

  const composed = useMemo(() => composeImaginePrompt({
    mode,
    cardId,
    cardAppearancePrompt: cardAppearance,
    charName,
    charDescription,
    scenario,
    lastMessage,
    userPersona,
    freeSubject,
    stylePreset: activeStyle,
  }), [mode, cardId, cardAppearance, charName, charDescription, scenario, lastMessage, userPersona, freeSubject, activeStyle]);

  const editedPrompt = promptOverride ?? composed.prompt;
  const editedNegative = negativeOverride ?? composed.negativePrompt;
  const updateAppearance = (field: 'positive' | 'negative', value: string, normalizeDraft = false) => {
    if (!cardId) return;
    const next = { ...cardAppearance, [field]: value.slice(0, MAX_CARD_IMAGE_PROMPT_LENGTH) };
    const result = saveCardImagePromptChecked(cardId, next);
    setCardAppearance(normalizeDraft ? result.prompt : next);
    setAppearanceSaveFailed(!result.saved);
  };

  if (!open) return null;

  const updateSettings = (patch: Partial<typeof styleSettings>) => {
    const saved = saveTavernImageStyleSettings({ ...styleSettings, ...patch });
    setStyleSettings(saved);
  };

  const handleAddCustomStyle = () => {
    const name = newStyleName.trim();
    if (!name || !newStylePrefix.trim()) return;
    const nextPreset: TavernImageStylePreset = {
      id: `custom_style_${Date.now()}`,
      name: name.slice(0, 40),
      badge: '自定义',
      prefix: newStylePrefix.trim().slice(0, 600),
      negative: newStyleNeg.trim().slice(0, 600),
    };
    const saved = saveTavernImageStyleSettings({
      ...styleSettings,
      activeStyleId: nextPreset.id,
      customStyles: [nextPreset, ...styleSettings.customStyles].slice(0, 20),
    });
    setStyleSettings(saved);
    setNewStyleName('');
    setNewStylePrefix('');
    setNewStyleNeg('');
    setShowNewStyleForm(false);
  };

  const handleRemoveCustomStyle = (id: string) => {
    const target = styleSettings.customStyles.find((s) => s.id === id);
    if (typeof window !== 'undefined' && typeof window.confirm === 'function'
      && !window.confirm(`确定删除自定义画风预设「${target?.name || id}」吗？`)) {
      return;
    }
    const remaining = styleSettings.customStyles.filter((s) => s.id !== id);
    const saved = saveTavernImageStyleSettings({
      ...styleSettings,
      activeStyleId: styleSettings.activeStyleId === id ? 'anime_rich' : styleSettings.activeStyleId,
      customStyles: remaining,
    });
    setStyleSettings(saved);
  };

  const effectivePrompt = (styleSettings.interactiveMode ? editedPrompt : composed.prompt).trim();
  const effectiveNeg = (styleSettings.interactiveMode ? editedNegative : composed.negativePrompt).trim();

  const content = (
    <div
      className="fixed inset-0 z-[120] flex items-end sm:items-center justify-center bg-slate-900/55 p-2 pb-[max(0.75rem,env(safe-area-inset-bottom,0px))] sm:p-4 backdrop-blur-xs"
      onClick={onClose}
    >
      <div
        className="flex max-h-[88vh] w-full max-w-lg flex-col overflow-hidden rounded-3xl border border-pink-200 bg-white shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-pink-100 bg-gradient-to-r from-pink-50 via-violet-50 to-sky-50 px-4 py-3">
          <div className="flex items-center gap-2">
            <ImageIcon className="h-4 w-4 text-pink-600" />
            <div>
              <h3 className="text-xs font-black text-slate-800">AI 伴聊多模式画图引擎（/imagine）</h3>
              <p className="text-[9.5px] text-slate-500">支持 6 种取景模式、画风预设库、生图前精修与一键设聊天壁纸</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="关闭画图弹窗"
            className="rounded-xl p-1 text-slate-400 hover:bg-white/80 hover:text-slate-700"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div data-allow-scroll="true" className="flex-1 space-y-3 overflow-y-auto p-4 text-slate-700">
          {/* 1. 6 种取景模式 */}
          <div className="space-y-1.5">
            <div className="text-[10.5px] font-black text-slate-700">1. 选择取景模式</div>
            <div className="grid grid-cols-3 gap-1.5">
              {TAVERN_IMAGINE_MODES.map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => setMode(m.id)}
                  className={`rounded-2xl border p-2 text-left transition ${
                    mode === m.id
                      ? 'border-pink-400 bg-pink-50 text-pink-800 shadow-xs'
                      : 'border-slate-200 bg-white text-slate-700 hover:border-pink-200 hover:bg-pink-50/40'
                  }`}
                >
                  <div className="flex items-center gap-1 text-[10.5px] font-black">
                    <span>{m.icon}</span>
                    <span className="truncate">{m.shortLabel}</span>
                  </div>
                  <p className="mt-0.5 line-clamp-2 text-[8.5px] leading-snug text-slate-500">{m.description}</p>
                </button>
              ))}
            </div>
          </div>

          {/* 自由词输入 */}
          {mode === 'free_extend' && (
            <div className="space-y-1">
              <label className="text-[10px] font-black text-slate-700">自由画面描述词（中文或英文均可）</label>
              <input
                value={freeSubject}
                onChange={(e) => setFreeSubject(e.target.value)}
                placeholder="例如：雨夜霓虹街角打着透明雨伞回眸微笑"
                className="w-full rounded-xl border border-pink-200 bg-white px-3 py-2 text-xs text-slate-800 outline-none focus:border-pink-400"
              />
            </div>
          )}

          {/* 2. 画风预设库 */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <span className="text-[10.5px] font-black text-slate-700">2. 画风预设库</span>
              <button
                type="button"
                onClick={() => setShowNewStyleForm((v) => !v)}
                className="flex items-center gap-1 rounded-lg border border-violet-200 bg-violet-50 px-2 py-0.5 text-[9.5px] font-bold text-violet-700 hover:bg-violet-100"
              >
                <Plus className="h-3 w-3" />
                {showNewStyleForm ? '收起' : '新增画风'}
              </button>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {allStyles.map((style) => {
                const selected = activeStyle.id === style.id;
                return (
                  <div
                    key={style.id}
                    className={`inline-flex items-center rounded-xl border text-[10px] font-bold transition ${
                      selected
                        ? 'border-violet-400 bg-violet-600 text-white shadow-xs'
                        : 'border-slate-200 bg-white text-slate-700 hover:border-violet-300'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => updateSettings({ activeStyleId: style.id })}
                      className="px-2.5 py-1 text-left"
                    >
                      <span>{style.name}</span>
                      <span className={`ml-1 text-[8.5px] ${selected ? 'text-violet-100' : 'text-slate-400'}`}>
                        {style.badge}
                      </span>
                    </button>
                    {!style.builtIn && (
                      <button
                        type="button"
                        onClick={() => handleRemoveCustomStyle(style.id)}
                        aria-label={`删除画风 ${style.name}`}
                        className={`pr-2 text-[10px] ${selected ? 'text-violet-100 hover:text-white' : 'text-slate-400 hover:text-rose-500'}`}
                      >
                        ×
                      </button>
                    )}
                  </div>
                );
              })}
            </div>

            {showNewStyleForm && (
              <div className="space-y-1.5 rounded-2xl border border-violet-200 bg-violet-50/50 p-2.5">
                <input
                  value={newStyleName}
                  onChange={(e) => setNewStyleName(e.target.value)}
                  placeholder="画风名称（如：赛博霓虹厚涂）"
                  className="w-full rounded-xl border border-violet-200 bg-white px-2.5 py-1.5 text-[11px] outline-none"
                />
                <input
                  value={newStylePrefix}
                  onChange={(e) => setNewStylePrefix(e.target.value)}
                  placeholder="正面画风起手词（英文 tag，逗号分隔）"
                  className="w-full rounded-xl border border-violet-200 bg-white px-2.5 py-1.5 font-mono text-[10.5px] outline-none"
                />
                <input
                  value={newStyleNeg}
                  onChange={(e) => setNewStyleNeg(e.target.value)}
                  placeholder="负向提示词（可选）"
                  className="w-full rounded-xl border border-violet-200 bg-white px-2.5 py-1.5 font-mono text-[10.5px] outline-none"
                />
                <button
                  type="button"
                  disabled={!newStyleName.trim() || !newStylePrefix.trim()}
                  onClick={handleAddCustomStyle}
                  className="w-full rounded-xl bg-violet-600 py-1.5 text-[10.5px] font-black text-white disabled:opacity-40"
                >
                  保存并应用自定义画风
                </button>
              </div>
            )}
          </div>

          {/* 2.5 角色专属固定外貌词（跨轮防换头） + 对话自然语言触发生图 */}
          {cardId && (
            <div className="space-y-1.5 rounded-2xl border border-pink-200/80 bg-pink-50/40 p-2.5">
              <div className="flex items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={() => setShowAppearanceEditor((v) => !v)}
                  className="flex items-center gap-1.5 text-left text-[10.5px] font-black text-pink-800"
                >
                  <span>🎨 角色固定外貌词（防跨轮换头）</span>
                  {!appearanceSaveFailed && (cardAppearance.positive || cardAppearance.negative) && (
                    <span className="rounded-full bg-pink-500 px-1.5 py-0.5 text-[8.5px] font-bold text-white">已锁定</span>
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => setShowAppearanceEditor((v) => !v)}
                  className="rounded-lg border border-pink-200 bg-white px-2 py-0.5 text-[9.5px] font-bold text-pink-700 hover:bg-pink-50"
                >
                  {showAppearanceEditor ? '收起' : '编辑外貌锁'}
                </button>
              </div>
              {appearanceSaveFailed && <p role="alert" className="text-[10px] text-rose-700">外貌锁未保存，当前只在此弹窗生效。</p>}
              {showAppearanceEditor ? (
                <div className="space-y-1.5 pt-1">
                  <textarea
                    rows={2}
                    value={cardAppearance.positive}
                    maxLength={MAX_CARD_IMAGE_PROMPT_LENGTH}
                    onChange={(e) => updateAppearance('positive', e.target.value)}
                    onBlur={(e) => updateAppearance('positive', e.target.value, true)}
                    placeholder="角色固定外貌/发色/瞳色/服饰提示词（如：silver long hair, crimson eyes, gothic black lace dress）"
                    className="w-full rounded-xl border border-pink-200 bg-white p-2 font-mono text-[10px] text-slate-800 outline-none focus:border-pink-400"
                  />
                  <input
                    value={cardAppearance.negative}
                    maxLength={MAX_CARD_IMAGE_PROMPT_LENGTH}
                    onChange={(e) => updateAppearance('negative', e.target.value)}
                    onBlur={(e) => updateAppearance('negative', e.target.value, true)}
                    placeholder="角色专属负向词（可选，如：short hair, glasses, modern clothes）"
                    className="w-full rounded-xl border border-pink-200 bg-white px-2.5 py-1.5 font-mono text-[10px] text-slate-700 outline-none focus:border-pink-400"
                  />
                  <p className="text-[9px] text-slate-500">自动保存于「{charName}」名下，每次人物出图自动注入（场景空镜自动跳过）。</p>
                </div>
              ) : (
                <p className="truncate font-mono text-[9px] text-slate-500">
                  {cardAppearance.positive ? `正面锁：${cardAppearance.positive}` : '未设置固定外貌词，点右侧「编辑外貌锁」锁定角色发色/瞳色/穿搭'}
                </p>
              )}
            </div>
          )}

          <label className="flex items-center justify-between gap-2 rounded-2xl border border-sky-200/80 bg-sky-50/50 px-3 py-2 text-[10.5px] font-bold text-sky-900 cursor-pointer">
            <span>
              💬 对话自然语言触发生图（说「发张自拍」「画一张…」自动伴聊出图）
            </span>
            <input
              type="checkbox"
              checked={styleSettings.naturalChatTrigger === true}
              onChange={(e) => updateSettings({ naturalChatTrigger: e.target.checked })}
              className="h-3.5 w-3.5 shrink-0 accent-sky-600"
            />
          </label>

          {/* 3. 交互式 Prompt 精修模式 */}
          <div className="space-y-1.5 rounded-2xl border border-slate-200 bg-slate-50/75 p-3">
            <label className="flex items-center justify-between text-[10.5px] font-black text-slate-700">
              <span>3. 生图前手动精修 Prompt（Interactive Mode）</span>
              <input
                type="checkbox"
                checked={styleSettings.interactiveMode}
                onChange={(e) => updateSettings({ interactiveMode: e.target.checked })}
                className="accent-pink-500"
              />
            </label>
            {styleSettings.interactiveMode ? (
              <div className="space-y-1.5">
                <textarea
                  rows={3}
                  value={editedPrompt}
                  onChange={(e) => setEditedPrompt(e.target.value)}
                  className="w-full rounded-xl border border-pink-200 bg-white p-2 font-mono text-[10px] leading-relaxed text-slate-800 outline-none focus:border-pink-400"
                />
                <input
                  value={editedNegative}
                  onChange={(e) => setEditedNegative(e.target.value)}
                  placeholder="负向词（Negative Prompt）"
                  className="w-full rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 font-mono text-[10px] text-slate-600 outline-none"
                />
                {(promptOverride !== null || negativeOverride !== null) && (
                  <button type="button" onClick={() => { setEditedPrompt(null); setEditedNegative(null); }}
                    className="text-[10px] font-bold text-pink-700">恢复推荐提示词</button>
                )}
              </div>
            ) : (
              <p className="line-clamp-3 rounded-xl bg-white/90 px-2.5 py-1.5 font-mono text-[9.5px] leading-relaxed text-slate-500">
                {composed.prompt}
              </p>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-pink-100 bg-slate-50/90 px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom,0px))]">
          {mode === 'background' ? (
            <button
              type="button"
              disabled={generating || !effectivePrompt}
              onClick={() => void onGenerate({
                mode,
                prompt: effectivePrompt,
                negativePrompt: effectiveNeg,
                styleName: activeStyle.name,
                setAsWallpaper: true,
              })}
              className="flex flex-1 items-center justify-center gap-1 rounded-xl border border-sky-300 bg-sky-50 px-3 py-2 text-[10.5px] font-black text-sky-700 hover:bg-sky-100 disabled:opacity-40 active:scale-95"
            >
              <Sparkles className="h-3.5 w-3.5" />
              {generating ? '绘制中…' : '🖼️ 生成并设为聊天壁纸'}
            </button>
          ) : (
            <span className="text-[9.5px] text-slate-400">命令快捷：/imagine face / bg / free ...</span>
          )}
          <button
            type="button"
            disabled={generating || !effectivePrompt}
            onClick={() => void onGenerate({
              mode,
              prompt: effectivePrompt,
              negativePrompt: effectiveNeg,
              styleName: activeStyle.name,
              setAsWallpaper: false,
            })}
            className="flex flex-1 items-center justify-center gap-1 rounded-xl bg-gradient-to-r from-pink-500 via-rose-500 to-violet-500 px-4 py-2 text-[10.5px] font-black text-white shadow-sm disabled:opacity-40 active:scale-95"
          >
            <ImageIcon className="h-3.5 w-3.5" />
            {generating ? '正在生成画面…' : '🎨 立即生成并插入对话'}
          </button>
        </div>
      </div>
    </div>
  );
  return typeof document !== 'undefined' ? createPortal(content, document.body) : content;
};


// ============================================================
// ST 1.19 可视化「宏指令浏览器 & 实时沙盒预览 (MacroBrowser)」
// ============================================================
