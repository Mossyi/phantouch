import React from 'react';
import { isNonComposingEnter } from '../../utils/ime';
import { Check, ClipboardPaste, Download, Link2, RefreshCw, Save, WandSparkles, X } from 'lucide-react';
import type { TavernCharacterCard } from '../../core/tavern/tavernTypes';

export interface TavernCardImportPanelsProps {
  showUrlImport: boolean;
  setShowUrlImport: (open: boolean) => void;
  cardUrlInput: string;
  setCardUrlInput: (val: string) => void;
  cardUrlError: string | null;
  setCardUrlError: (val: string | null) => void;
  isImporting: boolean;
  handleImportCardFromUrl: () => Promise<void>;

  showJsonPaste: boolean;
  setShowJsonPaste: (open: boolean) => void;
  pastedJsonText: string;
  setPastedJsonText: (val: string) => void;
  jsonPasteError: string | null;
  setJsonPasteError: (val: string | null) => void;
  handleImportPastedJson: () => Promise<void>;

  showAiWriter: boolean;
  setShowAiWriter: (open: boolean) => void;
  aiBrief: string;
  setAiBrief: (val: string) => void;
  isGenerating: boolean;
  writerError: string | null;
  generatedCard: TavernCharacterCard | null;
  handleGenerateCard: () => Promise<void>;
  updateGeneratedCard: (
    field: 'avatar' | 'name' | 'tag' | 'description' | 'personality' | 'scenario' | 'firstMessage' | 'mesExamples' | 'systemPromptAddon',
    value: string,
  ) => void;
  handleExportCard: (event: React.MouseEvent, card: TavernCharacterCard) => Promise<void>;
  handleSaveGeneratedCard: () => void;
}

export const TavernCardImportPanels: React.FC<TavernCardImportPanelsProps> = ({
  showUrlImport,
  setShowUrlImport,
  cardUrlInput,
  setCardUrlInput,
  cardUrlError,
  setCardUrlError,
  isImporting,
  handleImportCardFromUrl,
  showJsonPaste,
  setShowJsonPaste,
  pastedJsonText,
  setPastedJsonText,
  jsonPasteError,
  setJsonPasteError,
  handleImportPastedJson,
  showAiWriter,
  setShowAiWriter,
  aiBrief,
  setAiBrief,
  isGenerating,
  writerError,
  generatedCard,
  handleGenerateCard,
  updateGeneratedCard,
  handleExportCard,
  handleSaveGeneratedCard,
}) => (
  <>
    {showUrlImport && (
      <section className="rounded-3xl border border-sky-200/90 bg-white/95 backdrop-blur-xl p-5 shadow-[0_12px_36px_rgba(14,165,233,0.08)] space-y-3">
        <div className="flex items-start justify-between gap-3">
          <div>
            <p className="flex items-center gap-1.5 text-xs font-black text-sky-700">
              <Link2 className="h-4 w-4 text-sky-500" />
              角色卡 URL 一键导入
            </p>
            <p className="mt-1 text-[9.5px] leading-relaxed text-slate-500">
              粘贴公网 HTTPS 角色卡直链，自动识别 PNG (V2/V3)、JSON、.charx 或 .byaf 压缩包（安卓 App 自动绕过跨域限制，上限 15 MB）。
            </p>
          </div>
          <button
            type="button"
            onClick={() => {
              setShowUrlImport(false);
              setCardUrlError(null);
            }}
            className="rounded-lg p-1 text-slate-400 hover:text-slate-600"
            aria-label="关闭 URL 导入"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <input
          type="url"
          value={cardUrlInput}
          onChange={(event) => {
            setCardUrlInput(event.target.value);
            if (cardUrlError) setCardUrlError(null);
          }}
          onKeyDown={(event) => {
            if (isNonComposingEnter(event) && !isImporting) {
              event.preventDefault();
              void handleImportCardFromUrl();
            }
          }}
          placeholder="https://example.com/cards/character.png 或 .json / .charx"
          className="w-full rounded-2xl border border-sky-100 bg-slate-50/70 px-3.5 py-2.5 font-mono text-[11px] text-slate-800 outline-none placeholder:text-slate-400 focus:border-sky-400 focus:bg-white"
        />

        {cardUrlError && (
          <p className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-[10.5px] font-bold text-rose-700" role="alert">
            {cardUrlError}
          </p>
        )}

        <div className="flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={async () => {
              try {
                const clip = (await navigator.clipboard.readText()).trim();
                if (clip) {
                  setCardUrlInput(clip);
                  setCardUrlError(null);
                }
              } catch {
                setCardUrlError('无法自动读取剪贴板，请长按输入框粘贴链接。');
              }
            }}
            className="rounded-xl border border-sky-200 bg-sky-50/70 px-3 py-2 text-[10.5px] font-bold text-sky-700 hover:bg-sky-100 active:scale-95"
          >
            从剪贴板粘贴链接
          </button>
          <button
            type="button"
            disabled={isImporting || !cardUrlInput.trim()}
            onClick={() => void handleImportCardFromUrl()}
            className="flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-sky-500 to-indigo-600 px-4 py-2 text-[11px] font-black text-white shadow-sm shadow-sky-500/20 disabled:opacity-40 active:scale-95"
          >
            <Download className="h-3.5 w-3.5" />
            {isImporting ? '下载解析中…' : '一键下载并导入'}
          </button>
        </div>
      </section>
    )}

    {showJsonPaste && (
      <section className="rounded-3xl border border-indigo-200/90 bg-white/95 backdrop-blur-xl p-5 shadow-[0_12px_36px_rgba(99,102,241,0.08)] space-y-3">
        <div className="flex items-start justify-between gap-3">
          <div>
            <p className="flex items-center gap-1.5 text-xs font-black text-indigo-700">
              <ClipboardPaste className="h-4 w-4 text-indigo-500" />
              直接粘贴 JSON 导入角色卡
            </p>
            <p className="mt-1 text-[9.5px] leading-relaxed text-slate-500">
              支持直接粘贴 SillyTavern V2/V3、RisuAI 角色卡或独立世界书 JSON（内置世界书将自动同步至「世界书」页，兼容 ```json 代码块）。
            </p>
          </div>
          <button
            type="button"
            onClick={() => {
              setShowJsonPaste(false);
              setJsonPasteError(null);
            }}
            className="rounded-lg p-1 text-slate-400 hover:text-slate-600"
            aria-label="关闭粘贴 JSON 导入"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <textarea
          value={pastedJsonText}
          onChange={(event) => {
            setPastedJsonText(event.target.value);
            if (jsonPasteError) setJsonPasteError(null);
          }}
          rows={7}
          placeholder={'直接粘贴角色卡 JSON，例如：\n{\n  "spec": "chara_card_v2",\n  "data": { "name": "角色名", "description": "...", "first_mes": "..." }\n}'}
          className="w-full resize-y rounded-2xl border border-indigo-100 bg-slate-50/70 p-3 font-mono text-[11px] leading-relaxed text-slate-800 outline-none placeholder:text-slate-400 focus:border-indigo-400 focus:bg-white"
        />

        {jsonPasteError && (
          <p className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-[10.5px] font-bold text-rose-700" role="alert">
            {jsonPasteError}
          </p>
        )}

        <div className="flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={async () => {
              try {
                const clip = await navigator.clipboard.readText();
                if (clip) {
                  setPastedJsonText(clip);
                  setJsonPasteError(null);
                }
              } catch {
                setJsonPasteError('无法自动读取剪贴板，请直接长按输入框粘贴。');
              }
            }}
            className="rounded-xl border border-indigo-200 bg-indigo-50/70 px-3 py-2 text-[10.5px] font-bold text-indigo-700 hover:bg-indigo-100 active:scale-95"
          >
            从剪贴板读取
          </button>
          <button
            type="button"
            disabled={isImporting || !pastedJsonText.trim()}
            onClick={() => void handleImportPastedJson()}
            className="flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-indigo-500 to-violet-600 px-4 py-2 text-[11px] font-black text-white shadow-sm shadow-indigo-500/20 disabled:opacity-40 active:scale-95"
          >
            <Check className="h-3.5 w-3.5" />
            {isImporting ? '解析导入中…' : '解析并导入角色卡'}
          </button>
        </div>
      </section>
    )}

    {showAiWriter && (
      <section className="rounded-3xl border border-pink-200/90 bg-white/95 backdrop-blur-xl p-5 shadow-[0_12px_36px_rgba(233,104,146,0.08)]">
        <div className="flex items-start justify-between gap-3">
          <div>
            <p className="flex items-center gap-1.5 text-xs font-black text-pink-700"><WandSparkles className="h-4 w-4 text-pink-500" />AI 角色卡编剧</p>
            <p className="mt-1 text-[9.5px] leading-relaxed text-slate-500">描述身份、性格、关系、背景与说话风格。生成后可逐项修改，确认前不会保存。</p>
          </div>
          <button type="button" onClick={() => setShowAiWriter(false)} className="rounded-lg p-1 text-slate-400 hover:text-slate-600" aria-label="关闭 AI 角色卡编剧"><X className="h-4 w-4" /></button>
        </div>

        <textarea
          value={aiBrief}
          onChange={(event) => setAiBrief(event.target.value)}
          maxLength={2000}
          rows={4}
          placeholder="例如：一位来自月面都市的冷面机械师，和用户是互相嘴硬的老搭档；说话简短毒舌，但遇到危险会保护用户……"
          className="mt-3 w-full resize-none rounded-2xl border border-pink-100 bg-slate-50/60 p-3 text-xs leading-relaxed text-slate-800 outline-none placeholder:text-slate-400 focus:border-pink-300 focus:bg-white"
        />
        <div className="mt-2 flex items-center justify-between">
          <span className="text-[9px] text-slate-400">{aiBrief.length}/2000 · 使用当前酒馆模型通道</span>
          <button type="button" onClick={() => void handleGenerateCard()} disabled={isGenerating || !aiBrief.trim()} className="flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-pink-500 to-rose-500 px-3.5 py-2 text-[10px] font-black text-white shadow-sm shadow-pink-500/20 disabled:opacity-40 active:scale-95">
            <RefreshCw className={`h-3.5 w-3.5 ${isGenerating ? 'animate-spin' : ''}`} />
            {isGenerating ? '正在创作...' : generatedCard ? '重新生成' : '生成角色卡'}
          </button>
        </div>

        {writerError && <p className="mt-3 rounded-xl border border-rose-200 bg-rose-50/80 px-3 py-2 text-[10px] leading-relaxed text-rose-700">{writerError}</p>}

        {generatedCard && (
          <div className="mt-4 space-y-3 border-t border-pink-100 pt-4">
            <div className="grid grid-cols-[64px_1fr] gap-2">
              <label className="text-[9px] font-bold text-slate-500">头像 Emoji<input value={generatedCard.avatar} onChange={(event) => updateGeneratedCard('avatar', event.target.value)} maxLength={8} className="mt-1 w-full rounded-xl border border-pink-100 bg-slate-50/60 p-2 text-center text-xl text-slate-800 outline-none focus:border-pink-300 focus:bg-white" /></label>
              <label className="text-[9px] font-bold text-slate-500">角色名称<input value={generatedCard.name} onChange={(event) => updateGeneratedCard('name', event.target.value)} maxLength={100} className="mt-1 w-full rounded-xl border border-pink-100 bg-slate-50/60 p-2.5 text-xs font-bold text-slate-800 outline-none focus:border-pink-300 focus:bg-white" /></label>
            </div>
            <label className="block text-[9px] font-bold text-slate-500">标签（用 / 分隔）<input value={generatedCard.tag} onChange={(event) => updateGeneratedCard('tag', event.target.value)} maxLength={120} className="mt-1 w-full rounded-xl border border-pink-100 bg-slate-50/60 p-2.5 text-xs text-slate-800 outline-none focus:border-pink-300 focus:bg-white" /></label>
            {([
              ['description', '角色简介', 12000, 3],
              ['personality', '性格与说话方式', 8000, 3],
              ['scenario', '初始场景', 8000, 3],
              ['firstMessage', '开场白', 12000, 4],
              ['mesExamples', '对话范例', 12000, 4],
              ['systemPromptAddon', '角色补充指令', 12000, 3],
            ] as const).map(([field, label, maxLength, rows]) => (
              <label key={field} className="block text-[9px] font-bold text-slate-500">{label}<textarea value={generatedCard[field] || ''} onChange={(event) => updateGeneratedCard(field, event.target.value)} maxLength={maxLength} rows={rows} className="mt-1 w-full resize-y rounded-xl border border-pink-100 bg-slate-50/60 p-2.5 text-xs leading-relaxed text-slate-800 outline-none focus:border-pink-300 focus:bg-white" /></label>
            ))}
            <div className="flex gap-2">
              <button
                type="button"
                onClick={(event) => void handleExportCard(event, generatedCard)}
                className="flex items-center justify-center gap-1 rounded-2xl border border-pink-200 bg-pink-50/80 px-3.5 py-2.5 text-xs font-bold text-pink-700 hover:bg-pink-100 transition active:scale-98 shadow-xs"
              >
                <Download className="h-3.5 w-3.5" />
                导出 JSON
              </button>
              <button
                type="button"
                onClick={handleSaveGeneratedCard}
                className="flex flex-1 items-center justify-center gap-1.5 rounded-2xl bg-gradient-to-r from-pink-500 to-rose-500 py-2.5 text-xs font-black text-white shadow-sm shadow-pink-500/20 active:scale-98"
              >
                <Save className="h-4 w-4" />
                确认并保存角色卡
              </button>
            </div>
          </div>
        )}
      </section>
    )}
  </>
);
