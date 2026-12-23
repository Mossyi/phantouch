import React, { useEffect, useRef, useState } from 'react';
import { Database, Download, FileUp, Globe, Plus, Search, Trash2, Upload } from 'lucide-react';
import type { TavernCharacterCard } from '../../core/tavern/tavernTypes';
import { TavernStore } from '../../core/tavern/tavernData';
import { exportTextFileWithResult } from '../../core/ui/exportFile';
import { fetchWebPageForDataBank } from '../../core/tavern/tavernWebScraper';
import { MAX_TAVERN_RICH_DOC_BYTES, TAVERN_ATTACHMENT_ACCEPT_ATTR } from '../../core/tavern/tavernTextAttachments';
import { readPersistedTavernActiveBranchId } from '../../core/tavern/tavernBranchMemory';
import {
  MAX_DATA_BANK_DOCS,
  type TavernDataBankDoc,
  type TavernDataBankScope,
  chunkDataBankText,
  createTavernDataBankDocChecked,
  exportTavernDataBankBackupJson,
  getDataBankDocFullText,
  loadTavernDataBankDocs,
  mergeTavernDataBankDocs,
  moveDataBankDocScope,
  parseTavernDataBankBackupJson,
  queryTavernDataBank,
  resolveDataBankDocScope,
} from '../../core/tavern/tavernDataBank';

export interface TavernDataBankPanelProps {
  dataBankDocs: TavernDataBankDoc[];
  availableCards: TavernCharacterCard[];
  notice: string;
  onNotify: (message: string) => void;
  commitDataBank: (update: (docs: TavernDataBankDoc[]) => TavernDataBankDoc[], msg?: string) => Promise<boolean>;
  addDataBankDoc: (doc: TavernDataBankDoc, msg: string) => Promise<boolean>;
}

/**
 * Wave 48 (7th Lazy-Split Slimming):
 * 从 TavernWorldbookManager 独立拆分的 Data Bank 知识库与网页抓取面板，仅在切换到「知识库 Data Bank」子标签时按需加载。
 */
export const TavernDataBankPanel: React.FC<TavernDataBankPanelProps> = ({
  dataBankDocs,
  availableCards,
  notice,
  onNotify,
  commitDataBank,
  addDataBankDoc,
}) => {
  const [dbTitle, setDbTitle] = useState('');
  const [dbContent, setDbContent] = useState('');
  const [dbDelimiter, setDbDelimiter] = useState('');
  const [dbChunkSize, setDbChunkSize] = useState(500);
  const [dbChunkOverlap, setDbChunkOverlap] = useState(80);
  const [dbBindCardId, setDbBindCardId] = useState('');
  const [dbScopeFilter, setDbScopeFilter] = useState<'all' | TavernDataBankScope>('all');
  const [dbQuery, setDbQuery] = useState('');
  const [activeSessionKey, setActiveSessionKey] = useState<string | undefined>(undefined);

  useEffect(() => {
    let cancelled = false;
    const activeCard = TavernStore.getInstance().getActiveCard();
    if (!activeCard?.id) {
      setActiveSessionKey(undefined);
      return;
    }
    void readPersistedTavernActiveBranchId(activeCard.id).then((branchId) => {
      if (!cancelled) {
        setActiveSessionKey(branchId ? `${activeCard.id}_${branchId}` : undefined);
      }
    }).catch(() => {
      if (!cancelled) setActiveSessionKey(undefined);
    });
    return () => { cancelled = true; };
  }, [availableCards.length]);

  const resolveCreationScopeOptions = async () => {
    const safeChunkSize = Math.min(2000, Math.max(150, Math.round(dbChunkSize || 500)));
    const safeOverlap = Math.min(Math.floor(safeChunkSize * 0.45), Math.max(0, Math.round(dbChunkOverlap || 0)));
    const baseOpts = {
      chunkSize: safeChunkSize,
      overlap: safeOverlap,
      ...(dbDelimiter ? { forceChunkDelimiter: dbDelimiter } : {}),
    };
    if (dbBindCardId === '__current_chat__') {
      const activeCard = TavernStore.getInstance().getActiveCard();
      if (!activeCard?.id) throw new Error('当前未选中角色，无法创建聊天级附件');
      const branch = await readPersistedTavernActiveBranchId(activeCard.id).catch(() => undefined);
      if (!branch) throw new Error('当前角色尚无已保存分支，请先发送或保存一条对话');
      return {
        ...baseOpts,
        scope: 'chat' as const,
        boundCardIds: [activeCard.id],
        boundSessionKey: `${activeCard.id}_${branch}`,
      };
    }
    return {
      ...baseOpts,
      scope: dbBindCardId ? ('character' as const) : ('global' as const),
      boundCardIds: dbBindCardId ? [dbBindCardId] : [],
    };
  };
  const moveDocToScope = async (doc: TavernDataBankDoc, targetScope: TavernDataBankScope) => {
    const store = TavernStore.getInstance();
    const effectiveBindCardId = dbBindCardId && dbBindCardId !== '__current_chat__' ? dbBindCardId : '';
    const targetCardId = effectiveBindCardId || doc.boundCardIds[0] || store.getActiveCard()?.id;
    let sessionKey: string | undefined;
    if (targetScope !== 'global' && !targetCardId) {
      onNotify('未找到目标角色，未迁移知识库文档');
      return;
    }
    if (targetScope === 'chat') {
      const branch = await readPersistedTavernActiveBranchId(targetCardId).catch(() => undefined);
      if (!branch) {
        onNotify('目标角色没有已保存的分支，请先打开并保存目标对话，再迁移文档');
        return;
      }
      sessionKey = targetCardId + '_' + branch;
    }
    await commitDataBank((docs) => {
      if (!docs.some((entry) => entry.id === doc.id)) throw new Error('该文档已不存在，未迁移');
      return moveDataBankDocScope(docs, doc.id, targetScope, { cardId: targetCardId, sessionKey });
    }, '已将「' + doc.title + '」迁移至' + (targetScope === 'global' ? '全局' : targetScope === 'chat' ? '目标分支' : '角色专属') + '作用域');
  };
  const [dbUrlInput, setDbUrlInput] = useState('');
  const [dbFetchingUrl, setDbFetchingUrl] = useState(false);
  const dbUrlControllerRef = useRef<AbortController | null>(null);
  const dbFileRef = useRef<HTMLInputElement>(null);
  const dbBackupFileRef = useRef<HTMLInputElement>(null);

  useEffect(() => () => {
    dbUrlControllerRef.current?.abort();
  }, []);

  const handleExportSingleDataBankDoc = async (doc: TavernDataBankDoc) => {
    const safeTitle = doc.title.replace(/[\\/:*?"<>|\s]+/g, '_').slice(0, 40) || 'databank-doc';
    const content = `# ${doc.title}\n\n${getDataBankDocFullText(doc)}\n`;
    const res = await exportTextFileWithResult(`${safeTitle}.md`, content, { dialogTitle: '导出知识库单篇文档' });
    if (res === 'cancelled') return;
    onNotify(`已导出「${safeTitle}.md」（${doc.chunks.length} 个片段）`);
  };

  const handleExportAllDataBankBackup = async () => {
    if (dataBankDocs.length === 0) return onNotify('当前知识库为空，无需导出');
    const json = exportTavernDataBankBackupJson(dataBankDocs);
    const stamp = new Date().toISOString().slice(0, 10);
    const res = await exportTextFileWithResult(`tavern-databank-backup-${stamp}.json`, json, { dialogTitle: '导出 Data Bank 整库备份' });
    if (res === 'cancelled') return;
    onNotify(`已导出整库备份（共 ${dataBankDocs.length} 份文档）`);
  };

  const handleImportDataBankBackup = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;
    try {
      if (file.size > MAX_TAVERN_RICH_DOC_BYTES) throw new Error('备份文件不能超过 12 MB');
      const raw = await file.text();
      const { docs: parsedDocs, error } = parseTavernDataBankBackupJson(raw);
      if (error || parsedDocs.length === 0) throw new Error(error || '备份文件无有效文档');
      let summary = { added: 0, skipped: 0 };
      const ok = await commitDataBank((current) => {
        const merged = mergeTavernDataBankDocs(current, parsedDocs);
        summary = { added: merged.added, skipped: merged.skipped };
        return merged.docs;
      });
      if (ok) {
        onNotify(`已恢复知识库备份：新增 ${summary.added} 份${summary.skipped > 0 ? `，跳过重复/超限 ${summary.skipped} 份` : ''}`);
      }
    } catch (error) {
      onNotify(error instanceof Error ? error.message : '恢复知识库备份失败');
    } finally {
      event.target.value = '';
    }
  };

  const searchCardId = dbBindCardId === '__current_chat__'
    ? TavernStore.getInstance().getActiveCard()?.id
    : (dbBindCardId || undefined);
  const dbHits = dbQuery.trim()
    ? queryTavernDataBank(dbQuery, searchCardId, { topK: 4, sessionKey: activeSessionKey })
    : [];

  const handleImportDataBankFile = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;
    try {
      if (file.size > MAX_TAVERN_RICH_DOC_BYTES) throw new Error('知识库文档不能超过 12 MB');
      const { extractRichDocumentText } = await import('../../core/tavern/tavernRichDocParser');
      const extracted = await extractRichDocumentText(file);
      const createOpts = await resolveCreationScopeOptions();
      const { doc, error } = createTavernDataBankDocChecked(file.name.replace(/\.[a-z0-9]+$/i, ''), extracted.text, createOpts);
      if (!doc) throw new Error(error);
      await addDataBankDoc(
        doc,
        `已分块导入「${doc.title}」${extracted.meta ? `（${extracted.meta} · ${doc.chunks.length} 段）` : `（${doc.chunks.length} 个片段）`}`,
      );
    } catch (error) {
      onNotify(error instanceof Error ? error.message : '知识库导入失败');
    } finally {
      event.target.value = '';
    }
  };

  const handleAddDataBankPaste = async () => {
    if (!dbContent.trim()) return onNotify('请先粘贴设定集或小说正文');
    if (dataBankDocs.length >= MAX_DATA_BANK_DOCS) return onNotify(`最多保存 ${MAX_DATA_BANK_DOCS} 份知识库文档`);
    let createOpts;
    try {
      createOpts = await resolveCreationScopeOptions();
    } catch (err) {
      return onNotify(err instanceof Error ? err.message : '作用域配置无效');
    }
    const { doc, error } = createTavernDataBankDocChecked(dbTitle.trim() || `设定文档 ${dataBankDocs.length + 1}`, dbContent, createOpts);
    if (!doc) return onNotify(error);
    if (!await addDataBankDoc(doc, `已切片存入「${doc.title}」（${doc.chunks.length} 段）`)) return;
    setDbTitle('');
    setDbContent('');
  };

  const handleFetchDataBankUrl = async () => {
    const rawUrl = dbUrlInput.trim();
    if (!rawUrl) return onNotify('请先填写以 https:// 开头的网页链接');
    if (dataBankDocs.length >= MAX_DATA_BANK_DOCS) return onNotify(`最多保存 ${MAX_DATA_BANK_DOCS} 份知识库文档`);
    dbUrlControllerRef.current?.abort();
    const controller = new AbortController();
    dbUrlControllerRef.current = controller;
    setDbFetchingUrl(true);
    try {
      const scraped = await fetchWebPageForDataBank(rawUrl, controller.signal);
      if (controller.signal.aborted) return;
      const latestDocs = loadTavernDataBankDocs();
      if (latestDocs.length >= MAX_DATA_BANK_DOCS) throw new Error(`最多保存 ${MAX_DATA_BANK_DOCS} 份知识库文档`);
      const docTitle = dbTitle.trim() || scraped.title || `网页资料 ${dataBankDocs.length + 1}`;
      const createOpts = await resolveCreationScopeOptions();
      const { doc, error } = createTavernDataBankDocChecked(docTitle, scraped.text, createOpts);
      if (!doc) throw new Error(error);
      if (!await addDataBankDoc(doc, `🌐 已抓取「${doc.title}」（${scraped.charCount.toLocaleString()} 字 · ${doc.chunks.length} 段）`)) return;
      setDbUrlInput('');
      setDbTitle('');
    } catch (error) {
      if (error instanceof DOMException && error.name === 'AbortError') return;
      onNotify(error instanceof Error ? error.message : '抓取网页正文失败');
    } finally {
      if (dbUrlControllerRef.current === controller) dbUrlControllerRef.current = null;
      setDbFetchingUrl(false);
    }
  };

  return (
    <div className="space-y-3">
      <input ref={dbFileRef} type="file" accept={TAVERN_ATTACHMENT_ACCEPT_ATTR} onChange={handleImportDataBankFile} className="hidden" />
      <input ref={dbBackupFileRef} type="file" accept=".json,application/json" onChange={handleImportDataBankBackup} className="hidden" />
      <section className="rounded-[24px] border border-violet-100 bg-white/95 p-4 space-y-3 shadow-sm">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div className="min-w-0 flex-1">
            <h3 className="flex items-center gap-1.5 text-sm font-black text-slate-800">
              <Database className="h-4 w-4 text-violet-500" />
              长篇知识库附件 RAG（Data Bank）
            </h3>
            <p className="mt-1 text-[10px] leading-relaxed text-slate-500">
              直接上传 .txt / .md / .json 万字设定集或小说章节，自动智能分块并随对话按需召回 Top-3 相关片段，无需手动拆分世界书。
            </p>
          </div>
          <div className="flex shrink-0 flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => dbFileRef.current?.click()}
              className="flex shrink-0 items-center gap-1 rounded-xl border border-violet-200 bg-violet-50 px-2.5 py-1.5 text-[10px] font-bold text-violet-700 hover:bg-violet-100"
            >
              <FileUp className="h-3.5 w-3.5" />上传文件
            </button>
            <button
              type="button"
              data-databank-export-all
              disabled={dataBankDocs.length === 0}
              onClick={() => void handleExportAllDataBankBackup()}
              title="将全部知识库文档打包导出为 JSON 备份"
              className="flex shrink-0 items-center gap-1 rounded-xl border border-emerald-200 bg-emerald-50 px-2.5 py-1.5 text-[10px] font-bold text-emerald-700 hover:bg-emerald-100 disabled:opacity-40"
            >
              <Download className="h-3.5 w-3.5" />导出整库
            </button>
            <button
              type="button"
              data-databank-import-backup
              onClick={() => dbBackupFileRef.current?.click()}
              title="从 Data Bank JSON 备份文件恢复合并知识库"
              className="flex shrink-0 items-center gap-1 rounded-xl border border-sky-200 bg-sky-50 px-2.5 py-1.5 text-[10px] font-bold text-sky-700 hover:bg-sky-100"
            >
              <Upload className="h-3.5 w-3.5" />恢复备份
            </button>
          </div>
        </div>
        {notice && <p className="rounded-xl bg-violet-50 px-3 py-1.5 text-[10.5px] font-bold text-violet-700">{notice}</p>}
        <div className="rounded-2xl border border-sky-100 bg-sky-50/55 p-2.5 space-y-1.5">
          <div className="flex items-center justify-between text-[10px] font-black text-sky-800">
            <span className="flex items-center gap-1"><Globe className="h-3.5 w-3.5 text-sky-600" />网页链接一键抓正文入库（HTTPS · 安卓原生免跨域）</span>
          </div>
          <div className="flex items-center gap-1.5">
            <input
              type="url"
              value={dbUrlInput}
              onChange={(e) => setDbUrlInput(e.target.value)}
              onKeyDown={(e) => { if (!e.nativeEvent.isComposing && e.keyCode !== 229 && e.key === 'Enter' && !dbFetchingUrl) { e.preventDefault(); void handleFetchDataBankUrl(); } }}
              placeholder="https://example.com/wiki/setting （自动提取正文并切片）"
              className="min-w-0 flex-1 rounded-xl border border-sky-200 bg-white px-2.5 py-1.5 text-[11px] text-slate-800 outline-none focus:border-sky-400"
            />
            <button
              type="button"
              disabled={dbFetchingUrl || !dbUrlInput.trim()}
              onClick={() => void handleFetchDataBankUrl()}
              className="shrink-0 rounded-xl bg-sky-600 px-3 py-1.5 text-[10.5px] font-black text-white shadow-xs hover:bg-sky-700 disabled:opacity-40 active:scale-95"
            >
              {dbFetchingUrl ? '抓取中…' : '抓取入库'}
            </button>
          </div>
        </div>
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
          <input
            type="text"
            value={dbTitle}
            onChange={(e) => setDbTitle(e.target.value)}
            placeholder="文档标题（例如：世界观大纲 / 第1-5章）"
            className="rounded-xl border border-pink-100 bg-slate-50/70 px-3 py-1.5 text-[11px] outline-none focus:border-violet-400 focus:bg-white"
          />
          <select
            value={dbBindCardId}
            onChange={(e) => setDbBindCardId(e.target.value)}
            className="rounded-xl border border-pink-100 bg-slate-50/70 px-3 py-1.5 text-[11px] outline-none focus:border-violet-400 focus:bg-white"
          >
            <option value="">作用域：全局生效（所有角色）</option>
            <option value="__current_chat__">作用域：仅当前聊天分支 (Chat)</option>
            {availableCards.map((c) => (
              <option key={c.id} value={c.id}>作用域：仅绑定角色 · {c.name}</option>
            ))}
          </select>
        </div>
        <div className="grid grid-cols-2 gap-2 text-[9.5px]">
          <label className="flex items-center justify-between gap-2 rounded-xl border border-pink-100 bg-slate-50/70 px-2.5 py-1 font-bold text-slate-600">
            <span>分块字数 (150–2000)</span>
            <input
              type="number"
              min={150}
              max={2000}
              step={50}
              value={dbChunkSize}
              onChange={(e) => setDbChunkSize(Math.min(2000, Math.max(150, Math.round(Number(e.target.value) || 500))))}
              className="w-16 rounded-md border border-pink-200 bg-white px-1.5 py-0.5 text-right font-mono text-[10px]"
            />
          </label>
          <label className="flex items-center justify-between gap-2 rounded-xl border border-pink-100 bg-slate-50/70 px-2.5 py-1 font-bold text-slate-600">
            <span>重叠字数 (0–400)</span>
            <input
              type="number"
              min={0}
              max={400}
              step={10}
              value={dbChunkOverlap}
              onChange={(e) => setDbChunkOverlap(Math.min(400, Math.max(0, Math.round(Number(e.target.value) || 0))))}
              className="w-16 rounded-md border border-pink-200 bg-white px-1.5 py-0.5 text-right font-mono text-[10px]"
            />
          </label>
        </div>
        <textarea
          rows={4}
          value={dbContent}
          onChange={(e) => setDbContent(e.target.value)}
          placeholder="也可以直接在这里粘贴大段设定文本、人物履历或小说正文，自动按段落边界切分…"
          className="w-full rounded-xl border border-pink-100 bg-slate-50/70 p-2.5 text-[11px] leading-relaxed outline-none focus:border-violet-400 focus:bg-white"
        />
        <div className="flex flex-wrap items-center gap-1.5 text-[9.5px]">
          <span className="font-bold text-slate-600">✂️ 强制分块分隔符 (ST force_chunk_delimiter)：</span>
          <input
            type="text"
            maxLength={40}
            value={dbDelimiter}
            onChange={(e) => setDbDelimiter(e.target.value)}
            placeholder="留空自动分段；如 --- 或 ### 或 \n\n"
            className="min-w-[8rem] flex-1 rounded-lg border border-pink-100 bg-slate-50/70 px-2 py-1 font-mono text-[9.5px] outline-none focus:border-violet-400 focus:bg-white"
          />
          {(['---', '###', '\\n\\n', ''] as const).map((preset) => (
            <button
              key={preset || 'auto'}
              type="button"
              onClick={() => setDbDelimiter(preset)}
              className={`rounded-md border px-1.5 py-0.5 font-mono text-[8.5px] font-bold ${
                dbDelimiter === preset
                  ? 'border-violet-400 bg-violet-500 text-white'
                  : 'border-pink-100 bg-white text-slate-600 hover:bg-violet-50'
              }`}
            >
              {preset || '自动'}
            </button>
          ))}
        </div>
        {dbContent.trim().length > 0 && (() => {
          const previewChunks = chunkDataBankText(dbContent, dbChunkSize, dbChunkOverlap, dbDelimiter || undefined);
          return (
            <div className="rounded-xl border border-violet-100 bg-violet-50/40 p-2 space-y-1 text-[9px] text-slate-600">
              <div className="font-bold text-violet-800">
                实时切片预览：预计切分为 <span className="font-mono">{previewChunks.length}</span> 块{dbDelimiter ? `（按「${dbDelimiter}」边界切分）` : ''}
              </div>
              {previewChunks.slice(0, 3).map((ch) => (
                <div key={ch.id} className="truncate rounded-md bg-white/90 px-2 py-1 font-mono text-[8.5px] text-slate-600">
                  #{ch.index + 1} ({ch.text.length}字): {ch.text.slice(0, 80)}
                </div>
              ))}
            </div>
          );
        })()}
        <div className="flex justify-end">
          <button
            type="button"
            onClick={handleAddDataBankPaste}
            className="flex items-center gap-1 rounded-xl bg-gradient-to-r from-violet-500 to-pink-500 px-3.5 py-1.5 text-[11px] font-bold text-white shadow-sm"
          >
            <Plus className="h-3.5 w-3.5" />切片存入知识库
          </button>
        </div>
      </section>

      <section className="rounded-[22px] border border-pink-100 bg-white/95 p-3.5 space-y-2.5">
        <div className="flex items-center gap-2">
          <Search className="h-3.5 w-3.5 text-violet-500" />
          <input
            type="text"
            value={dbQuery}
            onChange={(e) => setDbQuery(e.target.value)}
            placeholder="输入台词或关键词，即时测试知识库片段命中效果…"
            className="flex-1 rounded-xl border border-pink-100 bg-slate-50 px-3 py-1.5 text-[11px] outline-none focus:border-violet-400 focus:bg-white"
          />
        </div>
        {dbHits.length > 0 && (
          <div className="space-y-1.5">
            {dbHits.map((hit) => (
              <div key={`${hit.docId}_${hit.chunkId}`} className="rounded-xl border border-violet-100 bg-violet-50/50 p-2 text-[10.5px]">
                <div className="flex items-center justify-between font-bold text-violet-700">
                  <span>{hit.docTitle}</span>
                  <span>匹配度 {hit.score}</span>
                </div>
                <p className="mt-1 text-slate-600 line-clamp-3">{hit.text}</p>
              </div>
            ))}
          </div>
        )}
      </section>

      <section className="space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2 px-1">
          <div className="flex flex-wrap items-center gap-1">
            {([
              ['all', `全部 (${dataBankDocs.length})`],
              ['global', `🌐 全局 (${dataBankDocs.filter((d) => resolveDataBankDocScope(d) === 'global').length})`],
              ['character', `🎭 角色 (${dataBankDocs.filter((d) => resolveDataBankDocScope(d) === 'character').length})`],
              ['chat', `🌿 分支 (${dataBankDocs.filter((d) => resolveDataBankDocScope(d) === 'chat').length})`],
            ] as const).map(([sc, lbl]) => (
              <button
                key={sc}
                type="button"
                onClick={() => setDbScopeFilter(sc)}
                className={`rounded-full px-2.5 py-0.5 text-[9.5px] font-bold transition ${
                  dbScopeFilter === sc
                    ? 'bg-violet-600 text-white shadow-xs'
                    : 'border border-violet-200/80 bg-white text-slate-600 hover:bg-violet-50'
                }`}
              >
                {lbl}
              </button>
            ))}
          </div>
          <span className="text-[9px] text-slate-400">支持斜杠命令 /db-list /db-get /db-add /db-del</span>
        </div>
        {dataBankDocs
          .filter((doc) => dbScopeFilter === 'all' || resolveDataBankDocScope(doc) === dbScopeFilter)
          .map((doc) => {
            const scope = resolveDataBankDocScope(doc);
            const boundName = scope === 'global'
              ? '🌐 全局生效'
              : scope === 'chat'
                ? `🌿 分支: ${doc.boundSessionKey || '未绑定，不参与检索'}`
                : `🎭 ${doc.boundCardIds.map((id) => availableCards.find((c) => c.id === id)?.name || '已删角色').join('、')}`;
            return (
              <article key={doc.id} className="flex flex-col gap-2 rounded-2xl border border-pink-100 bg-white/95 px-3.5 py-2.5 shadow-sm sm:flex-row sm:items-center sm:justify-between">
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="truncate text-xs font-bold text-slate-800">{doc.title}</span>
                    <span className="rounded-full bg-violet-50 px-2 py-0.5 text-[9.5px] font-bold text-violet-600">
                      {doc.chunks.length} 片段
                    </span>
                    <span className={`rounded-full px-2 py-0.5 text-[9.5px] font-bold ${
                      scope === 'chat'
                        ? 'bg-emerald-50 text-emerald-700'
                        : scope === 'character'
                          ? 'bg-pink-50 text-pink-700'
                          : 'bg-slate-100 text-slate-500'
                    }`}>
                      {boundName}
                    </span>
                  </div>
                  <p className="mt-0.5 truncate text-[10px] text-slate-400">{doc.chunks[0]?.text}</p>
                </div>
                <div className="flex shrink-0 flex-wrap items-center gap-1.5">
                  <select
                    aria-label={`迁移 ${doc.title} 作用域`}
                    value={scope}
                    onChange={(e) => moveDocToScope(doc, e.target.value as TavernDataBankScope)}
                    className="rounded-lg border border-violet-200 bg-violet-50/50 px-1.5 py-1 text-[9.5px] font-bold text-violet-700 outline-none"
                    title="一键在全局 / 角色 / 当前分支三层作用域之间迁移"
                  >
                    <option value="global">迁移→全局</option>
                    <option value="character">迁移→角色</option>
                    <option value="chat">迁移→分支</option>
                  </select>
                  <button
                    type="button"
                    onClick={() => void commitDataBank((docs) => docs.map((d) => (d.id === doc.id ? { ...d, enabled: !d.enabled } : d)))}
                    className={`rounded-lg px-2 py-1 text-[10px] font-bold ${
                      doc.enabled ? 'bg-emerald-50 text-emerald-700' : 'bg-slate-100 text-slate-400'
                    }`}
                  >
                    {doc.enabled ? '启用中' : '已禁用'}
                  </button>
                  <button
                    type="button"
                    data-databank-export-doc
                    onClick={() => void handleExportSingleDataBankDoc(doc)}
                    title={`导出「${doc.title}」为 Markdown 文档`}
                    aria-label={`导出知识库文档 ${doc.title}`}
                    className="rounded-lg border border-emerald-200 bg-emerald-50/60 p-1 text-emerald-700 hover:bg-emerald-100"
                  >
                    <Download className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    aria-label={`删除知识库文档 ${doc.title}`}
                    title={`删除知识库文档「${doc.title}」`}
                    onClick={() => {
                      if (typeof window !== 'undefined' && !window.confirm(`确定删除知识库文档「${doc.title}」吗？相关切片将一并移除。`)) {
                        return;
                      }
                      void commitDataBank((docs) => docs.filter((d) => d.id !== doc.id), '已删除知识库文档');
                    }}
                    className="rounded-lg border border-pink-100 p-1 text-rose-500 hover:bg-rose-50"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              </article>
            );
          })}
      </section>
    </div>
  );
};
