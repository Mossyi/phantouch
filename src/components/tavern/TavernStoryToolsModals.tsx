import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Check, Copy, Download, Plus, RotateCcw, Sparkles, Trash2, Users, X } from 'lucide-react';
import type { TavernCharacterCard } from '../../core/tavern/tavernTypes';
import { immersiveBodyText } from '../../core/tavern/immersiveEnvelope';
import { extractCleanStoryCopy, stripThinkingArtifacts } from '../../core/tavern/tavernTextSanitizer';
import { inspectChatSlopAndRepetition, TAVERN_REWRITE_STYLE_PRESETS, type TavernRewriteStyle } from '../../core/tavern/tavernSlopInspector';
import { auditTavernCharacterCard, exportTavernCardAsMarkdownSheet } from '../../core/tavern/tavernCardLinter';
import { formatDiceRollForChat, rollTavernDiceTray, TAVERN_DICE_SIDES, type TavernDiceRollMode, type TavernDiceRollRecord } from '../../core/tavern/tavernDiceTray';
import { buildTavernQuoteCardSvg, buildTavernQuoteCardSvgDataUrl, extractBestQuoteSnippet, type TavernQuoteCardTheme } from '../../core/tavern/tavernQuoteCard';
import { adjustCharacterStatValue, applyCharacterStatsTemplate, BUILT_IN_CHARACTER_STATS_TEMPLATES, MAX_CHARACTER_STATS_PER_CARD, rollbackCharacterStatLog, type TavernCharacterStatsState, type TavernStatColor } from '../../core/tavern/tavernCharacterStats';
import { MAX_RELATIONS_PER_SCENE, TAVERN_RELATION_ATTITUDE_LABELS, type TavernGroupRelationsState, type TavernRelationAttitude } from '../../core/tavern/tavernGroupRelations';
import { deleteCustomPhraseSnippet, listAllPhraseSnippets, saveCustomPhraseSnippet } from '../../core/tavern/tavernPhraseSnippets';
import type { TavernStoryChoice } from '../../core/tavern/tavernStoryChoices';
import { exportImageDataUrlWithResult, exportTextFileWithResult } from '../../core/ui/exportFile';
import { isNonComposingEnter } from '../../utils/ime';

// ============================================================
// 22. ST `Repetition-Inspector` & `SloppySeconds` 防套话与复读体检面板
// ============================================================

export interface TavernSlopInspectorModalProps {
  open: boolean;
  charName: string;
  messages: ReadonlyArray<{ role: string; content: string; hiddenFromAi?: boolean }>;
  onApplyAntiSlopToAuthorNote: (ruleText: string) => void;
  onClose: () => void;
}

export const TavernSlopInspectorModal: React.FC<TavernSlopInspectorModalProps> = ({
  open,
  charName,
  messages,
  onApplyAntiSlopToAuthorNote,
  onClose,
}) => {
  const report = useMemo(
    () => (open ? inspectChatSlopAndRepetition(messages) : null),
    [open, messages],
  );
  if (!open || !report) return null;

  const scoreTone = report.healthScore >= 80
    ? 'border-emerald-200 bg-emerald-50 text-emerald-700'
    : report.healthScore >= 55
      ? 'border-amber-200 bg-amber-50 text-amber-800'
      : 'border-rose-200 bg-rose-50 text-rose-700';

  const content = (
    <div
      className="fixed inset-0 z-[96] flex items-center justify-center bg-black/55 p-3 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        className="flex max-h-[86vh] w-full max-w-lg flex-col overflow-hidden rounded-3xl border border-amber-200 bg-white shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-amber-100 bg-amber-50/70 px-4 py-3">
          <div>
            <div className="text-xs font-black text-slate-800">🛡️ AI 防套话与复读体检（ST Repetition-Inspector）</div>
            <div className="text-[9.5px] text-slate-500">
              扫描「{charName}」最近 {report.totalAiMessages} 条 AI 回复中的高频八股文与跨回合复读短语
            </div>
          </div>
          <button type="button" onClick={onClose} aria-label="关闭防套话体检" className="rounded-xl p-1.5 text-slate-400 hover:bg-white hover:text-slate-700">
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-4 space-y-3" data-allow-scroll="true">
          <div className={`flex items-center justify-between rounded-2xl border px-3.5 py-2.5 ${scoreTone}`}>
            <div>
              <div className="text-[10px] font-bold opacity-80">当前文风自然度评分</div>
              <div className="text-lg font-black">{report.healthScore} / 100</div>
            </div>
            <div className="text-right text-[9.5px] font-bold">
              <div>命中套话：{report.clicheHits.length} 类</div>
              <div>跨轮复读：{report.repeatedPhrases.length} 组</div>
            </div>
          </div>

          <section className="space-y-1.5">
            <h4 className="text-[10.5px] font-black text-slate-700">高频 AI 套话命中</h4>
            {report.clicheHits.length === 0 ? (
              <p className="rounded-xl border border-emerald-100 bg-emerald-50/50 px-3 py-2 text-[10px] text-emerald-700">
                太棒了！近期 AI 回复中未检测到常见中英文 AI 套话。
              </p>
            ) : (
              <div className="flex flex-wrap gap-1.5">
                {report.clicheHits.map((hit) => (
                  <span key={hit.phrase} className="rounded-xl border border-rose-200 bg-rose-50 px-2 py-1 text-[10px] font-bold text-rose-700">
                    「{hit.phrase}」 ×{hit.count}
                  </span>
                ))}
              </div>
            )}
          </section>

          <section className="space-y-1.5">
            <h4 className="text-[10.5px] font-black text-slate-700">跨回合微复读短语</h4>
            {report.repeatedPhrases.length === 0 ? (
              <p className="rounded-xl border border-slate-100 bg-slate-50 px-3 py-2 text-[10px] text-slate-500">
                暂无明显跨回合重复句式。
              </p>
            ) : (
              <div className="flex flex-wrap gap-1.5">
                {report.repeatedPhrases.map((hit) => (
                  <span key={hit.phrase} className="rounded-xl border border-amber-200 bg-amber-50 px-2 py-1 text-[10px] font-bold text-amber-800">
                    {hit.phrase}（{hit.count}轮）
                  </span>
                ))}
              </div>
            )}
          </section>

          {report.suggestedAntiSlopRule && (
            <section className="space-y-2 rounded-2xl border border-indigo-200 bg-indigo-50/50 p-3">
              <div className="text-[10px] font-black text-indigo-900">💡 建议防复读负向约束</div>
              <p className="text-[10px] leading-relaxed text-slate-700">{report.suggestedAntiSlopRule}</p>
              <button
                type="button"
                onClick={() => {
                  onApplyAntiSlopToAuthorNote(report.suggestedAntiSlopRule);
                  onClose();
                }}
                className="w-full rounded-xl bg-indigo-600 py-2 text-[10.5px] font-black text-white shadow-xs hover:bg-indigo-700"
              >
                ✨ 一键追加到作者注释（立即生效）
              </button>
            </section>
          )}
        </div>
      </div>
    </div>
  );
  return typeof document !== 'undefined' ? createPortal(content, document.body) : content;
};

// ============================================================
// 23. ST `Rewrite / ProsePolisher` 单条 AI 回复无损润色改写弹窗
// ============================================================

export interface TavernRewriteMessageModalProps {
  open: boolean;
  charName: string;
  originalContent: string;
  loading: boolean;
  onRunRewrite: (style: TavernRewriteStyle, customInstruction?: string) => void | Promise<void>;
  onClose: () => void;
}

export const TavernRewriteMessageModal: React.FC<TavernRewriteMessageModalProps> = ({
  open,
  charName,
  originalContent,
  loading,
  onRunRewrite,
  onClose,
}) => {
  const [style, setStyle] = useState<TavernRewriteStyle>('polish');
  const [customInstruction, setCustomInstruction] = useState('');

  if (!open) return null;

  const content = (
    <div
      className="fixed inset-0 z-[96] flex items-center justify-center bg-black/55 p-3 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        className="flex max-h-[86vh] w-full max-w-lg flex-col overflow-hidden rounded-3xl border border-violet-200 bg-white shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-violet-100 bg-violet-50/70 px-4 py-3">
          <div>
            <div className="text-xs font-black text-slate-800">🪄 无损润色与文风改写（ST ProsePolisher）</div>
            <div className="text-[9.5px] text-slate-500">
              保留「{charName}」原剧情走向并生成新候选 (Swipe)，随时可左右切回原版
            </div>
          </div>
          <button type="button" onClick={onClose} aria-label="关闭润色改写" className="rounded-xl p-1.5 text-slate-400 hover:bg-white hover:text-slate-700">
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-4 space-y-3" data-allow-scroll="true">
          <div className="rounded-2xl border border-slate-200 bg-slate-50/80 p-2.5 text-[10px] leading-relaxed text-slate-600 line-clamp-4">
            {immersiveBodyText(originalContent).trim() || originalContent}
          </div>

          <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
            {TAVERN_REWRITE_STYLE_PRESETS.map((preset) => (
              <button
                key={preset.id}
                type="button"
                onClick={() => setStyle(preset.id)}
                className={`rounded-2xl border p-2.5 text-left transition ${
                  style === preset.id
                    ? 'border-violet-400 bg-violet-50 shadow-xs'
                    : 'border-slate-200 bg-white hover:border-violet-200'
                }`}
              >
                <div className="text-[10.5px] font-black text-slate-800">{preset.label}</div>
                <p className="mt-0.5 text-[9px] leading-snug text-slate-500">{preset.desc}</p>
              </button>
            ))}
          </div>

          <div>
            <label className="block text-[10px] font-black text-slate-700">自定义改写要求（选填，填写后自动按自定义执行）</label>
            <textarea
              rows={2}
              value={customInstruction}
              onChange={(e) => {
                setCustomInstruction(e.target.value);
                if (e.target.value.trim()) setStyle('custom');
              }}
              placeholder="例如：改成更冷淡克制的口吻；去掉最后一段心理总结；多描写窗外雨声……"
              className="mt-1 w-full resize-y rounded-xl border border-violet-200 bg-white p-2.5 text-[11px] text-slate-800 outline-none focus:border-violet-400"
            />
          </div>
        </div>

        <div className="flex items-center justify-end gap-2 border-t border-slate-100 bg-slate-50/70 px-4 py-2.5">
          <button type="button" onClick={onClose} className="rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-[10px] font-bold text-slate-600">
            取消
          </button>
          <button
            type="button"
            disabled={loading}
            onClick={() => { void onRunRewrite(customInstruction.trim() ? 'custom' : style, customInstruction.trim() || undefined); }}
            className="inline-flex items-center gap-1 rounded-xl bg-gradient-to-r from-violet-600 to-pink-600 px-4 py-1.5 text-[10.5px] font-black text-white shadow-sm disabled:opacity-50"
          >
            <Sparkles className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
            {loading ? '润色生成中…' : '生成润色新候选'}
          </button>
        </div>
      </div>
    </div>
  );
  return typeof document !== 'undefined' ? createPortal(content, document.body) : content;
};

// ============================================================
// 24. ST `NovelMode` 全屏纯享沉浸小说阅读器模式
// ============================================================

export interface TavernNovelReaderModalProps {
  open: boolean;
  charName: string;
  userName: string;
  messages: ReadonlyArray<{ id: string; role: string; content: string; speakerCardId?: string; hiddenFromAi?: boolean; timestamp?: number }>;
  resolveSpeakerName?: (msg: { role: string; speakerCardId?: string }) => string;
  onExportStory?: (format: 'markdown' | 'html' | 'txt') => void;
  onClose: () => void;
}

export const TavernNovelReaderModal: React.FC<TavernNovelReaderModalProps> = ({
  open,
  charName,
  userName,
  messages,
  resolveSpeakerName,
  onExportStory,
  onClose,
}) => {
  const [theme, setTheme] = useState<'paper' | 'sepia' | 'night'>(() => (
    typeof document !== 'undefined' && document.documentElement.dataset.theme === 'neon' ? 'night' : 'sepia'
  ));
  const userPickedThemeRef = useRef(false);
  useEffect(() => {
    if (!open || userPickedThemeRef.current) return;
    if (typeof document !== 'undefined' && document.documentElement.dataset.theme === 'neon') {
      setTheme('night');
    }
  }, [open]);
  const [fontSize, setFontSize] = useState<number>(16);
  const [scrollPct, setScrollPct] = useState<number>(0);

  const visibleEntries = useMemo(() => (
    messages
      .filter((m) => !m.hiddenFromAi && (m.role === 'user' || m.role === 'assistant'))
      .map((m, idx) => {
        const rawBody = stripThinkingArtifacts(immersiveBodyText(m.content), false);
        const cleanText = extractCleanStoryCopy(rawBody)
          .replace(/<\s*(?:StatusBlock|status_block|status_panel|char_status|UpdateVariable|options|choices)\b[^>]*>[\s\S]*?<\s*\/\s*(?:StatusBlock|status_block|status_panel|char_status|UpdateVariable|options|choices)\s*>/gi, '')
          .replace(/<[^>]+>/g, '')
          .replace(/\n{3,}/g, '\n\n')
          .trim();
        return {
          id: m.id,
          floor: idx + 1,
          speaker: resolveSpeakerName
            ? resolveSpeakerName(m)
            : (m.role === 'user' ? userName : charName),
          isUser: m.role === 'user',
          text: cleanText,
        };
      })
      .filter((item) => item.text.length > 0)
  ), [messages, charName, userName, resolveSpeakerName]);

  if (!open) return null;

  const themeClass = theme === 'night'
    ? 'bg-[#141218] text-[#e5e0ec] border-white/10'
    : theme === 'sepia'
      ? 'bg-[#f8f2e4] text-[#352b1f] border-[#e6d8be]'
      : 'bg-[#ffffff] text-[#1e293b] border-slate-200';

  const content = (
    <div className="fixed inset-0 z-[97] flex flex-col bg-black/70 backdrop-blur-sm">
      <div className={`tavern-novel-reader-surface tavern-novel-reader-${theme} mx-auto flex h-full w-full max-w-3xl flex-col border-x shadow-2xl ${themeClass}`}>
        <header className="pt-safe-header flex flex-wrap items-center justify-between gap-2 border-b border-current/10 px-4 py-2.5">
          <div className="min-w-0">
            <div className="truncate text-xs font-black">📖 《{charName}》 · 纯享小说阅读器（{visibleEntries.length} 幕 · 已读 {scrollPct}%）</div>
          </div>
          <div className="flex flex-wrap items-center gap-1.5 text-[10px]">
            {([['paper', '宣纸'], ['sepia', '护眼'], ['night', '深夜']] as const).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => { userPickedThemeRef.current = true; setTheme(key); }}
                className={`rounded-lg border px-2 py-0.5 font-bold ${theme === key ? 'border-pink-500 bg-pink-500 text-white' : 'border-current/20 opacity-75 hover:opacity-100'}`}
              >
                {label}
              </button>
            ))}
            <button
              type="button"
              onClick={() => setFontSize((s) => Math.max(13, s - 1))}
              className="rounded-lg border border-current/20 px-1.5 py-0.5 font-bold"
            >
              A-
            </button>
            <span className="font-mono text-[9.5px] opacity-75">{fontSize}px</span>
            <button
              type="button"
              onClick={() => setFontSize((s) => Math.min(22, s + 1))}
              className="rounded-lg border border-current/20 px-1.5 py-0.5 font-bold"
            >
              A+
            </button>
            {onExportStory && (
              <button
                type="button"
                onClick={() => onExportStory('html')}
                className="rounded-lg border border-current/20 px-2 py-0.5 font-bold hover:opacity-100"
              >
                导出电子书
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label="退出小说阅读器"
              className="rounded-xl border border-current/20 p-1 hover:opacity-100"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </header>

        <div
          className="flex-1 overflow-y-auto px-5 pt-6 pb-[max(1.5rem,env(safe-area-inset-bottom,0px))] sm:px-10"
          data-allow-scroll="true"
          onScroll={(e) => {
            const el = e.currentTarget;
            const max = Math.max(1, el.scrollHeight - el.clientHeight);
            setScrollPct(Math.min(100, Math.round((el.scrollTop / max) * 100)));
          }}
        >
          {visibleEntries.length === 0 ? (
            <p className="py-12 text-center text-sm opacity-60">当前对话还没有可阅读的正文内容。</p>
          ) : (
            <article className="mx-auto max-w-2xl space-y-6" style={{ fontSize: `${fontSize}px`, lineHeight: 1.9 }}>
              {visibleEntries.map((entry) => (
                <section key={entry.id} className="space-y-1.5">
                  <div className="flex items-center gap-2 text-[11px] font-bold opacity-55">
                    <span>{entry.speaker}</span>
                    <span>·</span>
                    <span>第 {entry.floor} 幕</span>
                  </div>
                  <div className="whitespace-pre-wrap break-words indent-[2em]">
                    {entry.text}
                  </div>
                </section>
              ))}
            </article>
          )}
        </div>
      </div>
    </div>
  );
  return typeof document !== 'undefined' ? createPortal(content, document.body) : content;
};

// ============================================================
// 25. ST `Qvink MessageSummarize` 分段剧情章回折叠压缩弹窗
// ============================================================

export interface TavernChapterCollapseModalProps {
  open: boolean;
  charName: string;
  totalMessages: number;
  loading: boolean;
  onRunCollapse: (startFloor: number, endFloor: number, hideOriginals: boolean) => void | Promise<void>;
  onClose: () => void;
}

export const TavernChapterCollapseModal: React.FC<TavernChapterCollapseModalProps> = ({
  open,
  charName,
  totalMessages,
  loading,
  onRunCollapse,
  onClose,
}) => {
  const [startFloor, setStartFloor] = useState(1);
  const [endFloor, setEndFloor] = useState(Math.max(1, Math.min(20, totalMessages)));
  const [hideOriginals, setHideOriginals] = useState(true);

  useEffect(() => {
    if (open) {
      setStartFloor(1);
      setEndFloor(Math.max(1, Math.min(20, totalMessages)));
    }
  }, [open, totalMessages]);

  if (!open) return null;

  const validRange = totalMessages > 0 && Number.isSafeInteger(startFloor) && Number.isSafeInteger(endFloor) && startFloor >= 1 && endFloor >= startFloor && endFloor <= totalMessages;

  const content = (
    <div
      className="fixed inset-0 z-[96] flex items-center justify-center bg-black/55 p-3 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        className="flex max-h-[84vh] w-full max-w-md flex-col overflow-hidden rounded-3xl border border-indigo-200 bg-white shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-indigo-100 bg-indigo-50/70 px-4 py-3">
          <div>
            <div className="text-xs font-black text-slate-800">📦 分段剧情章回折叠（ST Qvink）</div>
            <div className="text-[9.5px] text-slate-500">
              将「{charName}」指定楼层区间浓缩为章回摘要，并可选对 AI 隐藏原文以释放海量上下文
            </div>
          </div>
          <button type="button" onClick={onClose} aria-label="关闭章回折叠" className="rounded-xl p-1.5 text-slate-400 hover:bg-white hover:text-slate-700">
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="space-y-3 p-4 text-[10.5px]">
          <div className="grid grid-cols-2 gap-2.5">
            <label className="font-bold text-slate-600">
              起始楼层（共 {totalMessages} 楼）
              <input
                type="number"
                min={1}
                max={Math.max(1, totalMessages)}
                value={startFloor}
                onChange={(e) => setStartFloor(Math.max(1, Number(e.target.value) || 1))}
                className="mt-1 w-full rounded-xl border border-indigo-200 bg-white px-2.5 py-1.5 font-mono text-xs text-slate-800"
              />
            </label>
            <label className="font-bold text-slate-600">
              结束楼层
              <input
                type="number"
                min={startFloor}
                max={Math.max(1, totalMessages)}
                value={endFloor}
                onChange={(e) => setEndFloor(Math.max(startFloor, Math.min(totalMessages, Number(e.target.value) || startFloor)))}
                className="mt-1 w-full rounded-xl border border-indigo-200 bg-white px-2.5 py-1.5 font-mono text-xs text-slate-800"
              />
            </label>
          </div>

          <label className="flex items-start gap-2 rounded-2xl border border-indigo-100 bg-indigo-50/50 p-2.5 text-[10px] font-bold text-indigo-900 cursor-pointer">
            <input
              type="checkbox"
              checked={hideOriginals}
              onChange={(e) => setHideOriginals(e.target.checked)}
              className="mt-0.5 accent-indigo-600"
            />
            <span>折叠后对 AI 隐藏参与摘要的 #{startFloor}–#{endFloor} 普通原文，保留已钉选与未参与摘要的楼层。界面仍可完整回看。</span>
          </label>
        </div>

        <div className="flex items-center justify-end gap-2 border-t border-slate-100 bg-slate-50/70 px-4 py-2.5">
          <button type="button" onClick={onClose} className="rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-[10px] font-bold text-slate-600">
            取消
          </button>
          <button
            type="button"
            disabled={!validRange || loading}
            onClick={() => { void onRunCollapse(startFloor, endFloor, hideOriginals); }}
            className="inline-flex items-center gap-1 rounded-xl bg-indigo-600 px-4 py-1.5 text-[10.5px] font-black text-white shadow-sm hover:bg-indigo-700 disabled:opacity-40"
          >
            <Sparkles className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
            {loading ? '浓缩总结中…' : `生成 #${startFloor}–#${endFloor} 章回摘要`}
          </button>
        </div>
      </div>
    </div>
  );
  return typeof document !== 'undefined' ? createPortal(content, document.body) : content;
};

// ============================================================
// 26. 聊天内角色档案速查卡 & Markdown 设定集说明书导出 (/bio)
// ============================================================

export interface TavernCharacterBioModalProps {
  open: boolean;
  card: TavernCharacterCard;
  onClose: () => void;
}

export const TavernCharacterBioModal: React.FC<TavernCharacterBioModalProps> = ({
  open,
  card,
  onClose,
}) => {
  const audit = useMemo(() => (open ? auditTavernCharacterCard(card) : null), [open, card]);
  if (!open || !audit) return null;

  const handleExportMd = () => {
    const md = exportTavernCardAsMarkdownSheet(card);
    const fileName = `${(card.name || 'character').replace(/[\\/:*?"<>|\s]+/g, '_')}_dossier.md`;
    void exportTextFileWithResult(fileName, md, { dialogTitle: '导出角色档案 Markdown' }).catch(() => {});
  };

  const content = (
    <div
      className="fixed inset-0 z-[96] flex items-center justify-center bg-black/55 p-3 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        className="flex max-h-[86vh] w-full max-w-lg flex-col overflow-hidden rounded-3xl border border-pink-200 bg-white shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-pink-100 bg-pink-50/70 px-4 py-3">
          <div>
            <div className="text-xs font-black text-slate-800">🪪 {card.nickname ? `${card.name}（${card.nickname}）` : card.name} · 角色设定速查</div>
            <div className="text-[9.5px] text-slate-500">
              常驻 ~{audit.permanentTokens} tok · 健康评分 {audit.score}/100 · 内置世界书 {card.worldBookEntries?.length || 0} 条
            </div>
          </div>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={handleExportMd}
              className="inline-flex items-center gap-1 rounded-xl border border-pink-200 bg-white px-2.5 py-1 text-[9.5px] font-black text-pink-700 hover:bg-pink-50"
            >
              <Download className="h-3 w-3" />
              导出 .md
            </button>
            <button type="button" onClick={onClose} aria-label="关闭角色速查" className="rounded-xl p-1.5 text-slate-400 hover:bg-white hover:text-slate-700">
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto p-4 space-y-3 text-[10.5px]" data-allow-scroll="true">
          {card.tags && card.tags.length > 0 && (
            <div className="flex flex-wrap gap-1">
              {card.tags.map((t) => (
                <span key={t} className="rounded-full bg-pink-100 px-2 py-0.5 text-[9px] font-bold text-pink-700">
                  #{t}
                </span>
              ))}
            </div>
          )}
          {card.description && (
            <section className="rounded-2xl border border-slate-100 bg-slate-50/70 p-3">
              <h4 className="mb-1 text-[10px] font-black text-slate-700">角色描述</h4>
              <p className="whitespace-pre-wrap leading-relaxed text-slate-600">{card.description}</p>
            </section>
          )}
          {card.personality && (
            <section className="rounded-2xl border border-slate-100 bg-slate-50/70 p-3">
              <h4 className="mb-1 text-[10px] font-black text-slate-700">性格设定</h4>
              <p className="whitespace-pre-wrap leading-relaxed text-slate-600">{card.personality}</p>
            </section>
          )}
          {card.scenario && (
            <section className="rounded-2xl border border-slate-100 bg-slate-50/70 p-3">
              <h4 className="mb-1 text-[10px] font-black text-slate-700">世界与场景</h4>
              <p className="whitespace-pre-wrap leading-relaxed text-slate-600">{card.scenario}</p>
            </section>
          )}
        </div>
      </div>
    </div>
  );
  return typeof document !== 'undefined' ? createPortal(content, document.body) : content;
};

// ============================================================
// 27. ST `Extension-Dice` 可视化 D&D 多面骰盘（优势/劣势 + 历史记录）
// ============================================================

export interface TavernDiceTrayModalProps {
  open: boolean;
  onSendRollToChat: (formattedText: string, asSystemNote: boolean) => void;
  onClose: () => void;
}

export const TavernDiceTrayModal: React.FC<TavernDiceTrayModalProps> = ({
  open,
  onSendRollToChat,
  onClose,
}) => {
  const [sides, setSides] = useState<number>(20);
  const [count, setCount] = useState<number>(1);
  const [modifier, setModifier] = useState<number>(0);
  const [mode, setMode] = useState<TavernDiceRollMode>('normal');
  const [label, setLabel] = useState<string>('');
  const [history, setHistory] = useState<TavernDiceRollRecord[]>([]);

  if (!open) return null;

  const latest = history[0] || null;
  const doRoll = (overrideSides?: number) => {
    const rec = rollTavernDiceTray({
      sides: overrideSides ?? sides,
      count,
      modifier,
      mode,
      label,
    });
    if (overrideSides) setSides(overrideSides);
    setHistory((prev) => [rec, ...prev].slice(0, 12));
  };

  const content = (
    <div
      className="fixed inset-0 z-[96] flex items-center justify-center bg-black/55 p-3 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        className="flex max-h-[86vh] w-full max-w-md flex-col overflow-hidden rounded-3xl border border-violet-200 bg-white shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-violet-100 bg-violet-50/70 px-4 py-3">
          <div>
            <div className="text-xs font-black text-slate-800">🎲 可视化跑团骰盘（ST Extension-Dice）</div>
            <div className="text-[9.5px] text-slate-500">支持 d4–d100、修正值、D&amp;D 5e 优势/劣势检定与大成功判定</div>
          </div>
          <button type="button" onClick={onClose} aria-label="关闭跑团骰盘" className="rounded-xl p-1.5 text-slate-400 hover:bg-white hover:text-slate-700">
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-4 space-y-3" data-allow-scroll="true">
          <div className="grid grid-cols-4 gap-1.5 sm:grid-cols-7">
            {TAVERN_DICE_SIDES.map((s) => (
              <button
                key={s}
                type="button"
                onClick={() => doRoll(s)}
                className={`rounded-xl border py-2 text-center font-mono text-[11px] font-black transition active:scale-95 ${
                  sides === s
                    ? 'border-violet-500 bg-violet-600 text-white shadow-sm'
                    : 'border-violet-200 bg-violet-50/60 text-violet-800 hover:bg-violet-100'
                }`}
              >
                d{s}
              </button>
            ))}
          </div>

          <div className="grid grid-cols-3 gap-2 text-[10px]">
            <label className="font-bold text-slate-600">
              颗数
              <input
                type="number"
                min={1}
                max={20}
                disabled={mode !== 'normal'}
                value={mode === 'normal' ? count : 2}
                onChange={(e) => setCount(Math.min(20, Math.max(1, Number(e.target.value) || 1)))}
                className="mt-0.5 w-full rounded-xl border border-slate-200 bg-white px-2 py-1 font-mono text-xs disabled:opacity-50"
              />
            </label>
            <label className="font-bold text-slate-600">
              修正值 (+/-)
              <input
                type="number"
                min={-99}
                max={99}
                value={modifier}
                onChange={(e) => setModifier(Number(e.target.value) || 0)}
                className="mt-0.5 w-full rounded-xl border border-slate-200 bg-white px-2 py-1 font-mono text-xs"
              />
            </label>
            <label className="font-bold text-slate-600">
              检定模式
              <select
                value={mode}
                onChange={(e) => setMode(e.target.value as TavernDiceRollMode)}
                className="mt-0.5 w-full rounded-xl border border-slate-200 bg-white px-1.5 py-1 text-[10.5px] font-bold"
              >
                <option value="normal">普通</option>
                <option value="advantage">优势 (高)</option>
                <option value="disadvantage">劣势 (低)</option>
              </select>
            </label>
          </div>

          <div className="flex gap-1.5">
            <input
              type="text"
              value={label}
              maxLength={40}
              onChange={(e) => setLabel(e.target.value)}
              placeholder="检定项名称（如：察觉检定 / 魅力游说 / 敏捷豁免）"
              className="min-w-0 flex-1 rounded-xl border border-violet-200 bg-white px-2.5 py-1.5 text-[11px] outline-none focus:border-violet-400"
            />
            <button
              type="button"
              onClick={() => doRoll()}
              className="shrink-0 rounded-xl bg-gradient-to-r from-violet-600 to-indigo-600 px-3.5 py-1.5 text-[11px] font-black text-white shadow-sm active:scale-95"
            >
              掷骰！
            </button>
          </div>

          {latest && (
            <div className={`rounded-2xl border p-3 text-center space-y-2 ${
              latest.crit === 'nat_max'
                ? 'border-emerald-300 bg-emerald-50'
                : latest.crit === 'nat_one'
                  ? 'border-rose-300 bg-rose-50'
                  : 'border-violet-200 bg-violet-50/50'
            }`}>
              <div className="font-mono text-3xl font-black text-slate-900">{latest.total}</div>
              <div className="text-[10.5px] font-bold text-slate-700">{formatDiceRollForChat(latest)}</div>
              <div className="grid grid-cols-2 gap-1.5 pt-1">
                <button
                  type="button"
                  onClick={() => {
                    onSendRollToChat(formatDiceRollForChat(latest), true);
                    onClose();
                  }}
                  className="rounded-xl border border-violet-300 bg-white py-1.5 text-[10px] font-black text-violet-700 hover:bg-violet-50"
                >
                  记入旁白注记
                </button>
                <button
                  type="button"
                  onClick={() => {
                    onSendRollToChat(formatDiceRollForChat(latest), false);
                    onClose();
                  }}
                  className="rounded-xl bg-violet-600 py-1.5 text-[10px] font-black text-white hover:bg-violet-700"
                >
                  直接发给 AI 判果
                </button>
              </div>
            </div>
          )}

          {history.length > 1 && (
            <div className="space-y-1">
              <div className="text-[9.5px] font-black text-slate-500">本次掷骰历史</div>
              <div className="max-h-28 space-y-1 overflow-y-auto">
                {history.slice(1).map((rec) => (
                  <div key={rec.id} className="rounded-xl border border-slate-100 bg-slate-50 px-2.5 py-1 text-[9.5px] text-slate-600">
                    {formatDiceRollForChat(rec)}
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
  return typeof document !== 'undefined' ? createPortal(content, document.body) : content;
};

// ============================================================
// 28. 精美台词金句海报卡片生成器（纯离线 SVG / PNG 导出）
// ============================================================

export interface TavernQuoteCardModalProps {
  open: boolean;
  charName: string;
  initialQuote: string;
  floor?: number;
  onClose: () => void;
}

export const TavernQuoteCardModal: React.FC<TavernQuoteCardModalProps> = ({
  open,
  charName,
  initialQuote,
  floor,
  onClose,
}) => {
  const [quote, setQuote] = useState(() => extractBestQuoteSnippet(initialQuote));
  const [theme, setTheme] = useState<TavernQuoteCardTheme>('velvet_night');

  useEffect(() => {
    if (open) setQuote(extractBestQuoteSnippet(initialQuote));
  }, [open, initialQuote]);

  if (!open) return null;

  const previewUrl = buildTavernQuoteCardSvgDataUrl({ charName, quote, floor, theme });

  const handleDownloadPng = async () => {
    const svgText = buildTavernQuoteCardSvg({ charName, quote, floor, theme });
    const safeName = `${(charName || 'tavern').replace(/[\\/:*?"<>|\s]+/g, '_')}_quote`;
    try {
      const img = new Image();
      const svgBlob = new Blob([svgText], { type: 'image/svg+xml;charset=utf-8' });
      const svgUrl = URL.createObjectURL(svgBlob);
      try {
        await new Promise<void>((resolve, reject) => {
          img.onload = () => resolve();
          img.onerror = () => reject(new Error('SVG 渲染失败'));
          img.src = svgUrl;
        });
        const canvas = document.createElement('canvas');
        canvas.width = 1080;
        canvas.height = 1350;
        const ctx = canvas.getContext('2d');
        if (ctx) {
          ctx.drawImage(img, 0, 0);
          const pngUrl = canvas.toDataURL('image/png');
          await exportImageDataUrlWithResult(`${safeName}.png`, pngUrl);
        }
      } finally {
        URL.revokeObjectURL(svgUrl);
      }
    } catch {
      await exportTextFileWithResult(`${safeName}.svg`, svgText, { dialogTitle: '导出金句海报 SVG' }).catch(() => {});
    }
  };

  const content = (
    <div
      className="fixed inset-0 z-[96] flex items-center justify-center bg-black/60 p-3 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        className="flex max-h-[88vh] w-full max-w-lg flex-col overflow-hidden rounded-3xl border border-pink-200 bg-white shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-pink-100 bg-pink-50/70 px-4 py-3">
          <div>
            <div className="text-xs font-black text-slate-800">🖼️ 剧情金句海报卡片生成器</div>
            <div className="text-[9.5px] text-slate-500">可自由微调台词、切换三套美学主题并导出 1080×1350 高清 PNG 海报</div>
          </div>
          <button type="button" onClick={onClose} aria-label="关闭金句海报" className="rounded-xl p-1.5 text-slate-400 hover:bg-white hover:text-slate-700">
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-4 space-y-3" data-allow-scroll="true">
          <div className="flex flex-wrap gap-1.5">
            {([
              ['velvet_night', '🌹 暗夜丝绒'],
              ['paper_journal', '📜 宣纸手账'],
              ['starlight_glass', '🌌 星穹琉璃'],
            ] as const).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => setTheme(key)}
                className={`rounded-xl border px-2.5 py-1 text-[10px] font-black transition ${
                  theme === key
                    ? 'border-pink-500 bg-pink-500 text-white'
                    : 'border-pink-200 bg-pink-50/50 text-slate-700 hover:bg-pink-100'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          <div className="flex justify-center rounded-2xl bg-slate-100/80 p-3">
            <img src={previewUrl} alt="台词金句海报预览" className="max-h-64 rounded-2xl shadow-lg" />
          </div>

          <textarea
            rows={3}
            maxLength={220}
            value={quote}
            onChange={(e) => setQuote(e.target.value)}
            placeholder="编辑要印在海报上的台词或剧情片段…"
            className="w-full resize-y rounded-xl border border-pink-200 bg-white p-2.5 text-xs leading-relaxed text-slate-800 outline-none focus:border-pink-400"
          />
        </div>

        <div className="flex items-center justify-end gap-2 border-t border-slate-100 bg-slate-50/70 px-4 py-2.5">
          <button type="button" onClick={onClose} className="rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-[10px] font-bold text-slate-600">
            关闭
          </button>
          <button
            type="button"
            disabled={!quote.trim()}
            onClick={() => { void handleDownloadPng(); }}
            className="inline-flex items-center gap-1 rounded-xl bg-gradient-to-r from-pink-500 to-rose-500 px-4 py-1.5 text-[10.5px] font-black text-white shadow-sm disabled:opacity-40"
          >
            <Download className="h-3.5 w-3.5" />
            导出高清 PNG 海报
          </button>
        </div>
      </div>
    </div>
  );
  return typeof document !== 'undefined' ? createPortal(content, document.body) : content;
};

// ============================================================
// 29. ST `BetterSimTracker` / `CharacterStats` 数值化关系与 RPG 属性面板
// ============================================================

export interface TavernCharacterStatsModalProps {
  open: boolean;
  charName: string;
  state: TavernCharacterStatsState;
  syncing?: boolean;
  onChange: (next: TavernCharacterStatsState) => void;
  onAiSync?: () => void | Promise<void>;
  onClose: () => void;
}

const STAT_BAR_COLORS: Record<TavernStatColor, string> = {
  pink: 'bg-pink-500',
  emerald: 'bg-emerald-500',
  sky: 'bg-sky-500',
  amber: 'bg-amber-500',
  violet: 'bg-violet-500',
  rose: 'bg-rose-500',
};

export const TavernCharacterStatsModal: React.FC<TavernCharacterStatsModalProps> = ({
  open,
  charName,
  state,
  syncing = false,
  onChange,
  onAiSync,
  onClose,
}) => {
  const [newStatName, setNewStatName] = useState('');
  const [newStatMax, setNewStatMax] = useState(100);
  const [newStatColor, setNewStatColor] = useState<TavernStatColor>('pink');

  if (!open) return null;

  const handleAddStat = () => {
    const name = newStatName.trim().slice(0, 24);
    if (!name || state.stats.length >= MAX_CHARACTER_STATS_PER_CARD) return;
    const max = Math.max(1, Math.round(newStatMax) || 100);
    onChange({
      ...state,
      enabled: true,
      stats: [
        ...state.stats,
        {
          id: `stat_${Date.now().toString(36)}`,
          name,
          value: Math.round(max * 0.5),
          min: 0,
          max,
          color: newStatColor,
        },
      ],
    });
    setNewStatName('');
  };

  const content = (
    <div
      className="fixed inset-0 z-[96] flex items-center justify-center bg-black/55 p-3 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        className="flex max-h-[88vh] w-full max-w-lg flex-col overflow-hidden rounded-3xl border border-pink-200 bg-white shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-pink-100 bg-pink-50/70 px-4 py-3">
          <div>
            <div className="text-xs font-black text-slate-800">📊 角色关系与属性面板（ST BetterSimTracker）· {charName}</div>
            <div className="text-[9.5px] text-slate-500">
              实时数值进度条 + @D{state.injectDepth} 自动注入上下文 + 变更历史回滚
            </div>
          </div>
          <button type="button" onClick={onClose} aria-label="关闭关系属性面板" className="rounded-xl p-1.5 text-slate-400 hover:bg-white hover:text-slate-700">
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-4 space-y-3" data-allow-scroll="true">
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-pink-200/80 bg-pink-50/40 p-2.5 text-[10px]">
            <label className="inline-flex items-center gap-1.5 font-black text-pink-900 cursor-pointer">
              <input
                type="checkbox"
                checked={state.enabled}
                onChange={(e) => onChange({ ...state, enabled: e.target.checked })}
                className="accent-pink-600"
              />
              <span>启用数值注入</span>
            </label>
            <label className="inline-flex items-center gap-1 font-bold text-slate-600">
              <span>@D</span>
              <input
                type="number"
                min={0}
                max={8}
                value={state.injectDepth}
                onChange={(e) => onChange({ ...state, injectDepth: Math.min(8, Math.max(0, Number(e.target.value) || 0)) })}
                className="w-11 rounded-lg border border-pink-200 bg-white px-1 py-0.5 text-center font-mono text-[10px]"
              />
            </label>
            {onAiSync && state.stats.length > 0 && (
              <button
                type="button"
                disabled={syncing}
                onClick={() => { void onAiSync(); }}
                className="inline-flex items-center gap-1 rounded-xl bg-pink-600 px-2.5 py-1 text-[10px] font-black text-white shadow-xs hover:bg-pink-700 disabled:opacity-50"
              >
                <Sparkles className={`h-3 w-3 ${syncing ? 'animate-spin' : ''}`} />
                {syncing ? '结算中…' : '✨ AI 剧情结算数值'}
              </button>
            )}
          </div>

          <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-3">
            {BUILT_IN_CHARACTER_STATS_TEMPLATES.map((tpl) => (
              <button
                key={tpl.id}
                type="button"
                onClick={() => onChange(applyCharacterStatsTemplate(state, tpl.id))}
                className="rounded-2xl border border-slate-200 bg-slate-50/70 p-2 text-left hover:border-pink-300 hover:bg-pink-50/40"
              >
                <div className="text-[10px] font-black text-slate-800">{tpl.label}</div>
                <p className="mt-0.5 text-[8.5px] leading-snug text-slate-500">{tpl.description}</p>
              </button>
            ))}
          </div>

          {state.stats.length > 0 && (
            <div className="space-y-2">
              {state.stats.map((stat) => {
                const pct = Math.max(0, Math.min(100, Math.round(((stat.value - stat.min) / Math.max(1, stat.max - stat.min)) * 100)));
                return (
                  <div key={stat.id} className="rounded-2xl border border-slate-200 bg-white p-2.5 space-y-1.5">
                    <div className="flex items-center justify-between gap-2 text-[10.5px]">
                      <span className="font-black text-slate-800">{stat.name}</span>
                      <div className="flex items-center gap-1 font-mono text-[10px]">
                        <button type="button" onClick={() => onChange(adjustCharacterStatValue(state, stat.id, -5).state)} className="rounded bg-slate-100 px-1.5 py-0.5 font-bold hover:bg-rose-100">-5</button>
                        <button type="button" onClick={() => onChange(adjustCharacterStatValue(state, stat.id, -1).state)} className="rounded bg-slate-100 px-1.5 py-0.5 font-bold hover:bg-rose-100">-1</button>
                        <span className="min-w-[52px] text-center font-black text-slate-700">{stat.value}/{stat.max}</span>
                        <button type="button" onClick={() => onChange(adjustCharacterStatValue(state, stat.id, 1).state)} className="rounded bg-slate-100 px-1.5 py-0.5 font-bold hover:bg-emerald-100">+1</button>
                        <button type="button" onClick={() => onChange(adjustCharacterStatValue(state, stat.id, 5).state)} className="rounded bg-slate-100 px-1.5 py-0.5 font-bold hover:bg-emerald-100">+5</button>
                        <button
                          type="button"
                          aria-label={`删除属性 ${stat.name}`}
                          onClick={() => onChange({ ...state, stats: state.stats.filter((s) => s.id !== stat.id) })}
                          className="ml-1 text-slate-400 hover:text-rose-500"
                        >
                          <Trash2 className="h-3 w-3" />
                        </button>
                      </div>
                    </div>
                    <div className="h-2 w-full overflow-hidden rounded-full bg-slate-100">
                      <div className={`h-full rounded-full transition-all ${STAT_BAR_COLORS[stat.color]}`} style={{ width: `${pct}%` }} />
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {state.stats.length < MAX_CHARACTER_STATS_PER_CARD && (
            <div className="flex flex-wrap items-center gap-1.5 rounded-2xl border border-dashed border-pink-200 bg-pink-50/25 p-2.5 text-[10px]">
              <input
                type="text"
                value={newStatName}
                maxLength={24}
                onChange={(e) => setNewStatName(e.target.value)}
                placeholder="新增属性名（如：默契度 / 金币）"
                className="min-w-[120px] flex-1 rounded-xl border border-pink-200 bg-white px-2.5 py-1 text-[11px] outline-none"
              />
              <input
                type="number"
                min={1}
                max={9999}
                value={newStatMax}
                onChange={(e) => setNewStatMax(Number(e.target.value) || 100)}
                className="w-16 rounded-xl border border-pink-200 bg-white px-2 py-1 font-mono text-[10.5px]"
                title="最大值"
              />
              <select
                value={newStatColor}
                onChange={(e) => setNewStatColor(e.target.value as TavernStatColor)}
                className="rounded-xl border border-pink-200 bg-white px-2 py-1 text-[10px] font-bold"
              >
                <option value="pink">粉</option>
                <option value="emerald">绿</option>
                <option value="sky">蓝</option>
                <option value="amber">橙</option>
                <option value="violet">紫</option>
                <option value="rose">红</option>
              </select>
              <button
                type="button"
                disabled={!newStatName.trim()}
                onClick={handleAddStat}
                className="rounded-xl bg-pink-600 px-3 py-1 font-black text-white disabled:opacity-40"
              >
                + 添加
              </button>
            </div>
          )}

          {state.history.length > 0 && (
            <section className="space-y-1">
              <div className="text-[9.5px] font-black text-slate-500">近期数值变更日志（支持回滚）</div>
              <div className="max-h-32 space-y-1 overflow-y-auto">
                {state.history.slice(0, 10).map((log) => (
                  <div key={log.id} className="flex items-center justify-between gap-2 rounded-xl border border-slate-100 bg-slate-50 px-2.5 py-1 text-[9.5px]">
                    <span className="min-w-0 truncate text-slate-600">
                      <strong className="text-slate-800">{log.statName}</strong> {log.delta > 0 ? `+${log.delta}` : log.delta}（{log.previousValue}→{log.newValue}）
                      {log.reason ? ` · ${log.reason}` : ''}
                    </span>
                    <button
                      type="button"
                      onClick={() => onChange(rollbackCharacterStatLog(state, log.id))}
                      className="shrink-0 rounded bg-white px-1.5 py-0.5 text-[8.5px] font-bold text-indigo-600 border border-indigo-200 hover:bg-indigo-50"
                    >
                      ↩ 回滚
                    </button>
                  </div>
                ))}
              </div>
            </section>
          )}
        </div>
      </div>
    </div>
  );
  return typeof document !== 'undefined' ? createPortal(content, document.body) : content;
};

// ============================================================
// 30. ST 群聊/多角色人物关系网矩阵 (Group Cast Relationship Matrix)
// ============================================================

export interface TavernGroupRelationsModalProps {
  open: boolean;
  charName: string;
  suggestedNames: string[];
  state: TavernGroupRelationsState;
  onChange: (next: TavernGroupRelationsState) => void;
  onClose: () => void;
}

export const TavernGroupRelationsModal: React.FC<TavernGroupRelationsModalProps> = ({
  open,
  charName,
  suggestedNames,
  state,
  onChange,
  onClose,
}) => {
  const [fromName, setFromName] = useState(suggestedNames[0] || charName);
  const [toName, setToName] = useState(suggestedNames[1] || '玩家');
  const [attitude, setAttitude] = useState<TavernRelationAttitude>('ally');
  const [label, setLabel] = useState('');
  const [note, setNote] = useState('');

  if (!open) return null;

  const handleAdd = () => {
    const a = fromName.trim().slice(0, 32);
    const b = toName.trim().slice(0, 32);
    if (!a || !b || state.links.length >= MAX_RELATIONS_PER_SCENE) return;
    onChange({
      ...state,
      enabled: true,
      links: [
        ...state.links,
        {
          id: `rel_${Date.now().toString(36)}`,
          fromName: a,
          toName: b,
          attitude,
          label: label.trim().slice(0, 40) || TAVERN_RELATION_ATTITUDE_LABELS[attitude],
          ...(note.trim() ? { note: note.trim().slice(0, 160) } : {}),
        },
      ],
    });
    setLabel('');
    setNote('');
  };

  const content = (
    <div
      className="fixed inset-0 z-[96] flex items-center justify-center bg-black/55 p-3 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        className="flex max-h-[86vh] w-full max-w-lg flex-col overflow-hidden rounded-3xl border border-indigo-200 bg-white shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-indigo-100 bg-indigo-50/70 px-4 py-3">
          <div>
            <div className="text-xs font-black text-slate-800">🔗 人物关系网约束（Group Relations）· {charName}</div>
            <div className="text-[9.5px] text-slate-500">
              定义角色与玩家 / NPC / 群聊成员两两关系，自动注入 @D3 防止立场串台
            </div>
          </div>
          <button type="button" onClick={onClose} aria-label="关闭人物关系网" className="rounded-xl p-1.5 text-slate-400 hover:bg-white hover:text-slate-700">
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-4 space-y-3" data-allow-scroll="true">
          <label className="flex items-center justify-between rounded-2xl border border-indigo-200/80 bg-indigo-50/40 px-3 py-2 text-[10px] font-black text-indigo-900 cursor-pointer">
            <span>启用人物关系网 @D3 注入（共 {state.links.length}/{MAX_RELATIONS_PER_SCENE} 条）</span>
            <input
              type="checkbox"
              checked={state.enabled}
              onChange={(e) => onChange({ ...state, enabled: e.target.checked })}
              className="accent-indigo-600"
            />
          </label>

          <div className="space-y-2 rounded-2xl border border-indigo-100 bg-slate-50/70 p-3 text-[10px]">
            <div className="grid grid-cols-2 gap-2">
              <input
                type="text"
                value={fromName}
                onChange={(e) => setFromName(e.target.value)}
                placeholder="主体角色（如：莲）"
                className="rounded-xl border border-indigo-200 bg-white px-2.5 py-1.5 text-[11px] font-bold outline-none"
              />
              <input
                type="text"
                value={toName}
                onChange={(e) => setToName(e.target.value)}
                placeholder="对象角色（如：林克 / 旅人）"
                className="rounded-xl border border-indigo-200 bg-white px-2.5 py-1.5 text-[11px] font-bold outline-none"
              />
            </div>
            <div className="grid grid-cols-2 gap-2">
              <select
                value={attitude}
                onChange={(e) => setAttitude(e.target.value as TavernRelationAttitude)}
                className="rounded-xl border border-indigo-200 bg-white px-2 py-1.5 text-[10.5px] font-bold"
              >
                {Object.entries(TAVERN_RELATION_ATTITUDE_LABELS).map(([k, v]) => (
                  <option key={k} value={k}>{v}</option>
                ))}
              </select>
              <input
                type="text"
                value={label}
                maxLength={40}
                onChange={(e) => setLabel(e.target.value)}
                placeholder="关系标签（如：表面冷淡的秘密盟友）"
                className="rounded-xl border border-indigo-200 bg-white px-2.5 py-1.5 text-[11px] outline-none"
              />
            </div>
            <div className="flex gap-1.5">
              <input
                type="text"
                value={note}
                maxLength={160}
                onChange={(e) => setNote(e.target.value)}
                placeholder="补充隐情/称呼约定（选填）"
                className="min-w-0 flex-1 rounded-xl border border-indigo-200 bg-white px-2.5 py-1.5 text-[11px] outline-none"
              />
              <button
                type="button"
                disabled={!fromName.trim() || !toName.trim()}
                onClick={handleAdd}
                className="shrink-0 rounded-xl bg-indigo-600 px-3 py-1.5 text-[10.5px] font-black text-white disabled:opacity-40"
              >
                + 添加
              </button>
            </div>
          </div>

          {state.links.length === 0 ? (
            <p className="rounded-2xl border border-dashed border-slate-200 p-5 text-center text-[10px] text-slate-500">
              尚未添加人物关系。适合多角色群聊或复杂 NPC 关系网防串台。
            </p>
          ) : (
            <div className="space-y-1.5">
              {state.links.map((link) => (
                <div key={link.id} className="flex items-start justify-between gap-2 rounded-2xl border border-slate-200 bg-white p-2.5 text-[10px]">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="font-black text-slate-800">{link.fromName}</span>
                      <span className="text-indigo-500">→</span>
                      <span className="font-black text-indigo-700">{link.toName}</span>
                      <span className="rounded-full bg-indigo-50 px-2 py-0.5 text-[9px] font-bold text-indigo-700">{link.label}</span>
                    </div>
                    {link.note && <p className="mt-1 text-[9.5px] text-slate-500">{link.note}</p>}
                  </div>
                  <button
                    type="button"
                    aria-label="删除关系"
                    onClick={() => onChange({ ...state, links: state.links.filter((l) => l.id !== link.id) })}
                    className="rounded-lg p-1 text-slate-400 hover:bg-rose-50 hover:text-rose-500"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
  return typeof document !== 'undefined' ? createPortal(content, document.body) : content;
};

// ============================================================
// 31. 高频 RP 动作与导演短语收藏夹 (/snippet)
// ============================================================

export interface TavernPhraseSnippetsModalProps {
  open: boolean;
  onInsertSnippet: (text: string) => void;
  onClose: () => void;
}

export const TavernPhraseSnippetsModal: React.FC<TavernPhraseSnippetsModalProps> = ({
  open,
  onInsertSnippet,
  onClose,
}) => {
  const [version, setVersion] = useState(0);
  const [label, setLabel] = useState('');
  const [text, setText] = useState('');

  if (!open) return null;

  const allSnippets = listAllPhraseSnippets();

  const content = (
    <div
      className="fixed inset-0 z-[96] flex items-center justify-center bg-black/55 p-3 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        className="flex max-h-[85vh] supports-[height:100dvh]:max-h-[85dvh] w-full max-w-lg flex-col overflow-hidden rounded-3xl border border-amber-200 bg-white shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-amber-100 bg-amber-50/70 px-4 py-3">
          <div>
            <div className="text-xs font-black text-slate-800">✍️ 高频 RP 动作与短语收藏夹（Snippets）</div>
            <div className="text-[9.5px] text-slate-500">点击任意短语直接追加到聊天输入框，不覆盖现有草稿</div>
          </div>
          <button type="button" onClick={onClose} aria-label="关闭短语收藏夹" className="rounded-xl p-1.5 text-slate-400 hover:bg-white hover:text-slate-700">
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-4 pb-[max(1rem,env(safe-area-inset-bottom))] space-y-3" data-allow-scroll="true">
          <div className="space-y-1.5 rounded-2xl border border-amber-100 bg-amber-50/40 p-2.5 text-[10px]">
            <div className="flex flex-col gap-1.5 sm:flex-row">
              <input
                type="text"
                maxLength={28}
                value={label}
                onChange={(e) => setLabel(e.target.value)}
                placeholder="短语名称（如：冷笑反问）"
                className="w-full sm:w-36 rounded-xl border border-amber-200 bg-white px-2.5 py-1 text-[11px] font-bold outline-none"
              />
              <input
                type="text"
                maxLength={800}
                value={text}
                onChange={(e) => setText(e.target.value)}
                placeholder="要插入的动作描写或 OOC 短语…"
                className="min-w-0 flex-1 rounded-xl border border-amber-200 bg-white px-2.5 py-1 text-[11px] outline-none"
              />
              <button
                type="button"
                disabled={!label.trim() || !text.trim()}
                onClick={() => {
                  saveCustomPhraseSnippet(label, text);
                  setLabel('');
                  setText('');
                  setVersion((v) => v + 1);
                }}
                className="shrink-0 rounded-xl bg-amber-600 px-3 py-1 font-black text-white disabled:opacity-40"
              >
                收藏
              </button>
            </div>
          </div>

          <div key={version} className="space-y-1.5">
            {allSnippets.map((sn) => (
              <div key={sn.id} className="flex items-start justify-between gap-2 rounded-2xl border border-slate-200 bg-white p-2.5 hover:border-amber-300">
                <button
                  type="button"
                  onClick={() => {
                    onInsertSnippet(sn.text);
                    onClose();
                  }}
                  className="min-w-0 flex-1 text-left"
                >
                  <div className="flex items-center gap-1.5 text-[10.5px] font-black text-slate-800">
                    <span>{sn.label}</span>
                    {!sn.builtIn && <span className="rounded bg-amber-100 px-1 text-[8px] text-amber-800">自定义</span>}
                  </div>
                  <p className="mt-0.5 line-clamp-2 text-[9.5px] text-slate-500">{sn.text}</p>
                </button>
                {!sn.builtIn && (
                  <button
                    type="button"
                    aria-label={`删除短语 ${sn.label}`}
                    onClick={() => {
                      if (typeof window !== 'undefined' && typeof window.confirm === 'function' && !window.confirm(`确定删除自定义短语「${sn.label}」吗？`)) return;
                      deleteCustomPhraseSnippet(sn.id);
                      setVersion((v) => v + 1);
                    }}
                    className="rounded-lg p-1 text-slate-400 hover:bg-rose-50 hover:text-rose-500"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
  return typeof document !== 'undefined' ? createPortal(content, document.body) : content;
};

// ============================================================
// 32. ST `Command Palette` (Ctrl+K / ⌘+K 全局快捷工具与指令速搜面板)
// ============================================================

export interface TavernCommandPaletteAction {
  id: string;
  title: string;
  subtitle: string;
  keywords: string;
  badge?: string;
  run: () => void;
}

export interface TavernCommandPaletteModalProps {
  open: boolean;
  actions: TavernCommandPaletteAction[];
  onClose: () => void;
}

export const TavernCommandPaletteModal: React.FC<TavernCommandPaletteModalProps> = ({
  open,
  actions,
  onClose,
}) => {
  const [query, setQuery] = useState('');

  const [activeIndex, setActiveIndex] = useState(0);

  useEffect(() => {
    if (open) {
      setQuery('');
      setActiveIndex(0);
    }
  }, [open]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return actions;
    return actions.filter((a) => (
      a.title.toLowerCase().includes(q)
      || a.subtitle.toLowerCase().includes(q)
      || a.keywords.toLowerCase().includes(q)
    ));
  }, [actions, query]);

  useEffect(() => {
    setActiveIndex(0);
  }, [query]);

  const clampedActiveIndex = filtered.length > 0 ? Math.min(activeIndex, filtered.length - 1) : -1;

  if (!open) return null;

  const activeItemId = clampedActiveIndex >= 0 ? `tavern-cmd-opt-${filtered[clampedActiveIndex].id}` : undefined;

  const content = (
    <div
      className="fixed inset-0 z-[98] flex items-start justify-center bg-black/55 p-3 pt-[10vh] backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        className="flex max-h-[76vh] w-full max-w-lg flex-col overflow-hidden rounded-3xl border border-pink-200 bg-white shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center gap-2 border-b border-pink-100 bg-pink-50/60 px-4 py-3">
          <span className="rounded-lg bg-pink-500 px-1.5 py-0.5 font-mono text-[9.5px] font-black text-white">⌘K</span>
          <input
            autoFocus
            type="text"
            role="combobox"
            aria-expanded="true"
            aria-activedescendant={activeItemId}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.nativeEvent.isComposing || e.keyCode === 229) return;
              if (e.key === 'Escape') {
                e.preventDefault();
                onClose();
                return;
              }
              if (e.key === 'ArrowDown' && filtered.length > 0) {
                e.preventDefault();
                setActiveIndex((prev) => (prev + 1) % filtered.length);
                return;
              }
              if (e.key === 'ArrowUp' && filtered.length > 0) {
                e.preventDefault();
                setActiveIndex((prev) => (prev - 1 + filtered.length) % filtered.length);
                return;
              }
              if (isNonComposingEnter(e) && clampedActiveIndex >= 0 && filtered[clampedActiveIndex]) {
                e.preventDefault();
                const picked = filtered[clampedActiveIndex];
                onClose();
                picked.run();
              }
            }}
            placeholder="速搜任意酒馆工具（↑↓ 选择，回车执行）"
            className="min-w-0 flex-1 bg-transparent text-xs font-bold text-slate-800 outline-none placeholder:font-normal placeholder:text-slate-400"
          />
          <button type="button" onClick={onClose} aria-label="关闭命令面板" className="rounded-xl p-1 text-slate-400 hover:bg-white hover:text-slate-700">
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-2.5 pb-[max(0.75rem,env(safe-area-inset-bottom,0px))] space-y-1" role="listbox" data-allow-scroll="true">
          {filtered.length === 0 ? (
            <p className="py-8 text-center text-[11px] text-slate-400">未找到匹配「{query}」的酒馆工具</p>
          ) : (
            filtered.map((action, idx) => {
              const isActive = idx === clampedActiveIndex;
              return (
                <button
                  key={action.id}
                  id={`tavern-cmd-opt-${action.id}`}
                  role="option"
                  aria-selected={isActive}
                  type="button"
                  onMouseEnter={() => setActiveIndex(idx)}
                  onClick={() => {
                    onClose();
                    action.run();
                  }}
                  className={`flex w-full items-center justify-between gap-2 rounded-2xl border px-3 py-2 text-left transition ${
                    isActive
                      ? 'border-pink-300 bg-pink-50/90 shadow-xs'
                      : 'border-transparent hover:border-pink-200 hover:bg-pink-50/60'
                  }`}
                >
                  <div className="min-w-0 flex-1">
                    <div className="text-[11px] font-black text-slate-800">{action.title}</div>
                    <div className="truncate text-[9.5px] text-slate-500">{action.subtitle}</div>
                  </div>
                  {action.badge && (
                    <span className="shrink-0 rounded-lg bg-slate-100 px-1.5 py-0.5 font-mono text-[8.5px] font-bold text-slate-600">
                      {action.badge}
                    </span>
                  )}
                </button>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
  return typeof document !== 'undefined' ? createPortal(content, document.body) : content;
};

// ============================================================
// 33. ST `Interactive Story Choices` (CYOA 多分支剧情行动选项弹窗)
// ============================================================

export interface TavernStoryChoicesModalProps {
  open: boolean;
  charName: string;
  choices: TavernStoryChoice[];
  loading: boolean;
  onGenerate: () => void | Promise<void>;
  onPickChoice: (text: string, sendNow: boolean) => void;
  onClose: () => void;
}

export const TavernStoryChoicesModal: React.FC<TavernStoryChoicesModalProps> = ({
  open,
  charName,
  choices,
  loading,
  onGenerate,
  onPickChoice,
  onClose,
}) => {
  if (!open) return null;

  const content = (
    <div
      className="fixed inset-0 z-[96] flex items-center justify-center bg-black/55 p-3 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        className="flex max-h-[86vh] w-full max-w-lg flex-col overflow-hidden rounded-3xl border border-violet-200 bg-white shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-violet-100 bg-violet-50/70 px-4 py-3">
          <div>
            <div className="text-xs font-black text-slate-800">🧭 互动剧情分支选项（ST Story Choices）· {charName}</div>
            <div className="text-[9.5px] text-slate-500">AI 按 4 种截然不同的剧情路线构思下一步行动与后果预判</div>
          </div>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              disabled={loading}
              onClick={() => { void onGenerate(); }}
              className="inline-flex items-center gap-1 rounded-xl bg-violet-600 px-2.5 py-1 text-[10px] font-black text-white hover:bg-violet-700 disabled:opacity-50"
            >
              <Sparkles className={`h-3 w-3 ${loading ? 'animate-spin' : ''}`} />
              {loading ? '推演中…' : choices.length > 0 ? '换一批分支' : '生成 4 条分支'}
            </button>
            <button type="button" onClick={onClose} aria-label="关闭分支选项" className="rounded-xl p-1.5 text-slate-400 hover:bg-white hover:text-slate-700">
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto p-4 space-y-2.5" data-allow-scroll="true">
          {choices.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-violet-200 bg-violet-50/30 p-6 text-center text-[10.5px] text-slate-500">
              点击右上角「生成 4 条分支」，AI 将为你构思主动推进、深度试探、暗中观察与意外破局 4 条剧情线。
            </div>
          ) : (
            choices.map((ch) => (
              <div key={ch.id} className="rounded-2xl border border-violet-200/80 bg-white p-3 space-y-1.5 shadow-xs">
                <div className="flex flex-wrap items-center justify-between gap-1.5">
                  <span className="rounded-lg bg-violet-100 px-2 py-0.5 text-[9.5px] font-black text-violet-800">{ch.badge}</span>
                  <span className="text-[11px] font-black text-slate-800">{ch.title}</span>
                </div>
                <p className="text-[10.5px] leading-relaxed text-slate-700">{ch.text}</p>
                {ch.hint && (
                  <p className="text-[9px] font-bold text-slate-400">方向预判：{ch.hint}</p>
                )}
                <div className="flex justify-end gap-1.5 pt-1">
                  <button
                    type="button"
                    onClick={() => {
                      onPickChoice(ch.text, false);
                      onClose();
                    }}
                    className="rounded-xl border border-violet-200 bg-violet-50 px-2.5 py-1 text-[9.5px] font-bold text-violet-700 hover:bg-violet-100"
                  >
                    填入输入框微调
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      onPickChoice(ch.text, true);
                      onClose();
                    }}
                    className="rounded-xl bg-violet-600 px-3 py-1 text-[9.5px] font-black text-white hover:bg-violet-700"
                  >
                    直接走这条线
                  </button>
                </div>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
  return typeof document !== 'undefined' ? createPortal(content, document.body) : content;
};

