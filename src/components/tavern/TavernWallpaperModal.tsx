// Wave 74: Wallpaper & scene background modal extracted from TavernVisualToolsModals.tsx (zero-circular)
import React, { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  Check,
  Image as ImageIcon,
  Plus,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import {
  isTavernVideoWallpaperMime,
  MAX_TAVERN_VIDEO_WALLPAPER_BYTES,
  normalizeSceneWallpaper,
} from '../../core/tavern/tavernData';
import {
  isVideoBackgroundUrl,
  type TavernSceneBackground,
} from '../../core/tavern/tavernBackgrounds';
import {
  buildWallpaperFilterCss,
  buildWallpaperVignetteBackground,
  listWallpaperFolders,
  loadTavernWallpaperFilters,
  pickRandomBackgroundInFolder,
  saveTavernWallpaperFilters,
  setSceneBackgroundFolder,
  togglePinnedSceneBackground,
  type TavernWallpaperFilterConfig,
} from '../../core/tavern/tavernWallpaperFilters';
import { createStoredWallpaper } from '../../core/tavern/tavernImageStorage';
import {
  extractDominantRgbFromImageUrl,
  generateThemePaletteFromRgb,
  type GeneratedWallpaperThemePalette,
} from '../../core/tavern/tavernThemeGenerator';

const BUILTIN_SCENE_WALLPAPERS: Array<{ id: string; label: string; url: string }> = [
  {
    id: 'starry_tavern',
    label: '星夜酒馆',
    url: `data:image/svg+xml;utf8,${encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="800" height="1200" viewBox="0 0 800 1200"><defs><radialGradient id="g" cx="50%" cy="22%" r="78%"><stop offset="0%" stop-color="#4c1d95"/><stop offset="52%" stop-color="#1e1b4b"/><stop offset="100%" stop-color="#090d1f"/></radialGradient></defs><rect width="800" height="1200" fill="url(#g)"/><circle cx="150" cy="180" r="2.2" fill="#fde68a" opacity="0.85"/><circle cx="620" cy="140" r="1.8" fill="#fef3c7" opacity="0.75"/><circle cx="480" cy="260" r="2.5" fill="#fbcfe8" opacity="0.7"/><circle cx="290" cy="320" r="1.6" fill="#e0e7ff" opacity="0.8"/><circle cx="710" cy="390" r="2" fill="#fde68a" opacity="0.65"/></svg>')}`,
  },
  {
    id: 'sakura_dusk',
    label: '樱花暮色',
    url: `data:image/svg+xml;utf8,${encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="800" height="1200" viewBox="0 0 800 1200"><defs><linearGradient id="g" x1="0%" y1="0%" x2="100%" y2="100%"><stop offset="0%" stop-color="#831843"/><stop offset="45%" stop-color="#be185d"/><stop offset="100%" stop-color="#1e1b4b"/></linearGradient></defs><rect width="800" height="1200" fill="url(#g)"/><ellipse cx="220" cy="260" rx="180" ry="180" fill="#f9a8d4" opacity="0.16"/><ellipse cx="640" cy="880" rx="240" ry="240" fill="#f472b6" opacity="0.14"/></svg>')}`,
  },
  {
    id: 'parchment_glow',
    label: '古卷微光',
    url: `data:image/svg+xml;utf8,${encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="800" height="1200" viewBox="0 0 800 1200"><defs><radialGradient id="g" cx="50%" cy="35%" r="80%"><stop offset="0%" stop-color="#78350f"/><stop offset="55%" stop-color="#451a03"/><stop offset="100%" stop-color="#1c1917"/></radialGradient></defs><rect width="800" height="1200" fill="url(#g)"/><circle cx="400" cy="360" r="260" fill="#fbbf24" opacity="0.1"/></svg>')}`,
  },
  {
    id: 'abyss_teal',
    label: '深海星渊',
    url: `data:image/svg+xml;utf8,${encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="800" height="1200" viewBox="0 0 800 1200"><defs><linearGradient id="g" x1="0%" y1="0%" x2="0%" y2="100%"><stop offset="0%" stop-color="#0f766e"/><stop offset="48%" stop-color="#115e59"/><stop offset="100%" stop-color="#042f2e"/></linearGradient></defs><rect width="800" height="1200" fill="url(#g)"/><ellipse cx="520" cy="220" rx="220" ry="140" fill="#5eead4" opacity="0.12"/></svg>')}`,
  },
];

export interface TavernWallpaperModalProps {
  open: boolean;
  charName: string;
  cardId?: string;
  wallpaper?: string;
  overlay?: number;
  fit?: 'cover' | 'contain';
  blur?: number;
  sceneBackgrounds?: TavernSceneBackground[];
  autoBgSwitch?: boolean;
  onUpdateSceneBackgrounds?: (items: TavernSceneBackground[]) => void;
  onToggleAutoBgSwitch?: (enabled: boolean) => void;
  onApplyThemePalette?: (palette: GeneratedWallpaperThemePalette) => void;
  onSave: (
    nextWallpaper: string | undefined,
    nextOverlay: number,
    nextFit?: 'cover' | 'contain',
    nextBlur?: number,
  ) => Promise<boolean>;
  onClose: () => void;
}

export const TavernWallpaperModal: React.FC<TavernWallpaperModalProps> = ({
  open,
  charName,
  cardId,
  wallpaper,
  overlay = 0.65,
  fit = 'cover',
  blur = 2,
  sceneBackgrounds = [],
  autoBgSwitch = true,
  onUpdateSceneBackgrounds,
  onToggleAutoBgSwitch,
  onApplyThemePalette,
  onSave,
  onClose,
}) => {
  const clampOverlay = (value: number) => Math.max(0.2, Math.min(0.9, Number.isFinite(value) ? value : 0.65));
  const clampBlur = (value: number) => Math.max(0, Math.min(16, Number.isFinite(value) ? Math.round(value) : 2));
  const [draftUrl, setDraftUrl] = useState<string | undefined>(wallpaper);
  const [draftOverlay, setDraftOverlay] = useState<number>(() => clampOverlay(overlay));
  const [draftFit, setDraftFit] = useState<'cover' | 'contain'>(fit === 'contain' ? 'contain' : 'cover');
  const [draftBlur, setDraftBlur] = useState<number>(() => clampBlur(blur));
  const [wpFilters, setWpFilters] = useState<TavernWallpaperFilterConfig>(() => loadTavernWallpaperFilters());
  const [videoUrlInput, setVideoUrlInput] = useState('');
  const [uploadError, setUploadError] = useState('');
  const [savingWallpaper, setSavingWallpaper] = useState(false);
  const [failedPreviewUrl, setFailedPreviewUrl] = useState<string | undefined>();
  const [extractedPalette, setExtractedPalette] = useState<GeneratedWallpaperThemePalette | null>(null);
  const [extractingPalette, setExtractingPalette] = useState(false);
  const [bgCategoryFilter, setBgCategoryFilter] = useState('全部');
  const [bgSortOrder, setBgSortOrder] = useState<'newest' | 'az'>('newest');
  const [bgNameDraft, setBgNameDraft] = useState('');
  const [bgCategoryDraft, setBgCategoryDraft] = useState('室内');
  const [bgKeywordsDraft, setBgKeywordsDraft] = useState('');
  const [bgCardScoped, setBgCardScoped] = useState(false);

  useEffect(() => {
    if (open) {
      setDraftUrl(wallpaper);
      setDraftOverlay(clampOverlay(overlay));
      setDraftFit(fit === 'contain' ? 'contain' : 'cover');
      setDraftBlur(clampBlur(blur));
      setVideoUrlInput('');
      setUploadError('');
      setFailedPreviewUrl(undefined);
      setExtractedPalette(null);
      setBgNameDraft('');
      setBgKeywordsDraft('');
    }
  }, [open, wallpaper, overlay, fit, blur]);

  useEffect(() => {
    setExtractedPalette(null);
  }, [draftUrl]);

  const [activeVirtualFolder, setActiveVirtualFolder] = useState<string | null>(null);
  const [editingFolderBgId, setEditingFolderBgId] = useState<string | null>(null);
  const [folderInputDraft, setFolderInputDraft] = useState('');

  const virtualFolders = useMemo(
    () => listWallpaperFolders(wpFilters.bgFolders, sceneBackgrounds),
    [wpFilters.bgFolders, sceneBackgrounds],
  );

  const bgCategories = useMemo(() => {
    const cats = new Set<string>(['全部']);
    if (wpFilters.pinnedBgIds.length > 0) cats.add('⭐ 置顶收藏');
    sceneBackgrounds.forEach((bg) => cats.add(bg.category || '默认场景'));
    return [...cats];
  }, [sceneBackgrounds, wpFilters.pinnedBgIds.length]);

  const filteredBackgrounds = useMemo(() => {
    const pinnedSet = new Set(wpFilters.pinnedBgIds);
    const base = activeVirtualFolder
      ? sceneBackgrounds.filter((bg) => (wpFilters.bgFolders[bg.id] || '').trim() === activeVirtualFolder)
      : bgCategoryFilter === '全部'
        ? [...sceneBackgrounds]
        : bgCategoryFilter === '⭐ 置顶收藏'
          ? sceneBackgrounds.filter((bg) => pinnedSet.has(bg.id))
          : sceneBackgrounds.filter((bg) => (bg.category || '默认场景') === bgCategoryFilter);
    return base.sort((a, b) => {
      const pinDiff = (pinnedSet.has(b.id) ? 1 : 0) - (pinnedSet.has(a.id) ? 1 : 0);
      if (pinDiff !== 0) return pinDiff;
      return bgSortOrder === 'az'
        ? a.name.localeCompare(b.name, 'zh-CN')
        : (b.createdAt || 0) - (a.createdAt || 0);
    });
  }, [sceneBackgrounds, bgCategoryFilter, bgSortOrder, wpFilters.pinnedBgIds, wpFilters.bgFolders, activeVirtualFolder]);

  if (!open) return null;

  const isDraftVideo = isVideoBackgroundUrl(draftUrl);

  const handleSaveToLibrary = () => {
    if (!draftUrl || failedPreviewUrl === draftUrl || !onUpdateSceneBackgrounds) return;
    const keywords = bgKeywordsDraft
      .split(/[,，、\s]+/)
      .map((s) => s.trim())
      .filter(Boolean)
      .slice(0, 20);
    const nextBg: TavernSceneBackground = {
      id: `bg_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
      name: bgNameDraft.trim() || `场景 ${sceneBackgrounds.length + 1}`,
      category: bgCategoryDraft.trim() || '默认场景',
      imageUrl: draftUrl,
      keywords,
      ...(bgCardScoped && cardId ? { cardId } : {}),
      overlay: Math.round(draftOverlay * 100),
      fit: draftFit,
      blur: draftBlur,
      createdAt: Date.now(),
    };
    onUpdateSceneBackgrounds([nextBg, ...sceneBackgrounds]);
    setBgNameDraft('');
    setBgKeywordsDraft('');
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (file.type.startsWith('video/')) {
      if (!isTavernVideoWallpaperMime(file.type)) {
        setUploadError('动态壁纸仅支持 MP4 / WebM / Ogg 短视频');
        return;
      }
      if (file.size > MAX_TAVERN_VIDEO_WALLPAPER_BYTES) {
        setUploadError('本地动态视频壁纸请控制在 4 MB 以内（更大视频请填下方外链 URL）');
        return;
      }
      try {
        setUploadError('');
        const dataUrl = await new Promise<string>((resolve, reject) => {
          const reader = new FileReader();
          reader.onerror = () => reject(new Error('视频读取失败'));
          reader.onload = () => resolve(String(reader.result || ''));
          reader.readAsDataURL(file);
        });
        const validated = normalizeSceneWallpaper(dataUrl);
        if (!validated) throw new Error('视频壁纸格式或大小无效');
        setDraftUrl(validated);
      } catch (err) {
        setUploadError(err instanceof Error ? err.message : '视频壁纸读取失败');
      }
      return;
    }
    if (!file.type.startsWith('image/')) {
      setUploadError('请选择图片或 MP4/WebM 动态壁纸文件');
      return;
    }
    if (file.size > 10_000_000) {
      setUploadError('壁纸图片不能超过 10 MB');
      return;
    }
    try {
      setUploadError('');
      const compressed = await createStoredWallpaper(file);
      setDraftUrl(compressed);
    } catch (err) {
      setUploadError(err instanceof Error ? err.message : '壁纸处理失败');
    }
  };

  const content = (
    <div
      className="fixed inset-0 z-[95] flex items-center justify-center bg-black/55 p-3 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        className="flex max-h-[85vh] supports-[height:100dvh]:max-h-[85dvh] w-full max-w-lg flex-col overflow-hidden rounded-3xl border border-pink-100 bg-white shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-pink-100 bg-pink-50/70 px-4 py-3">
          <div className="flex items-center gap-2">
            <ImageIcon className="h-4 w-4 text-pink-500" />
            <span className="text-xs font-black text-slate-800">场景壁纸与遮罩 · {charName}</span>
          </div>
          <button type="button" onClick={onClose} aria-label="关闭" className="rounded-xl p-1.5 text-slate-400 hover:bg-white hover:text-slate-700">
            <X className="h-4 w-4" />
          </button>
        </div>

        <div data-allow-scroll="true" className="min-h-0 flex-1 overflow-y-auto overscroll-contain p-4 space-y-3.5">
          <div className="relative h-32 w-full overflow-hidden rounded-2xl border border-slate-200 bg-slate-900">
            {draftUrl && failedPreviewUrl === draftUrl && (
              <p role="alert" className="absolute inset-x-0 bottom-0 z-10 bg-rose-950 px-2 py-1 text-white">无法载入该壁纸，请更换文件或链接。</p>
            )}
            {draftUrl ? (
              <>
                {isDraftVideo ? (
                  <video
                    src={draftUrl}
                    onError={() => setFailedPreviewUrl(draftUrl)}
                    onLoadedData={() => setFailedPreviewUrl((current) => current === draftUrl ? undefined : current)}
                    autoPlay
                    loop
                    muted
                    playsInline
                    className={`h-full w-full ${draftFit === 'contain' ? 'object-contain' : 'object-cover'}`}
                    style={buildWallpaperFilterCss(draftBlur, wpFilters) ? { filter: buildWallpaperFilterCss(draftBlur, wpFilters) } : undefined}
                  />
                ) : (
                  <img
                    src={draftUrl}
                    onError={() => setFailedPreviewUrl(draftUrl)}
                    onLoad={() => setFailedPreviewUrl((current) => current === draftUrl ? undefined : current)}
                    alt="壁纸预览"
                    className={`h-full w-full ${draftFit === 'contain' ? 'object-contain' : 'object-cover'}`}
                    style={buildWallpaperFilterCss(draftBlur, wpFilters) ? { filter: buildWallpaperFilterCss(draftBlur, wpFilters) } : undefined}
                  />
                )}
                <div className="absolute inset-0" style={{ backgroundColor: `rgba(2, 6, 23, ${draftOverlay})` }} />
                {wpFilters.vignette > 0 && (
                  <div className="pointer-events-none absolute inset-0" style={{ background: buildWallpaperVignetteBackground(wpFilters.vignette) }} />
                )}
                <div className="absolute inset-0 flex items-center justify-center">
                  <span className="rounded-2xl bg-white/90 px-3 py-1.5 text-[11px] font-bold text-slate-800 shadow">
                    {isDraftVideo ? '🎞️ 动态壁纸 · ' : ''}遮罩 {Math.round(draftOverlay * 100)}% · 模糊 {draftBlur}px
                  </span>
                </div>
              </>
            ) : (
              <div className="flex h-full items-center justify-center text-[11px] font-semibold text-slate-400">
                当前未设置专属场景壁纸（使用默认主题背景）
              </div>
            )}
          </div>

          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
            <div className="space-y-1">
              <div className="flex items-center justify-between text-[10.5px] font-bold text-slate-700">
                <span>暗化遮罩浓度</span>
                <span className="font-mono text-pink-600">{Math.round(draftOverlay * 100)}%</span>
              </div>
              <input
                type="range"
                min={0.2}
                max={0.9}
                step={0.05}
                value={draftOverlay}
                onChange={(e) => setDraftOverlay(Number(e.target.value))}
                className="w-full accent-pink-500"
              />
            </div>
            <div className="space-y-1">
              <div className="flex items-center justify-between text-[10.5px] font-bold text-slate-700">
                <span>背景模糊度 (Blur)</span>
                <span className="font-mono text-pink-600">{draftBlur} px</span>
              </div>
              <input
                type="range"
                min={0}
                max={16}
                step={1}
                value={draftBlur}
                onChange={(e) => setDraftBlur(clampBlur(Number(e.target.value)))}
                className="w-full accent-pink-500"
              />
            </div>
          </div>

          <div data-wallpaper-lighting-filters="true" className="grid grid-cols-3 gap-2 rounded-2xl border border-indigo-100 bg-indigo-50/35 p-2.5">
            <div className="space-y-0.5">
              <div className="flex items-center justify-between text-[9.5px] font-bold text-slate-700">
                <span>亮度</span>
                <span className="font-mono text-indigo-600">{wpFilters.brightness}%</span>
              </div>
              <input
                type="range"
                min={40}
                max={150}
                step={5}
                value={wpFilters.brightness}
                onChange={(e) => setWpFilters(saveTavernWallpaperFilters({ brightness: Number(e.target.value) }))}
                className="w-full accent-indigo-500"
              />
            </div>
            <div className="space-y-0.5">
              <div className="flex items-center justify-between text-[9.5px] font-bold text-slate-700">
                <span>饱和度</span>
                <span className="font-mono text-indigo-600">{wpFilters.saturation}%</span>
              </div>
              <input
                type="range"
                min={0}
                max={180}
                step={5}
                value={wpFilters.saturation}
                onChange={(e) => setWpFilters(saveTavernWallpaperFilters({ saturation: Number(e.target.value) }))}
                className="w-full accent-indigo-500"
              />
            </div>
            <div className="space-y-0.5">
              <div className="flex items-center justify-between text-[9.5px] font-bold text-slate-700">
                <span>电影暗角</span>
                <span className="font-mono text-indigo-600">{wpFilters.vignette}%</span>
              </div>
              <input
                type="range"
                min={0}
                max={85}
                step={5}
                value={wpFilters.vignette}
                onChange={(e) => setWpFilters(saveTavernWallpaperFilters({ vignette: Number(e.target.value) }))}
                className="w-full accent-indigo-500"
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-pink-100 bg-pink-50/40 px-3 py-1.5 text-[10px]">
            <span className="font-bold text-slate-700">画面适配模式（ST Fitting）</span>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => setDraftFit('cover')}
                className={`rounded-lg px-2.5 py-0.5 font-bold transition ${
                  draftFit === 'cover' ? 'bg-pink-500 text-white' : 'border border-pink-200 bg-white text-slate-600'
                }`}
              >
                填充裁切 (Cover)
              </button>
              <button
                type="button"
                onClick={() => setDraftFit('contain')}
                className={`rounded-lg px-2.5 py-0.5 font-bold transition ${
                  draftFit === 'contain' ? 'bg-pink-500 text-white' : 'border border-pink-200 bg-white text-slate-600'
                }`}
              >
                完整留白 (Contain)
              </button>
            </div>
          </div>

          <div className="space-y-1.5">
            <span className="block text-[10.5px] font-bold text-slate-700">内置氛围预设</span>
            <div className="grid grid-cols-4 gap-1.5">
              {BUILTIN_SCENE_WALLPAPERS.map((preset) => (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() => setDraftUrl(preset.url)}
                  className={`overflow-hidden rounded-xl border text-left transition ${
                    draftUrl === preset.url ? 'border-pink-500 ring-2 ring-pink-200' : 'border-slate-200 hover:border-pink-300'
                  }`}
                >
                  <div className="h-10 w-full bg-cover bg-center" style={{ backgroundImage: `url("${preset.url}")` }} />
                  <div className="bg-white px-1.5 py-1 text-center text-[9px] font-bold text-slate-700">{preset.label}</div>
                </button>
              ))}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-pink-200 bg-pink-50 px-3 py-1.5 text-[10.5px] font-bold text-pink-700 hover:bg-pink-100">
              <ImageIcon className="h-3.5 w-3.5" />
              上传图片 / 动态视频壁纸
              <input type="file" accept="image/*,video/mp4,video/webm" onChange={(e) => void handleFileChange(e)} className="hidden" />
            </label>
            {draftUrl && (
              <button
                type="button"
                onClick={() => { setDraftUrl(undefined); setExtractedPalette(null); }}
                className="inline-flex items-center gap-1 rounded-xl border border-rose-200 bg-rose-50 px-3 py-1.5 text-[10.5px] font-bold text-rose-600 hover:bg-rose-100"
              >
                <Trash2 className="h-3.5 w-3.5" />
                清除壁纸
              </button>
            )}
            {draftUrl && onApplyThemePalette && (
              <button
                type="button"
                disabled={extractingPalette}
                onClick={async () => {
                  if (!draftUrl) return;
                  setExtractingPalette(true);
                  setUploadError('');
                  try {
                    const rgb = await extractDominantRgbFromImageUrl(draftUrl);
                    const palette = generateThemePaletteFromRgb(rgb);
                    setExtractedPalette(palette);
                    onApplyThemePalette(palette);
                  } catch (err) {
                    setUploadError(err instanceof Error ? err.message : '壁纸取色失败（可能受跨域限制）');
                  } finally {
                    setExtractingPalette(false);
                  }
                }}
                className="inline-flex items-center gap-1 rounded-xl border border-violet-200 bg-violet-50 px-3 py-1.5 text-[10.5px] font-bold text-violet-700 hover:bg-violet-100 disabled:opacity-50"
              >
                <Sparkles className="h-3.5 w-3.5" />
                {extractingPalette ? '提取配色中…' : '🎨 Oklch 自动适配对话配色'}
              </button>
            )}
          </div>
          {extractedPalette && (
            <div className="flex flex-wrap items-center gap-2 rounded-xl border border-violet-100 bg-violet-50/50 px-2.5 py-1.5 text-[10px] font-bold text-slate-700">
              <span>已应用壁纸主题色：</span>
              <span className="inline-flex items-center gap-1">
                <span className="h-3 w-3 rounded-full border border-black/10" style={{ backgroundColor: extractedPalette.dominantHex }} />
                主色
              </span>
              <span className="inline-flex items-center gap-1">
                <span className="h-3 w-3 rounded-full border border-black/10" style={{ backgroundColor: extractedPalette.dialogueColor }} />
                台词 {extractedPalette.dialogueColor}
              </span>
              <span className="inline-flex items-center gap-1">
                <span className="h-3 w-3 rounded-full border border-black/10" style={{ backgroundColor: extractedPalette.italicsColor }} />
                旁白 {extractedPalette.italicsColor}
              </span>
            </div>
          )}
          {uploadError && <p className="text-[10px] font-bold text-rose-600">{uploadError}</p>}

          <div className="flex items-center gap-1.5">
            <input
              type="url"
              value={videoUrlInput}
              onChange={(e) => setVideoUrlInput(e.target.value)}
              placeholder="粘贴图片 / GIF / MP4 / WebM 动态壁纸直链 URL…"
              className="flex-1 rounded-xl border border-slate-200 bg-slate-50/70 px-2.5 py-1.5 text-[10px] text-slate-700 outline-none focus:border-pink-400 focus:bg-white"
            />
            <button
              type="button"
              disabled={!videoUrlInput.trim()}
              onClick={() => {
                const candidate = normalizeSceneWallpaper(videoUrlInput);
                if (!candidate || !/^https?:\/\//i.test(candidate)) {
                  setUploadError('请输入有效的 HTTPS 图片/视频直链（本机 HTTP 除外）');
                  return;
                }
                setUploadError('');
                setDraftUrl(candidate);
                setVideoUrlInput('');
              }}
              className="shrink-0 rounded-xl bg-slate-800 px-3 py-1.5 text-[10px] font-bold text-white hover:bg-slate-700 disabled:opacity-40"
            >
              载入链接
            </button>
          </div>

          {/* 动态场景背景库 & 自动切图 */}
          {onUpdateSceneBackgrounds && (
            <div className="space-y-2.5 rounded-2xl border border-indigo-100 bg-indigo-50/40 p-3">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <div className="text-[10.5px] font-black text-indigo-800">动态场景背景库（{sceneBackgrounds.length}）</div>
                  <p className="text-[9.5px] text-slate-500">给场景绑定地点关键词，剧情提到对应地点或沉浸模式场景名时自动渐变切换。</p>
                </div>
                {onToggleAutoBgSwitch && (
                  <button
                    type="button"
                    aria-pressed={autoBgSwitch}
                    onClick={() => onToggleAutoBgSwitch(!autoBgSwitch)}
                    className={`shrink-0 rounded-full px-2.5 py-1 text-[9.5px] font-black transition ${
                      autoBgSwitch ? 'bg-indigo-600 text-white' : 'border border-indigo-200 bg-white text-slate-500'
                    }`}
                  >
                    {autoBgSwitch ? '自动切图: 开' : '自动切图: 关'}
                  </button>
                )}
              </div>

              {draftUrl && (
                <div className="space-y-1.5 rounded-xl border border-indigo-100 bg-white/90 p-2.5">
                  <div className="text-[9.5px] font-bold text-indigo-700">将当前预览图存入场景库</div>
                  <div className="grid grid-cols-2 gap-1.5">
                    <input
                      type="text"
                      value={bgNameDraft}
                      onChange={(e) => setBgNameDraft(e.target.value)}
                      placeholder="场景名称（如 雨夜咖啡馆）"
                      className="rounded-lg border border-slate-200 px-2 py-1 text-[10px] text-slate-700 outline-none focus:border-indigo-400"
                    />
                    <input
                      type="text"
                      value={bgCategoryDraft}
                      onChange={(e) => setBgCategoryDraft(e.target.value)}
                      placeholder="分类（如 室内 / 街景 / 奇幻）"
                      className="rounded-lg border border-slate-200 px-2 py-1 text-[10px] text-slate-700 outline-none focus:border-indigo-400"
                    />
                  </div>
                  <input
                    type="text"
                    value={bgKeywordsDraft}
                    onChange={(e) => setBgKeywordsDraft(e.target.value)}
                    placeholder="触发关键词（逗号分隔，如：咖啡馆, 雨夜, 吧台, cafe）"
                    className="w-full rounded-lg border border-slate-200 px-2 py-1 text-[10px] text-slate-700 outline-none focus:border-indigo-400"
                  />
                  <div className="flex items-center justify-between gap-2">
                    <label className="inline-flex items-center gap-1 text-[9.5px] text-slate-600">
                      <input
                        type="checkbox"
                        checked={bgCardScoped}
                        onChange={(e) => setBgCardScoped(e.target.checked)}
                        className="accent-indigo-600"
                      />
                      仅当前角色生效
                    </label>
                    <button
                      type="button"
                      onClick={handleSaveToLibrary}
                      className="inline-flex items-center gap-1 rounded-lg bg-indigo-600 px-2.5 py-1 text-[10px] font-bold text-white hover:bg-indigo-700"
                    >
                      <Plus className="h-3 w-3" />
                      存入场景库
                    </button>
                  </div>
                </div>
              )}

              {sceneBackgrounds.length > 0 && (
                <>
                  <div className="flex flex-wrap items-center justify-between gap-1.5">
                    <div className="flex flex-wrap gap-1">
                      {bgCategories.map((cat) => (
                        <button
                          key={cat}
                          type="button"
                          onClick={() => setBgCategoryFilter(cat)}
                          className={`rounded-full px-2 py-0.5 text-[9.5px] font-bold transition ${
                            bgCategoryFilter === cat
                              ? 'bg-indigo-600 text-white'
                              : 'bg-white text-slate-600 border border-indigo-100 hover:border-indigo-300'
                          }`}
                        >
                          {cat}
                        </button>
                      ))}
                    </div>
                    <select
                      aria-label="场景背景排序"
                      value={bgSortOrder}
                      onChange={(e) => setBgSortOrder(e.target.value as 'newest' | 'az')}
                      className="rounded-lg border border-indigo-200 bg-white px-1.5 py-0.5 text-[9px] font-bold text-indigo-700 outline-none"
                    >
                      <option value="newest">最新优先</option>
                      <option value="az">按名称 A-Z</option>
                    </select>
                  </div>
                  {activeVirtualFolder ? (
                    <div className="mb-1.5 flex items-center justify-between gap-2 rounded-xl border border-amber-200 bg-amber-50/70 px-2.5 py-1">
                      <div className="flex items-center gap-1 text-[10px] font-bold text-amber-800">
                        <button
                          type="button"
                          onClick={() => setActiveVirtualFolder(null)}
                          className="underline decoration-amber-400 hover:text-amber-950"
                        >
                          🏠 全部壁纸
                        </button>
                        <span className="text-amber-400">/</span>
                        <span>📁 {activeVirtualFolder} ({filteredBackgrounds.length})</span>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          const picked = pickRandomBackgroundInFolder(activeVirtualFolder, sceneBackgrounds, wpFilters.bgFolders, draftUrl);
                          if (picked) {
                            setDraftUrl(picked.imageUrl);
                            if (typeof picked.overlay === 'number') setDraftOverlay(clampOverlay(picked.overlay / 100));
                            if (picked.fit) setDraftFit(picked.fit);
                            if (typeof picked.blur === 'number') setDraftBlur(clampBlur(picked.blur));
                          }
                        }}
                        className="rounded-lg border border-amber-300 bg-white px-2 py-0.5 text-[9.5px] font-bold text-amber-700 hover:bg-amber-100"
                      >
                        🎲 随机换一张
                      </button>
                    </div>
                  ) : virtualFolders.length > 0 ? (
                    <div className="mb-1.5 flex flex-wrap items-center gap-1.5">
                      {virtualFolders.map((vf) => (
                        <button
                          key={vf.name}
                          type="button"
                          onClick={() => setActiveVirtualFolder(vf.name)}
                          className="inline-flex items-center gap-1 rounded-xl border border-amber-200 bg-amber-50/60 px-2 py-0.5 text-[9.5px] font-bold text-amber-800 hover:bg-amber-100"
                        >
                          <span>📁 {vf.name}</span>
                          <span className="rounded bg-white/90 px-1 text-[8.5px] text-amber-700">{vf.count}</span>
                        </button>
                      ))}
                    </div>
                  ) : null}
                  <div className="grid grid-cols-2 gap-2 max-h-44 overflow-y-auto pr-0.5">
                    {filteredBackgrounds.map((bg) => (
                      <div
                        key={bg.id}
                        className={`overflow-hidden rounded-xl border bg-white transition ${
                          draftUrl === bg.imageUrl ? 'border-pink-500 ring-2 ring-pink-200' : 'border-slate-200'
                        }`}
                      >
                        <button
                          type="button"
                          onClick={() => {
                            setDraftUrl(bg.imageUrl);
                            if (typeof bg.overlay === 'number') {
                              setDraftOverlay(clampOverlay(bg.overlay / 100));
                            }
                            if (bg.fit) setDraftFit(bg.fit);
                            if (typeof bg.blur === 'number') setDraftBlur(clampBlur(bg.blur));
                          }}
                          className="block w-full text-left"
                        >
                          {isVideoBackgroundUrl(bg.imageUrl) ? (
                            <div className="relative h-14 w-full overflow-hidden bg-slate-900">
                              <video src={bg.imageUrl} muted loop playsInline className="h-full w-full object-cover" />
                              <span className="absolute right-1 top-1 rounded bg-black/70 px-1 text-[8px] font-bold text-white">🎞️ 动态</span>
                            </div>
                          ) : (
                            <div className="h-14 w-full bg-cover bg-center" style={{ backgroundImage: `url("${bg.imageUrl}")` }} />
                          )}
                          <div className="px-2 py-1">
                            <div className="flex items-center justify-between gap-1">
                              <span className="truncate text-[10px] font-bold text-slate-800">{bg.name}</span>
                              <span className="shrink-0 rounded bg-indigo-50 px-1 text-[8.5px] font-bold text-indigo-600">{bg.category}</span>
                            </div>
                            {bg.keywords.length > 0 && (
                              <div className="mt-0.5 truncate text-[8.5px] text-slate-400">
                                关键词: {bg.keywords.join(', ')}
                              </div>
                            )}
                          </div>
                        </button>
                        <div className="flex items-center justify-between border-t border-slate-100 px-2 py-1">
                          <span className="truncate text-[8.5px] text-slate-400">
                            {wpFilters.bgFolders[bg.id] ? `📁 ${wpFilters.bgFolders[bg.id]}` : (bg.cardId ? '当前角色' : '全局')}
                          </span>
                          <div className="flex items-center gap-1.5 shrink-0">
                            <button
                              type="button"
                              onClick={() => {
                                if (editingFolderBgId === bg.id) {
                                  setEditingFolderBgId(null);
                                } else {
                                  setEditingFolderBgId(bg.id);
                                  setFolderInputDraft(wpFilters.bgFolders[bg.id] || '');
                                }
                              }}
                              title="归类到虚拟文件夹（ST 1.17）"
                              className="text-[9px] font-bold text-indigo-500 hover:text-indigo-700"
                            >
                              📁 夹
                            </button>
                            <button
                              type="button"
                              onClick={() => setWpFilters(togglePinnedSceneBackground(bg.id))}
                              title={wpFilters.pinnedBgIds.includes(bg.id) ? '取消置顶收藏' : '置顶收藏此场景壁纸'}
                              className={`text-[9px] font-bold ${wpFilters.pinnedBgIds.includes(bg.id) ? 'text-amber-500' : 'text-slate-400 hover:text-amber-500'}`}
                            >
                              {wpFilters.pinnedBgIds.includes(bg.id) ? '★' : '☆'}
                            </button>
                            <button
                              type="button"
                              onClick={() => onUpdateSceneBackgrounds(sceneBackgrounds.filter((item) => item.id !== bg.id))}
                              className="text-[9px] font-bold text-rose-500 hover:text-rose-700"
                            >
                              删除
                            </button>
                          </div>
                        </div>
                        {editingFolderBgId === bg.id && (
                          <div className="flex items-center gap-1 border-t border-indigo-100 bg-indigo-50/40 px-2 py-1">
                            <input
                              type="text"
                              maxLength={24}
                              value={folderInputDraft}
                              onChange={(e) => setFolderInputDraft(e.target.value)}
                              placeholder="文件夹名（留空移出）"
                              className="min-w-0 flex-1 rounded border border-indigo-200 bg-white px-1.5 py-0.5 text-[9.5px] text-slate-800"
                            />
                            <button
                              type="button"
                              onClick={() => {
                                setWpFilters(setSceneBackgroundFolder(bg.id, folderInputDraft));
                                setEditingFolderBgId(null);
                              }}
                              className="rounded bg-indigo-600 px-1.5 py-0.5 text-[9px] font-bold text-white"
                            >
                              保存
                            </button>
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                </>
              )}
            </div>
          )}

          <div className="flex items-center justify-end gap-2 border-t border-slate-100 pt-3">
            <button type="button" onClick={onClose} className="rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-[11px] font-bold text-slate-600">
              取消
            </button>
            <button
              type="button"
              disabled={savingWallpaper || Boolean(draftUrl && failedPreviewUrl === draftUrl)}
              onClick={async () => {
                setSavingWallpaper(true);
                try {
                  if (await onSave(draftUrl, draftOverlay, draftFit, draftBlur)) onClose();
                  else setUploadError('保存失败，请检查壁纸地址、格式或剩余存储空间');
                } finally {
                  setSavingWallpaper(false);
                }
              }}
              className="rounded-xl bg-pink-500 px-4 py-1.5 text-[11px] font-black text-white shadow-sm hover:bg-pink-600"
            >
              应用壁纸设置
            </button>
          </div>
        </div>
      </div>
    </div>
  );
  return typeof document !== 'undefined' ? createPortal(content, document.body) : content;
};


// ============================================================
// 12. ST 1.19 `/inject` 临时提示词注入管理面板
// ============================================================

// ============================================================
// 16. 聊天内嵌式「快速采样与预设微调抽屉」（Quick Sampler Drawer）
// ============================================================
