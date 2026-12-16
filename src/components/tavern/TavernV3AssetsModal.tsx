import React, { useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { Download, Image as ImageIcon, Search, Sparkles, UserCheck, X } from 'lucide-react';
import type { TavernEmotionKey } from '../../core/tavern/tavernTypes';
import { TAVERN_EXPRESSION_PACK_SPECS } from '../../core/tavern/tavernExpressionPackGen';
import { useOverlayBack } from './useOverlayBack';

export interface TavernV3AssetsModalProps {
  open: boolean;
  onClose: () => void;
  cardName: string;
  v3Assets: Record<string, string>;
  onSetWallpaper?: (url: string, assetName: string) => void;
  onSetAvatar?: (url: string, assetName: string) => void;
  onBindEmotion?: (emotion: TavernEmotionKey, url: string, assetName: string) => void;
}

/**
 * `.charx` CCv3 内嵌资产库专属浏览器（V3 Assets Inspector & Manager）
 *
 * 网格展示角色卡内嵌的隐藏 CG / 场景背景 / 表情差分资产，支持搜索、预览、
 * 一键设为壁纸、设为头像、绑定到表情槽或保存到本地。
 */
export const TavernV3AssetsModal: React.FC<TavernV3AssetsModalProps> = ({
  open,
  onClose,
  cardName,
  v3Assets,
  onSetWallpaper,
  onSetAvatar,
  onBindEmotion,
}) => {
  const [query, setQuery] = useState('');
  const [selectedKey, setSelectedKey] = useState<string | null>(null);
  const [targetEmotion, setTargetEmotion] = useState<TavernEmotionKey>('smile');
  useOverlayBack(onClose, open);

  const entries = useMemo(() => {
    const q = query.trim().toLowerCase();
    return Object.entries(v3Assets || {})
      .filter(([, url]) => typeof url === 'string' && url.trim().length > 0)
      .filter(([name]) => !q || name.toLowerCase().includes(q));
  }, [v3Assets, query]);

  if (!open) return null;

  const selectedEntry = selectedKey ? entries.find(([k]) => k === selectedKey) || null : null;

  const handleDownload = (name: string, url: string) => {
    if (typeof document === 'undefined') return;
    const a = document.createElement('a');
    a.href = url;
    a.download = `${name.replace(/[^a-zA-Z0-9_\-\u4e00-\u9fa5.]+/g, '_') || 'asset'}.png`;
    document.body.appendChild(a);
    a.click();
    a.remove();
  };

  const modal = (
    <div
      className="fixed inset-0 z-[125] flex items-center justify-center bg-black/65 p-3 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        className="flex max-h-[88vh] supports-[height:100dvh]:max-h-[88dvh] w-full max-w-2xl flex-col overflow-hidden rounded-3xl border border-indigo-200 bg-white shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <header className="flex shrink-0 items-center justify-between gap-2 border-b border-indigo-100 bg-gradient-to-r from-indigo-50 via-white to-pink-50 px-4 py-3">
          <div className="min-w-0">
            <h3 className="flex items-center gap-1.5 text-sm font-black text-slate-800">
              <ImageIcon className="h-4 w-4 text-indigo-500" />
              📦 V3 内嵌资产库 · {cardName}（{entries.length} 项）
            </h3>
            <p className="text-[10px] text-slate-500">浏览 `.charx` 角色卡内嵌 CG、场景与表情图，一键设为壁纸/头像或绑定差分槽。</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="关闭 V3 资产库"
            className="rounded-xl border border-indigo-100 bg-white p-1.5 text-slate-500 hover:text-slate-800"
          >
            <X className="h-4 w-4" />
          </button>
        </header>

        <div className="shrink-0 border-b border-slate-100 px-4 py-2">
          <div className="relative">
            <Search className="pointer-events-none absolute left-2.5 top-2 h-3.5 w-3.5 text-slate-400" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="按资产名称筛选（如 blush / cg / bedroom）…"
              className="w-full rounded-xl border border-indigo-200 bg-indigo-50/30 py-1.5 pl-8 pr-3 text-xs text-slate-800 outline-none focus:border-indigo-400 focus:bg-white"
            />
          </div>
        </div>

        <div data-allow-scroll="true" className="min-h-0 flex-1 overflow-y-auto p-4">
          {entries.length === 0 ? (
            <p className="py-10 text-center text-xs text-slate-400">当前角色卡暂无匹配的 V3 内嵌资产。</p>
          ) : (
            <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3">
              {entries.map(([name, url]) => {
                const isSelected = selectedKey === name;
                return (
                  <div
                    key={name}
                    className={`overflow-hidden rounded-2xl border bg-white transition ${
                      isSelected ? 'border-indigo-500 ring-2 ring-indigo-200' : 'border-slate-200 hover:border-indigo-300'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => setSelectedKey(isSelected ? null : name)}
                      className="block w-full text-left"
                    >
                      <div className="aspect-[4/3] w-full overflow-hidden bg-slate-100">
                        <img src={url} alt={name} loading="lazy" className="h-full w-full object-cover" />
                      </div>
                      <div className="px-2 py-1.5">
                        <div className="truncate font-mono text-[10px] font-bold text-slate-700" title={name}>{name}</div>
                      </div>
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {selectedEntry && (
          <footer className="shrink-0 space-y-2 border-t border-indigo-100 bg-indigo-50/50 px-4 py-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2 text-[10.5px]">
              <span className="truncate font-mono font-black text-indigo-800">选中：{selectedEntry[0]}</span>
              <div className="flex flex-wrap items-center gap-1.5">
                {onSetWallpaper && (
                  <button
                    type="button"
                    onClick={() => onSetWallpaper(selectedEntry[1], selectedEntry[0])}
                    className="inline-flex items-center gap-1 rounded-lg border border-indigo-300 bg-white px-2 py-1 text-[10px] font-bold text-indigo-700 hover:bg-indigo-100"
                  >
                    <Sparkles className="h-3 w-3" /> 设为壁纸
                  </button>
                )}
                {onSetAvatar && (
                  <button
                    type="button"
                    onClick={() => onSetAvatar(selectedEntry[1], selectedEntry[0])}
                    className="inline-flex items-center gap-1 rounded-lg border border-pink-300 bg-white px-2 py-1 text-[10px] font-bold text-pink-700 hover:bg-pink-50"
                  >
                    <UserCheck className="h-3 w-3" /> 设为头像
                  </button>
                )}
                {onBindEmotion && (
                  <div className="inline-flex items-center gap-1 rounded-lg border border-violet-200 bg-white px-1.5 py-0.5">
                    <select
                      aria-label="目标表情槽"
                      value={targetEmotion}
                      onChange={(e) => setTargetEmotion(e.target.value as TavernEmotionKey)}
                      className="bg-transparent text-[10px] font-bold text-violet-700 outline-none"
                    >
                      {TAVERN_EXPRESSION_PACK_SPECS.map((s) => (
                        <option key={s.emotion} value={s.emotion}>{s.emoji} {s.label}</option>
                      ))}
                    </select>
                    <button
                      type="button"
                      onClick={() => onBindEmotion(targetEmotion, selectedEntry[1], selectedEntry[0])}
                      className="rounded bg-violet-600 px-1.5 py-0.5 text-[9.5px] font-black text-white hover:bg-violet-700"
                    >
                      绑定差分
                    </button>
                  </div>
                )}
                <button
                  type="button"
                  onClick={() => handleDownload(selectedEntry[0], selectedEntry[1])}
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2 py-1 text-[10px] font-bold text-slate-600 hover:bg-slate-100"
                >
                  <Download className="h-3 w-3" /> 保存
                </button>
              </div>
            </div>
          </footer>
        )}
      </div>
    </div>
  );

  return typeof document !== 'undefined' ? createPortal(modal, document.body) : modal;
};
