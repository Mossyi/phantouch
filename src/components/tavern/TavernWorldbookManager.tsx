import React, { useEffect, useRef, useState } from 'react';
import { useScrollIntoView } from './useScrollIntoView';
import { useOverlayBack } from './useOverlayBack';
import { Capacitor } from '@capacitor/core';
import { Directory, Encoding, Filesystem } from '@capacitor/filesystem';
import { Share } from '@capacitor/share';
import { BookOpen, Check, Copy, Database, Download, FileUp, FlaskConical, Globe, Pencil, Plus, RefreshCw, Save, Search, Trash2, X } from 'lucide-react';
import { fetchWebPageForDataBank } from '../../core/tavern/tavernWebScraper';
import { MAX_TAVERN_RICH_DOC_BYTES, TAVERN_ATTACHMENT_ACCEPT_ATTR } from '../../core/tavern/tavernTextAttachments';
import {
  fetchMediaWikiArticlesBatch,
  TAVERN_WIKI_SITE_PRESETS,
  type TavernWikiSitePresetId,
} from '../../core/tavern/tavernWikiScraper';
import {
  MAX_DATA_BANK_DOCS,
  TavernDataBankDoc,
  TavernDataBankScope,
  chunkDataBankText,
  createTavernDataBankDocChecked,
  loadTavernDataBankDocs,
  moveDataBankDocScope,
  queryTavernDataBank,
  resolveDataBankDocScope,
  runTavernDataBankTransaction,
  saveTavernDataBankDocsAsync,
} from '../../core/tavern/tavernDataBank';
import { loadBranchLibrary } from '../../core/tavern/tavernBranchMemory';
import { loadTavernVectorConfig, saveTavernVectorConfig } from '../../core/tavern/tavernVectorMemory';
import {
  MAX_TAVERN_WORLDBOOKS,
  TAVERN_WORLDBOOKS_CHANGED_EVENT,
  TavernWorldbook,
  TavernWorldbookEntry,
  TavernWorldbookInsertionStrategy,
  TavernWorldbookPosition,
  TavernWorldbookRole,
  TavernWorldbookSelectiveLogic,
  WorldbookImportConflictItem,
  WorldbookImportConflictStrategy,
  analyzeWorldbookImportConflicts,
  analyzeWorldbookRelationGraph,
  applyWorldbookBatchPropertyPatch,
  applyWorldbookEntryOrderReindex,
  applyWorldbookDisplayOrderToEntries,
  applyWorldbookImportWithStrategy,
  auditWorldbookHealth,
  batchReplaceWorldbookEntries,
  batchTransferWorldbookEntriesAcrossBooks,
  buildTavernWorldbookContext,
  buildTavernWorldbookInjection,
  collectWorldbookRenameImpact,
  createTavernWorldbook,
  createTavernWorldbookEntry,
  detectWorldbookConflicts,
  exportAllTavernWorldbooksBundle,
  exportFilteredWorldbookSubset,
  exportTavernWorldbook,
  exportWorldbookAsCsv,
  exportWorldbookAsMarkdown,
  extractWorldbookEntryFolders,
  getWorldbookEntryFolderName,
  importTavernWorldbooks,
  loadTavernWorldbooks,
  matchTavernWorldbooks,
  normalizeTavernWorldbooks,
  parseMarkdownOrCsvToWorldbook,
  saveTavernWorldbooks,
  searchAcrossAllWorldbooks,
  simulateTavernWorldbooks,
  syncCardEmbeddedWorldbook,
  transferWorldbookEntryAcrossBooks,
} from '../../core/tavern/tavernWorldbooks';
import { TAVERN_CARDS_CHANGED_EVENT, TavernStore } from '../../core/tavern/tavernData';
import { TAVERN_LARGE_STORAGE_HYDRATED_EVENT } from '../../core/tavern/tavernLargeStorage';
import {
  applyWorldbookBulkReplace,
  previewWorldbookBulkReplace,
} from '../../core/tavern/tavernWorldbookBulkReplace';
import {
  findWorldbookDuplicatePairs,
  mergeWorldbookDuplicatePairs,
  type WorldbookDuplicatePair,
} from '../../core/tavern/tavernWorldbookDedupe';
import { TavernMacroAutocompletePopover } from './TavernMacroAutocomplete';

interface EntryDraft extends TavernWorldbookEntry {
  keywordText: string;
  secondaryText: string;
}

const splitKeywords = (value: string): string[] => [...new Set(value.split(/[,，\n]+/).map((item) => item.trim()).filter(Boolean))].slice(0, 30);

export const TavernWorldbookManager: React.FC = () => {
  const [subTab, setSubTab] = useState<'worldbook' | 'databank'>('worldbook');
  const [availableCards, setAvailableCards] = useState(() => TavernStore.getInstance().getCards());
  const [books, setBooks] = useState<TavernWorldbook[]>(() => loadTavernWorldbooks());
  const booksRef = useRef(books);
  booksRef.current = books;
  const [selectedId, setSelectedId] = useState<string>(() => loadTavernWorldbooks()[0]?.id || '');
  const [dataBankDocs, setDataBankDocs] = useState<TavernDataBankDoc[]>(() => loadTavernDataBankDocs());
  const [dbTitle, setDbTitle] = useState('');
  const [dbContent, setDbContent] = useState('');
  const [dbDelimiter, setDbDelimiter] = useState('');
  const [dbBindCardId, setDbBindCardId] = useState('');
  const [dbScopeFilter, setDbScopeFilter] = useState<'all' | TavernDataBankScope>('all');
  const [dbQuery, setDbQuery] = useState('');
  const [dbUrlInput, setDbUrlInput] = useState('');
  const [dbFetchingUrl, setDbFetchingUrl] = useState(false);
  const dbUrlControllerRef = useRef<AbortController | null>(null);
  const [showWikiScraper, setShowWikiScraper] = useState(false);
  const [wikiPresetId, setWikiPresetId] = useState<TavernWikiSitePresetId>('zh_wiki');
  const [wikiCustomEndpoint, setWikiCustomEndpoint] = useState('');
  const [wikiTitlesInput, setWikiTitlesInput] = useState('');
  const [wikiFetching, setWikiFetching] = useState(false);
  const wikiControllerRef = useRef<AbortController | null>(null);
  const [entryQuery, setEntryQuery] = useState('');
  const [wiVectorEnabled, setWiVectorEnabled] = useState<boolean>(() => loadTavernVectorConfig().worldInfoEnabled === true);
  const [wiVectorForAll, setWiVectorForAll] = useState<boolean>(() => loadTavernVectorConfig().worldInfoForAll === true);
  const [entryFilter, setEntryFilter] = useState<'all' | 'enabled' | 'disabled' | 'constant' | 'keyword'>('all');
  const [entrySort, setEntrySort] = useState<'order' | 'priority' | 'priority_asc' | 'name' | 'tokens_desc' | 'trigger'>('order');
  const [pendingImport, setPendingImport] = useState<{
    incoming: TavernWorldbook[];
    conflicts: WorldbookImportConflictItem[];
  } | null>(null);
  const [showBatchReplace, setShowBatchReplace] = useState(false);
  const [showSimulator, setShowSimulator] = useState(false);
  const [showOrderReindex, setShowOrderReindex] = useState(false);
  const [showRelationGraph, setShowRelationGraph] = useState(false);
  const [showHealthAudit, setShowHealthAudit] = useState(false);
  const [showDedupePanel, setShowDedupePanel] = useState(false);
  const [dedupeUndoBook, setDedupeUndoBook] = useState<TavernWorldbook | null>(null);
  const entryContentRef = useRef<HTMLTextAreaElement>(null);
  const [entryMacroCursor, setEntryMacroCursor] = useState(0);
  const [entryMacroForceOpen, setEntryMacroForceOpen] = useState(false);
  const [selectedFolder, setSelectedFolder] = useState<string>('');
  const mdCsvFileRef = useRef<HTMLInputElement>(null);
  const [reindexStart, setReindexStart] = useState(100);
  const [reindexStep, setReindexStep] = useState(10);
  const [reindexDirection, setReindexDirection] = useState<'asc' | 'desc'>('asc');
  const [reindexSortBy, setReindexSortBy] = useState<'current' | 'view' | 'name' | 'priority' | 'order'>('view');
  const [simSampleText, setSimSampleText] = useState('');
  const [batchFindText, setBatchFindText] = useState('');
  const [batchReplaceText, setBatchReplaceText] = useState('');
  const [batchReplaceScope, setBatchReplaceScope] = useState<'all' | 'content' | 'keywords' | 'name'>('all');
  const [batchReplaceBookScope, setBatchReplaceBookScope] = useState<'current' | 'enabled' | 'all_books'>('current');
  const [batchReplaceRegex, setBatchReplaceRegex] = useState(false);
  const [batchReplaceCase, setBatchReplaceCase] = useState(false);
  const [batchReplaceUndoBooks, setBatchReplaceUndoBooks] = useState<TavernWorldbook[] | null>(null);
  const dbFileRef = useRef<HTMLInputElement>(null);
  useEffect(() => {
    const syncBooksFromStorage = () => {
      const latest = loadTavernWorldbooks();
      booksRef.current = latest;
      setBooks(latest);
      setSelectedId((prev) => (prev && latest.some((book) => book.id === prev) ? prev : latest[0]?.id || ''));
    };
    const onHydrated = () => {
      syncBooksFromStorage();
      setDataBankDocs(loadTavernDataBankDocs());
    };
    const onCardsChanged = () => setAvailableCards(TavernStore.getInstance().getCards());
    window.addEventListener(TAVERN_LARGE_STORAGE_HYDRATED_EVENT, onHydrated);
    window.addEventListener(TAVERN_WORLDBOOKS_CHANGED_EVENT, syncBooksFromStorage);
    window.addEventListener(TAVERN_CARDS_CHANGED_EVENT, onCardsChanged);
    return () => {
      window.removeEventListener(TAVERN_LARGE_STORAGE_HYDRATED_EVENT, onHydrated);
      window.removeEventListener(TAVERN_WORLDBOOKS_CHANGED_EVENT, syncBooksFromStorage);
      window.removeEventListener(TAVERN_CARDS_CHANGED_EVENT, onCardsChanged);
    };
  }, []);
  const [entryDraft, setEntryDraft] = useState<EntryDraft | null>(null);
  const [previewText, setPreviewText] = useState('');
  const [previewScope, setPreviewScope] = useState<'current' | 'all'>('current');
  const [notice, setNotice] = useState('');
  const fileRef = useRef<HTMLInputElement>(null);
  const entryEditorRef = useScrollIntoView<HTMLDivElement>(entryDraft?.id ?? null);
  useOverlayBack(() => setEntryDraft(null), Boolean(entryDraft));
  // 提示条自动消失的定时器：卸载时清理，并在新提示到来时重置，避免上一条的定时器提前清掉新提示。
  const noticeTimerRef = useRef<number | null>(null);
  useEffect(() => () => {
    if (noticeTimerRef.current !== null) window.clearTimeout(noticeTimerRef.current);
    dbUrlControllerRef.current?.abort();
    wikiControllerRef.current?.abort();
  }, []);
  const selected = books.find((book) => book.id === selectedId) || books[0] || null;
  const [showBatchProps, setShowBatchProps] = useState(false);
  const [selectedEntryIds, setSelectedEntryIds] = useState<Set<string>>(new Set());
  const [batchPropPosition, setBatchPropPosition] = useState<'' | TavernWorldbookPosition>('');
  const [batchPropDepth, setBatchPropDepth] = useState('');
  const [batchPropProb, setBatchPropProb] = useState('');
  const [batchPropSticky, setBatchPropSticky] = useState('');
  const [batchPropCooldown, setBatchPropCooldown] = useState('');
  const [batchPropDelay, setBatchPropDelay] = useState('');
  useEffect(() => {
    setSelectedFolder('');
    setSelectedEntryIds(new Set());
  }, [selected?.id]);
  const [bookMetaDraft, setBookMetaDraft] = useState<{
    id: string;
    name: string;
    description: string;
    scanDepth: string;
    tokenBudget: string;
  } | null>(null);
  const bookMetaDraftRef = useRef(bookMetaDraft);
  bookMetaDraftRef.current = bookMetaDraft;

  useEffect(() => {
    if (!selected) {
      setBookMetaDraft(null);
      return;
    }
    setBookMetaDraft((prev) => {
      if (prev && prev.id === selected.id) return prev;
      return {
        id: selected.id,
        name: selected.name,
        description: selected.description,
        scanDepth: String(selected.scanDepth),
        tokenBudget: String(selected.tokenBudget),
      };
    });
  }, [selected?.id]);

  const flushBookMetaDraft = (draftOverride?: typeof bookMetaDraft) => {
    const draft = draftOverride ?? bookMetaDraftRef.current;
    if (!selected || !draft || draft.id !== selected.id) return;
    const latestBooks = booksRef.current;
    const currentSelected = latestBooks.find((book) => book.id === selected.id) || selected;
    const parsedScan = Number(draft.scanDepth);
    const parsedBudget = Number(draft.tokenBudget);
    const nextScan = Number.isFinite(parsedScan) && draft.scanDepth.trim() !== '' ? parsedScan : currentSelected.scanDepth;
    const nextBudget = Number.isFinite(parsedBudget) && draft.tokenBudget.trim() !== '' ? parsedBudget : currentSelected.tokenBudget;
    const nextPatch: Partial<TavernWorldbook> = {
      name: draft.name,
      description: draft.description,
      scanDepth: nextScan,
      tokenBudget: nextBudget,
    };
    const prevBookName = selected.name;
    const nextList = normalizeTavernWorldbooks(
      latestBooks.map((book) => (book.id === selected.id ? { ...book, ...nextPatch, updatedAt: Date.now() } : book)),
    );
    const normalizedBook = nextList.find((b) => b.id === selected.id);
    if (commit(nextList) && normalizedBook) {
      setBookMetaDraft({
        id: normalizedBook.id,
        name: normalizedBook.name,
        description: normalizedBook.description,
        scanDepth: String(normalizedBook.scanDepth),
        tokenBudget: String(normalizedBook.tokenBudget),
      });
      // Wave 46: ST 1.19 世界书重命名自动同步更新关联角色卡的 worldBookName
      if (normalizedBook.name && normalizedBook.name !== prevBookName) {
        const store = TavernStore.getInstance();
        const linkedCards = store.getCards().filter((card) => card.linkedWorldbookId === normalizedBook.id);
        if (linkedCards.length > 0) {
          void Promise.all(
            linkedCards.map((card) => store.patchCardInPlaceAsync(card.id, (cur) => ({ ...cur, worldBookName: normalizedBook.name }))),
          ).then(() => {
            setAvailableCards(store.getCards());
            setNotice(`已重命名世界书并同步更新 ${linkedCards.length} 张关联角色卡`);
          });
        }
      }
    }
  };

  const commit = (nextValue: TavernWorldbook[], message = '') => {
    const next = normalizeTavernWorldbooks(nextValue);
    if (!saveTavernWorldbooks(next)) {
      setNotice('本地存储失败，修改未保存');
      return false;
    }
    booksRef.current = next;
    setBooks(next);
    if (message) setNotice(message);
    if (noticeTimerRef.current !== null) window.clearTimeout(noticeTimerRef.current);
    noticeTimerRef.current = window.setTimeout(() => {
      noticeTimerRef.current = null;
      setNotice('');
    }, 2200);
    return true;
  };

  const updateSelected = (patch: Partial<TavernWorldbook>, message = ''): boolean => {
    if (!selected) return false;
    return commit(booksRef.current.map((book) => book.id === selected.id ? { ...book, ...patch, updatedAt: Date.now() } : book), message);
  };

  const addBook = () => {
    const currentBooks = booksRef.current;
    if (currentBooks.length >= MAX_TAVERN_WORLDBOOKS) return setNotice(`最多保存 ${MAX_TAVERN_WORLDBOOKS} 本世界书`);
    const book = createTavernWorldbook(`剧情世界书 ${currentBooks.length + 1}`);
    if (commit([...currentBooks, book], '已创建世界书')) setSelectedId(book.id);
  };

  const removeBook = async () => {
    if (!selected) return;
    const store = TavernStore.getInstance();
    const linkedCards = store.getCards().filter((card) => card.linkedWorldbookId === selected.id);
    const confirmMsg = linkedCards.length > 0
      ? `确定删除世界书“${selected.name}”吗？\n\n该世界书由角色卡【${linkedCards.map((c) => c.name).join('、')}】同步而来，删除后将同时清空该角色的内置世界书副本，避免再次自动回退。\n（若仅想暂时停用，请取消勾选上方「参与对话」。）`
      : `确定删除世界书“${selected.name}”吗？`;
    if (!window.confirm(confirmMsg)) return;
    const next = booksRef.current.filter((book) => book.id !== selected.id);
    if (commit(next, '世界书已删除')) {
      setSelectedId(next[0]?.id || '');
      for (const card of linkedCards) {
        await store.updateCardInPlaceAsync({
          ...card,
          linkedWorldbookId: undefined,
          worldBookEntries: undefined,
        });
      }
      if (linkedCards.length > 0) {
        setAvailableCards(store.getCards());
      }
    }
  };

  const openEntry = (entry?: TavernWorldbookEntry) => {
    if (entryDraft && (entryDraft.content.trim() || entryDraft.keywordText.trim())) {
      if (!window.confirm('当前正在编辑的剧情条目尚未保存，确定要放弃修改吗？')) return;
    }
    const value = entry || createTavernWorldbookEntry();
    setEntryDraft({
      ...value,
      keywordText: value.keywords.join(', '),
      secondaryText: value.secondaryKeywords.join(', '),
    });
  };

  const saveEntry = () => {
    if (!selected || !entryDraft) return;
    const keywords = splitKeywords(entryDraft.keywordText);
    const isConstant = Boolean(entryDraft.constant);
    const isVectorized = Boolean(entryDraft.vectorized);
    if ((!isConstant && !isVectorized && keywords.length === 0) || !entryDraft.content.trim()) {
      return setNotice(isConstant || isVectorized ? '请填写注入内容' : '请填写关键词（或勾选常驻蓝灯/向量语义）和注入内容');
    }
    const entry: TavernWorldbookEntry = {
      id: entryDraft.id,
      name: entryDraft.name.trim().slice(0, 100),
      keywords,
      secondaryKeywords: splitKeywords(entryDraft.secondaryText),
      content: entryDraft.content.trim().slice(0, 12_000),
      enabled: entryDraft.enabled,
      ...(isConstant ? { constant: true } : {}),
      priority: Math.min(9_999, Math.max(0, Math.round(entryDraft.priority))),
      caseSensitive: entryDraft.caseSensitive,
      ...(entryDraft.position && entryDraft.position !== 'after_char' ? { position: entryDraft.position } : {}),
      ...(entryDraft.position === 'outlet' && entryDraft.outletName?.trim() ? { outletName: entryDraft.outletName.trim().slice(0, 80) } : {}),
      ...(entryDraft.position === 'in_chat' ? {
        depth: Math.min(20, Math.max(0, Math.round(entryDraft.depth ?? 0))),
        role: entryDraft.role || 'system',
      } : {}),
      ...(entryDraft.selectiveLogic && entryDraft.selectiveLogic !== 'and_any' ? { selectiveLogic: entryDraft.selectiveLogic } : {}),
      ...(entryDraft.matchWholeWords ? { matchWholeWords: true } : {}),
      ...(entryDraft.useRegex ? { useRegex: true } : {}),
      ...(entryDraft.probability !== undefined && entryDraft.probability < 100 ? { probability: Math.min(100, Math.max(0, Math.round(entryDraft.probability))) } : {}),
      ...(entryDraft.sticky && entryDraft.sticky > 0 ? { sticky: Math.min(50, Math.round(entryDraft.sticky)) } : {}),
      ...(entryDraft.cooldown && entryDraft.cooldown > 0 ? { cooldown: Math.min(50, Math.round(entryDraft.cooldown)) } : {}),
      ...(entryDraft.delay && entryDraft.delay > 0 ? { delay: Math.min(200, Math.round(entryDraft.delay)) } : {}),
      ...(entryDraft.excludeRecursion ? { excludeRecursion: true } : {}),
      ...(entryDraft.preventRecursion ? { preventRecursion: true } : {}),
      ...(entryDraft.group?.trim() ? { group: entryDraft.group.trim().slice(0, 120) } : {}),
      ...(entryDraft.groupOverride ? { groupOverride: true } : {}),
      ...(entryDraft.groupWeight && entryDraft.groupWeight !== 100 ? { groupWeight: Math.min(1000, Math.max(1, Math.round(entryDraft.groupWeight))) } : {}),
      ...(entryDraft.useGroupScoring ? { useGroupScoring: true } : {}),
      ...(entryDraft.ignoreBudget ? { ignoreBudget: true } : {}),
      ...(entryDraft.delayUntilRecursion !== undefined ? { delayUntilRecursion: entryDraft.delayUntilRecursion } : {}),
      ...(entryDraft.scanDepth ? { scanDepth: Math.min(40, Math.max(1, Math.round(entryDraft.scanDepth))) } : {}),
      ...(entryDraft.triggers?.length ? { triggers: entryDraft.triggers } : {}),
      ...(entryDraft.characterFilter ? { characterFilter: entryDraft.characterFilter } : {}),
      ...(entryDraft.matchPersonaDescription ? { matchPersonaDescription: true } : {}),
      ...(entryDraft.matchCharacterDescription ? { matchCharacterDescription: true } : {}),
      ...(entryDraft.matchCharacterPersonality ? { matchCharacterPersonality: true } : {}),
      ...(entryDraft.matchCharacterDepthPrompt ? { matchCharacterDepthPrompt: true } : {}),
      ...(entryDraft.matchScenario ? { matchScenario: true } : {}),
      ...(entryDraft.matchCreatorNotes ? { matchCreatorNotes: true } : {}),
      ...(entryDraft.decorators?.length ? { decorators: entryDraft.decorators } : {}),
      ...(entryDraft.automationId?.trim() ? { automationId: entryDraft.automationId.trim().slice(0, 120) } : {}),
      ...(isVectorized ? { vectorized: true } : {}),
    };
    const exists = selected.entries.some((item) => item.id === entry.id);
    const entries = exists ? selected.entries.map((item) => item.id === entry.id ? entry : item) : [...selected.entries, entry];
    updateSelected({ entries }, exists ? '条目已更新' : '条目已创建');
    setEntryDraft(null);
  };

  const cloneEntry = (entry: TavernWorldbookEntry) => {
    if (!selected) return;
    const baseName = (entry.name || entry.keywords[0] || '条目').trim();
    const cloned: TavernWorldbookEntry = {
      ...entry,
      id: `wb_e_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
      name: `${baseName} (副本)`.slice(0, 100),
      keywords: [...entry.keywords],
      secondaryKeywords: [...entry.secondaryKeywords],
      ...(entry.triggers ? { triggers: [...entry.triggers] } : {}),
      ...(entry.decorators ? { decorators: [...entry.decorators] } : {}),
      ...(entry.characterFilter
        ? {
            characterFilter: {
              ...entry.characterFilter,
              ...(entry.characterFilter.names ? { names: [...entry.characterFilter.names] } : {}),
              ...(entry.characterFilter.tags ? { tags: [...entry.characterFilter.tags] } : {}),
            },
          }
        : {}),
    };
    const idx = selected.entries.findIndex((item) => item.id === entry.id);
    const nextEntries = [...selected.entries];
    if (idx >= 0) nextEntries.splice(idx + 1, 0, cloned);
    else nextEntries.push(cloned);
    updateSelected({ entries: nextEntries }, `已复制条目「${baseName}」`);
  };

  const deleteEntry = (entry: TavernWorldbookEntry) => {
    if (!selected || !window.confirm(`确定删除条目“${entry.name || entry.keywords[0] || '常驻设定'}”吗？`)) return;
    updateSelected({ entries: selected.entries.filter((item) => item.id !== entry.id) }, '条目已删除');
  };

  const exportBook = async () => {
    if (!selected) return;
    const exported = exportTavernWorldbook(selected);
    if (!exported) return;
    const content = JSON.stringify(exported, null, 2);
    const filename = `worldbook-${selected.name.replace(/[\\/:*?"<>|]/g, '-').slice(0, 40) || 'export'}.json`;
    try {
      if (Capacitor.isNativePlatform()) {
        const saved = await Filesystem.writeFile({ path: filename, data: content, encoding: Encoding.UTF8, directory: Directory.Cache });
        await Share.share({ title: `导出 ${selected.name}`, files: [saved.uri] });
      } else {
        const url = URL.createObjectURL(new Blob([content], { type: 'application/json;charset=utf-8' }));
        const anchor = document.createElement('a');
        anchor.href = url;
        anchor.download = filename;
        document.body.appendChild(anchor);
        anchor.click();
        anchor.remove();
        window.setTimeout(() => URL.revokeObjectURL(url), 1000);
      }
      setNotice('世界书已导出');
    } catch (error) {
      setNotice(error instanceof Error ? error.message : '世界书导出失败');
    }
  };

  const exportAllBooks = async () => {
    if (books.length === 0) return;
    const content = exportAllTavernWorldbooksBundle(books);
    const filename = `worldbooks-all-${new Date().toISOString().slice(0, 10)}.json`;
    try {
      if (Capacitor.isNativePlatform()) {
        const saved = await Filesystem.writeFile({ path: filename, data: content, encoding: Encoding.UTF8, directory: Directory.Cache });
        await Share.share({ title: `导出全部世界书 (${books.length} 本)`, files: [saved.uri] });
      } else {
        const url = URL.createObjectURL(new Blob([content], { type: 'application/json;charset=utf-8' }));
        const anchor = document.createElement('a');
        anchor.href = url;
        anchor.download = filename;
        document.body.appendChild(anchor);
        anchor.click();
        anchor.remove();
        window.setTimeout(() => URL.revokeObjectURL(url), 1000);
      }
      setNotice(`已打包导出全部 ${books.length} 本世界书`);
    } catch (error) {
      setNotice(error instanceof Error ? error.message : '全部世界书导出失败');
    }
  };

  const importFile = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(event.target.files || []);
    if (files.length === 0) return;
    try {
      const allImported: TavernWorldbook[] = [];
      for (const file of files) {
        if (file.size > 6_000_000) throw new Error(`世界书文件「${file.name}」不能超过 6 MB`);
        const rawText = (await file.text()).replace(/^\uFEFF/, '');
        const imported = importTavernWorldbooks(JSON.parse(rawText));
        allImported.push(...imported);
      }
      if (allImported.length === 0) throw new Error('没有找到有效的 SillyTavern 世界书或角色卡内置世界书条目');
      const analysis = analyzeWorldbookImportConflicts(books, allImported);
      if (analysis.conflicts.length > 0) {
        setPendingImport({ incoming: allImported, conflicts: analysis.conflicts });
        return;
      }
      const res = applyWorldbookImportWithStrategy(books, allImported, 'keep_both');
      if (res.importedBookCount === 0) throw new Error(`最多保存 ${MAX_TAVERN_WORLDBOOKS} 本世界书`);
      if (commit(res.books, `已导入 ${res.importedBookCount} 本世界书（共 ${res.totalIncomingEntries} 条）`)) {
        setSelectedId(res.primarySelectedId);
      }
    } catch (error) {
      setNotice(error instanceof Error ? error.message : '世界书导入失败');
    } finally {
      event.target.value = '';
    }
  };

  const resolvePendingImport = (strategy: WorldbookImportConflictStrategy) => {
    if (!pendingImport) return;
    const res = applyWorldbookImportWithStrategy(books, pendingImport.incoming, strategy);
    const label = strategy === 'merge_entries' ? '已合并导入' : strategy === 'overwrite' ? '已覆盖导入' : '已保留两份并导入';
    if (commit(res.books, `${label} ${res.importedBookCount} 本世界书（共 ${res.totalIncomingEntries} 条）`)) {
      if (res.primarySelectedId) setSelectedId(res.primarySelectedId);
    }
    setPendingImport(null);
  };

  const unsyncedCards = availableCards.filter((card) =>
    Boolean(card.worldBookEntries?.length)
    && !(card.linkedWorldbookId && books.some((b) => b.id === card.linkedWorldbookId))
    && !books.some((b) => b.boundCardIds?.includes(card.id)),
  );

  const handleSyncEmbeddedCardBooks = async () => {
    if (unsyncedCards.length === 0) return;
    const store = TavernStore.getInstance();
    let syncedCount = 0;
    let firstBookId = '';
    for (const card of unsyncedCards) {
      const res = syncCardEmbeddedWorldbook(card);
      if (res.saved && res.book) {
        syncedCount += 1;
        if (!firstBookId) firstBookId = res.book.id;
        await store.updateCardInPlaceAsync({ ...card, linkedWorldbookId: res.book.id });
      }
    }
    const latest = loadTavernWorldbooks();
    setBooks(latest);
    setAvailableCards(store.getCards());
    if (firstBookId) setSelectedId(firstBookId);
    setNotice(syncedCount > 0 ? `已同步 ${syncedCount} 张角色卡的内置世界书` : '世界书数量已达上限或同步失败');
    if (noticeTimerRef.current !== null) window.clearTimeout(noticeTimerRef.current);
    noticeTimerRef.current = window.setTimeout(() => {
      noticeTimerRef.current = null;
      setNotice('');
    }, 3000);
  };

  const entryFolders = selected ? extractWorldbookEntryFolders(selected.entries) : [];
  const filteredSelectedEntries = selected
    ? (() => {
        const q = entryQuery.trim().toLowerCase();
        const list = selected.entries.filter((entry) => {
          if (entryFilter === 'enabled' && !entry.enabled) return false;
          if (entryFilter === 'disabled' && entry.enabled) return false;
          if (entryFilter === 'constant' && !entry.constant) return false;
          if (entryFilter === 'keyword' && entry.constant) return false;
          if (selectedFolder && getWorldbookEntryFolderName(entry) !== selectedFolder) return false;
          if (!q) return true;
          return (
            entry.name.toLowerCase().includes(q)
            || entry.keywords.some((k) => k.toLowerCase().includes(q))
            || entry.secondaryKeywords.some((k) => k.toLowerCase().includes(q))
            || entry.content.toLowerCase().includes(q)
          );
        });
        if (entrySort === 'priority') {
          return [...list].sort((a, b) => (b.priority ?? 0) - (a.priority ?? 0));
        }
        if (entrySort === 'priority_asc') {
          return [...list].sort((a, b) => (a.priority ?? 0) - (b.priority ?? 0));
        }
        if (entrySort === 'name') {
          return [...list].sort((a, b) => (a.name || a.keywords[0] || '').localeCompare(b.name || b.keywords[0] || '', 'zh-Hans-CN'));
        }
        if (entrySort === 'tokens_desc') {
          return [...list].sort((a, b) => (b.content?.length || 0) - (a.content?.length || 0));
        }
        if (entrySort === 'trigger') {
          const rank = (e: TavernWorldbookEntry) => (e.constant ? 0 : e.vectorized ? 1 : 2);
          return [...list].sort((a, b) => rank(a) - rank(b) || (b.priority ?? 0) - (a.priority ?? 0));
        }
        return list;
      })()
    : [];

  const handleBulkToggleFilteredEntries = (nextEnabled: boolean) => {
    if (!selected || filteredSelectedEntries.length === 0) return;
    const idSet = new Set(filteredSelectedEntries.map((e) => e.id));
    const changed = selected.entries.filter((e) => idSet.has(e.id) && e.enabled !== nextEnabled).length;
    if (changed === 0) {
      setNotice(nextEnabled ? '当前筛选条目已全部处于启用状态' : '当前筛选条目已全部处于停用状态');
      return;
    }
    updateSelected(
      {
        entries: selected.entries.map((entry) => (idSet.has(entry.id) ? { ...entry, enabled: nextEnabled } : entry)),
      },
      `已批量${nextEnabled ? '启用' : '停用'} ${changed} 条世界书条目`,
    );
  };

  const dryRunResult = previewText.trim()
    ? buildTavernWorldbookInjection(
        previewScope === 'all' ? books : (selected ? [selected] : []),
        previewText,
        undefined,
        { commitTimingState: false, includeNames: true },
      )
    : null;
  const matches = dryRunResult?.matches || [];
  const previewContext = dryRunResult
    ? [
        dryRunResult.topContext,
        ...dryRunResult.depthEntries.map((d) => `[@D${d.depth} ${d.role}]\n${d.content}`),
        ...Object.entries(dryRunResult.outletEntries).map(([k, v]) => `[Outlet: ${k}]\n${v}`),
      ].filter(Boolean).join('\n\n')
    : '';
  const dbHits = dbQuery.trim() ? queryTavernDataBank(dbQuery, dbBindCardId || undefined, { topK: 4 }) : [];
  const [globalWbSearch, setGlobalWbSearch] = useState('');
  const [showWbConflicts, setShowWbConflicts] = useState(false);
  const globalWbHits = globalWbSearch.trim() ? searchAcrossAllWorldbooks(books, globalWbSearch, 30) : [];
  const wbConflicts = showWbConflicts ? detectWorldbookConflicts(books, 30) : [];

  const commitDataBank = async (update: (docs: TavernDataBankDoc[]) => TavernDataBankDoc[], msg = '') => {
    try {
      const saved = await runTavernDataBankTransaction(async (docs) => saveTavernDataBankDocsAsync(update(docs)));
      if (!saved) throw new Error('知识库保存失败');
    } catch (error) {
      setNotice(error instanceof Error ? error.message : '知识库保存失败');
      return false;
    }
    setDataBankDocs(loadTavernDataBankDocs());
    if (msg) {
      setNotice(msg);
      if (noticeTimerRef.current !== null) window.clearTimeout(noticeTimerRef.current);
      noticeTimerRef.current = window.setTimeout(() => {
        noticeTimerRef.current = null;
        setNotice('');
      }, 2400);
    }
    return true;
  };

  const addDataBankDoc = (doc: TavernDataBankDoc, msg: string) => commitDataBank((docs) => {
    if (docs.length >= MAX_DATA_BANK_DOCS) throw new Error(`最多保存 ${MAX_DATA_BANK_DOCS} 份知识库文档`);
    return [doc, ...docs];
  }, msg);

  const handleImportDataBankFile = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;
    try {
      if (file.size > MAX_TAVERN_RICH_DOC_BYTES) throw new Error('知识库文档不能超过 12 MB');
      const { extractRichDocumentText } = await import('../../core/tavern/tavernRichDocParser');
      const extracted = await extractRichDocumentText(file);
      const { doc, error } = createTavernDataBankDocChecked(file.name.replace(/\.[a-z0-9]+$/i, ''), extracted.text, {
        boundCardIds: dbBindCardId ? [dbBindCardId] : [],
      });
      if (!doc) throw new Error(error);
      await addDataBankDoc(
        doc,
        `已分块导入「${doc.title}」${extracted.meta ? `（${extracted.meta} · ${doc.chunks.length} 段）` : `（${doc.chunks.length} 个片段）`}`,
      );
    } catch (error) {
      setNotice(error instanceof Error ? error.message : '知识库导入失败');
    } finally {
      event.target.value = '';
    }
  };

  const handleAddDataBankPaste = async () => {
    if (!dbContent.trim()) return setNotice('请先粘贴设定集或小说正文');
    if (dataBankDocs.length >= MAX_DATA_BANK_DOCS) return setNotice(`最多保存 ${MAX_DATA_BANK_DOCS} 份知识库文档`);
    const { doc, error } = createTavernDataBankDocChecked(dbTitle.trim() || `设定文档 ${dataBankDocs.length + 1}`, dbContent, {
      boundCardIds: dbBindCardId ? [dbBindCardId] : [],
      ...(dbDelimiter ? { forceChunkDelimiter: dbDelimiter } : {}),
    });
    if (!doc) return setNotice(error);
    if (!await addDataBankDoc(doc, `已切片存入「${doc.title}」（${doc.chunks.length} 段）`)) return;
    setDbTitle('');
    setDbContent('');
  };

  const handleFetchDataBankUrl = async () => {
    const rawUrl = dbUrlInput.trim();
    if (!rawUrl) return setNotice('请先填写以 https:// 开头的网页链接');
    if (dataBankDocs.length >= MAX_DATA_BANK_DOCS) return setNotice(`最多保存 ${MAX_DATA_BANK_DOCS} 份知识库文档`);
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
      const { doc, error } = createTavernDataBankDocChecked(docTitle, scraped.text, {
        boundCardIds: dbBindCardId ? [dbBindCardId] : [],
      });
      if (!doc) throw new Error(error);
      if (!await addDataBankDoc(doc, `🌐 已抓取「${doc.title}」（${scraped.charCount.toLocaleString()} 字 · ${doc.chunks.length} 段）`)) return;
      setDbUrlInput('');
      setDbTitle('');
    } catch (error) {
      if (error instanceof DOMException && error.name === 'AbortError') return;
      setNotice(error instanceof Error ? error.message : '抓取网页正文失败');
    } finally {
      if (dbUrlControllerRef.current === controller) dbUrlControllerRef.current = null;
      setDbFetchingUrl(false);
    }
  };

  const handleWikiBatchImport = async (target: 'worldbook' | 'databank') => {
    if (!wikiTitlesInput.trim()) return setNotice('请先输入至少 1 个百科词条名（多词条用换行或逗号分隔）');
    wikiControllerRef.current?.abort();
    const controller = new AbortController();
    wikiControllerRef.current = controller;
    setWikiFetching(true);
    try {
      const articles = await fetchMediaWikiArticlesBatch(
        {
          presetId: wikiPresetId,
          customEndpoint: wikiCustomEndpoint,
          titlesInput: wikiTitlesInput,
        },
        controller.signal,
      );
      if (articles.length === 0) {
        setNotice('未抓到有效百科词条，请检查词条名称或站点地址');
        return;
      }
      if (target === 'databank') {
        const latestDocs = loadTavernDataBankDocs();
        if (latestDocs.length >= MAX_DATA_BANK_DOCS) {
          setNotice(`最多保存 ${MAX_DATA_BANK_DOCS} 份知识库文档`);
          return;
        }
        const mergedText = articles
          .map((art) => `# ${art.title}\n来源：${art.sourceUrl}\n\n${art.extract}`)
          .join('\n\n---\n\n');
        const docTitle = articles.length === 1
          ? `百科 · ${articles[0].title}`
          : `百科合集 · ${articles[0].title} 等 ${articles.length} 词条`;
        const { doc, error } = createTavernDataBankDocChecked(docTitle, mergedText, {
          boundCardIds: dbBindCardId ? [dbBindCardId] : [],
        });
        if (!doc) throw new Error(error);
        if (!await addDataBankDoc(doc, `📚 已批量抓取 ${articles.length} 条百科存入 Data Bank（${doc.chunks.length} 段）`)) return;
        setWikiTitlesInput('');
        setShowWikiScraper(false);
        setSubTab('databank');
        return;
      }
      const newEntries = articles.map((art, idx) => ({
        ...createTavernWorldbookEntry(),
        comment: `百科 · ${art.title}`,
        keywords: art.keywords,
        content: `【${art.title}】\n${art.extract.slice(0, 3_200)}`,
        order: 100 + idx,
        priority: 100,
      }));
      const currentBook = booksRef.current.find((b) => b.id === selectedId) || booksRef.current[0];
      let savedOk = false;
      if (currentBook) {
        const nextBooks = booksRef.current.map((b) => (
          b.id === currentBook.id
            ? { ...b, updatedAt: Date.now(), entries: [...b.entries, ...newEntries] }
            : b
        ));
        savedOk = commit(nextBooks, `📚 已向《${currentBook.name}》批量导入 ${newEntries.length} 条百科词条`);
      } else {
        if (booksRef.current.length >= MAX_TAVERN_WORLDBOOKS) {
          setNotice(`已达到最多 ${MAX_TAVERN_WORLDBOOKS} 本世界书上限，请先选中或删除一本世界书`);
          return;
        }
        const freshBook = createTavernWorldbook(`百科设定集 · ${articles[0].title}`);
        freshBook.entries = newEntries;
        const nextBooks = [freshBook, ...booksRef.current];
        savedOk = commit(nextBooks, `📚 已创建《${freshBook.name}》并导入 ${newEntries.length} 条百科词条`);
        if (savedOk) setSelectedId(freshBook.id);
      }
      if (savedOk) {
        setWikiTitlesInput('');
        setShowWikiScraper(false);
      }
    } catch (error) {
      if (error instanceof DOMException && error.name === 'AbortError') return;
      setNotice(error instanceof Error ? error.message : '百科批量抓取失败');
    } finally {
      if (wikiControllerRef.current === controller) wikiControllerRef.current = null;
      setWikiFetching(false);
    }
  };

  return (
    <div className="space-y-4 text-slate-700">
      <div className="flex items-center gap-1.5 rounded-2xl border border-pink-100 bg-white/85 p-1">
        <button
          type="button"
          onClick={() => setSubTab('worldbook')}
          className={`flex flex-1 items-center justify-center gap-1.5 rounded-xl py-1.5 text-[11px] font-bold transition ${
            subTab === 'worldbook'
              ? 'bg-gradient-to-r from-pink-500 to-rose-500 text-white shadow-sm'
              : 'text-slate-600 hover:bg-pink-50/70'
          }`}
        >
          <BookOpen className="h-3.5 w-3.5" />
          <span>剧情世界书 ({books.length})</span>
        </button>
        <button
          type="button"
          onClick={() => setSubTab('databank')}
          className={`flex flex-1 items-center justify-center gap-1.5 rounded-xl py-1.5 text-[11px] font-bold transition ${
            subTab === 'databank'
              ? 'bg-gradient-to-r from-violet-500 to-pink-500 text-white shadow-sm'
              : 'text-slate-600 hover:bg-pink-50/70'
          }`}
        >
          <Database className="h-3.5 w-3.5" />
          <span>知识库 Data Bank ({dataBankDocs.length})</span>
        </button>
      </div>

      {subTab === 'databank' ? (
        <div className="space-y-3">
          <input ref={dbFileRef} type="file" accept={TAVERN_ATTACHMENT_ACCEPT_ATTR} onChange={handleImportDataBankFile} className="hidden" />
          <section className="rounded-[24px] border border-violet-100 bg-white/95 p-4 space-y-3 shadow-sm">
            <div className="flex items-start justify-between gap-2">
              <div>
                <h3 className="flex items-center gap-1.5 text-sm font-black text-slate-800">
                  <Database className="h-4 w-4 text-violet-500" />
                  长篇知识库附件 RAG（Data Bank）
                </h3>
                <p className="mt-1 text-[10px] leading-relaxed text-slate-500">
                  直接上传 .txt / .md / .json 万字设定集或小说章节，自动智能分块并随对话按需召回 Top-3 相关片段，无需手动拆分世界书。
                </p>
              </div>
              <button
                type="button"
                onClick={() => dbFileRef.current?.click()}
                className="flex shrink-0 items-center gap-1 rounded-xl border border-violet-200 bg-violet-50 px-3 py-1.5 text-[10px] font-bold text-violet-700 hover:bg-violet-100"
              >
                <FileUp className="h-3.5 w-3.5" />上传文件
              </button>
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
                  onKeyDown={(e) => { if (e.key === 'Enter' && !dbFetchingUrl) { e.preventDefault(); void handleFetchDataBankUrl(); } }}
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
                {availableCards.map((c) => (
                  <option key={c.id} value={c.id}>仅绑定角色：{c.name}</option>
                ))}
              </select>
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
              const previewChunks = chunkDataBankText(dbContent, 500, 80, dbDelimiter || undefined);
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
              const activeCardForMove = TavernStore.getInstance().getActiveCard();
              const resolveLiveSessionKey = (cid?: string) => {
                if (!cid) return undefined;
                try {
                  const lib = loadBranchLibrary(cid, null, []);
                  return `${cid}_${lib.activeSessionId || 'main'}`;
                } catch {
                  return `${cid}_main`;
                }
              };
              const activeSessionKeyForMove = resolveLiveSessionKey(activeCardForMove?.id);
              const boundName = scope === 'global'
                ? '🌐 全局生效'
                : scope === 'chat'
                  ? `🌿 分支: ${doc.boundSessionKey || '当前会话'}`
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
                      onChange={(e) => {
                        const targetScope = e.target.value as TavernDataBankScope;
                        const targetCardId = dbBindCardId || doc.boundCardIds[0] || activeCardForMove?.id;
                        void commitDataBank((docs) => moveDataBankDocScope(docs, doc.id, targetScope, {
                          cardId: targetCardId,
                          sessionKey: doc.boundSessionKey || resolveLiveSessionKey(targetCardId) || activeSessionKeyForMove,
                        }),
                          `已将「${doc.title}」迁移至${targetScope === 'global' ? '全局' : targetScope === 'chat' ? '当前分支' : '角色专属'}作用域`,
                        );
                      }}
                      className="rounded-lg border border-violet-200 bg-violet-50/50 px-1.5 py-1 text-[9.5px] font-bold text-violet-700 outline-none"
                      title="一键在全局 / 角色 / 当前分支三层作用域之间迁移"
                    >
                      <option value="global">迁移→全局</option>
                      <option value="character">迁移→角色</option>
                      <option value="chat">迁移→分支</option>
                    </select>
                    <button
                      type="button"
                      onClick={() => commitDataBank((docs) => docs.map((d) => (d.id === doc.id ? { ...d, enabled: !d.enabled } : d)))}
                      className={`rounded-lg px-2 py-1 text-[10px] font-bold ${
                        doc.enabled ? 'bg-emerald-50 text-emerald-700' : 'bg-slate-100 text-slate-400'
                      }`}
                    >
                      {doc.enabled ? '启用中' : '已禁用'}
                    </button>
                    <button
                      type="button"
                      onClick={() => commitDataBank((docs) => docs.filter((d) => d.id !== doc.id), '已删除知识库文档')}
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
      ) : (
        <>
      <input ref={fileRef} type="file" multiple accept=".json,application/json" onChange={importFile} className="hidden" />
      <section className="rounded-[26px] border border-pink-100/90 bg-white/95 backdrop-blur-xl p-4 shadow-[0_10px_30px_rgba(233,104,146,0.06)]">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h3 className="flex items-center gap-1.5 text-sm font-black text-slate-800">
              <BookOpen className="h-4 w-4 text-pink-500" />
              剧情世界书
            </h3>
            <p className="mt-1 text-[10px] leading-relaxed text-slate-500">支持导入 SillyTavern 世界书或直接从角色卡同步内置世界书。只提供剧情上下文，不具备硬件权限。</p>
          </div>
          <div className="flex shrink-0 gap-1.5">
            <button
              type="button"
              onClick={() => setShowWikiScraper((v) => !v)}
              className={`flex items-center gap-1 rounded-xl border px-2.5 py-2 text-[10px] font-bold transition active:scale-95 ${
                showWikiScraper
                  ? 'border-sky-400 bg-sky-600 text-white'
                  : 'border-sky-200 bg-sky-50/80 text-sky-700 hover:bg-sky-100'
              }`}
              title="从中文维基 / 萌娘百科 / Fandom 批量抓取词条入世界书或 Data Bank"
            >
              <Globe className="h-3.5 w-3.5" />百科抓取
            </button>
            <button
              type="button"
              onClick={() => fileRef.current?.click()}
              className="flex items-center gap-1 rounded-xl border border-pink-100 bg-pink-50/80 px-3 py-2 text-[10px] font-bold text-pink-700 transition hover:bg-pink-100 active:scale-95"
            >
              <FileUp className="h-3.5 w-3.5" />导入
            </button>
            <button
              type="button"
              onClick={addBook}
              className="flex items-center gap-1 rounded-xl bg-gradient-to-r from-pink-500 to-rose-500 px-3 py-2 text-[10px] font-bold text-white shadow-sm shadow-pink-500/20 transition active:scale-95"
            >
              <Plus className="h-3.5 w-3.5" />新建
            </button>
          </div>
        </div>
        {showWikiScraper && (
          <div className="mt-3 space-y-2 rounded-2xl border border-sky-200 bg-sky-50/65 p-3">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] font-black text-sky-900">📚 Wiki / 百科词条批量抓取（MediaWiki API · 单次最多 10 词条）</span>
              <button
                type="button"
                onClick={() => setShowWikiScraper(false)}
                aria-label="收起百科抓取"
                className="rounded-lg p-1 text-sky-600 hover:bg-sky-100"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              <select
                value={wikiPresetId}
                onChange={(e) => setWikiPresetId(e.target.value as TavernWikiSitePresetId)}
                className="rounded-xl border border-sky-200 bg-white px-2.5 py-1.5 text-[11px] font-bold text-slate-700 outline-none focus:border-sky-400"
              >
                {TAVERN_WIKI_SITE_PRESETS.map((p) => (
                  <option key={p.id} value={p.id}>{p.label}</option>
                ))}
              </select>
              {wikiPresetId === 'custom' ? (
                <input
                  type="url"
                  value={wikiCustomEndpoint}
                  onChange={(e) => setWikiCustomEndpoint(e.target.value)}
                  placeholder="https://xxx.fandom.com/api.php"
                  className="rounded-xl border border-sky-200 bg-white px-2.5 py-1.5 font-mono text-[10.5px] text-slate-700 outline-none focus:border-sky-400"
                />
              ) : (
                <p className="self-center text-[9.5px] text-sky-700">
                  {TAVERN_WIKI_SITE_PRESETS.find((p) => p.id === wikiPresetId)?.hint}
                </p>
              )}
            </div>
            <textarea
              rows={2}
              value={wikiTitlesInput}
              onChange={(e) => setWikiTitlesInput(e.target.value)}
              placeholder="输入词条名称，多个词条用换行或逗号分隔（例如：亚瑟王, 圣杯, 圆桌骑士）"
              className="w-full rounded-xl border border-sky-200 bg-white p-2 text-[11px] text-slate-800 outline-none focus:border-sky-400"
            />
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                disabled={wikiFetching || !wikiTitlesInput.trim()}
                onClick={() => void handleWikiBatchImport('worldbook')}
                className="flex-1 rounded-xl bg-sky-600 px-3 py-1.5 text-[10.5px] font-black text-white shadow-xs hover:bg-sky-700 disabled:opacity-40 active:scale-95"
              >
                {wikiFetching ? '批量抓取中…' : '📖 批量导入当前世界书'}
              </button>
              <button
                type="button"
                disabled={wikiFetching || !wikiTitlesInput.trim()}
                onClick={() => void handleWikiBatchImport('databank')}
                className="flex-1 rounded-xl border border-violet-300 bg-violet-50 px-3 py-1.5 text-[10.5px] font-black text-violet-700 hover:bg-violet-100 disabled:opacity-40 active:scale-95"
              >
                {wikiFetching ? '批量抓取中…' : '🗄️ 合并导入 Data Bank'}
              </button>
            </div>
          </div>
        )}
        {pendingImport && (
          <div className="mt-3 rounded-2xl border border-amber-200 bg-amber-50/90 p-3 space-y-2 shadow-xs">
            <div className="flex items-start justify-between gap-2">
              <div>
                <div className="text-[11px] font-black text-amber-900">
                  ⚠️ 检测到 {pendingImport.conflicts.length} 本同名世界书冲突（ST world_import_dialog）
                </div>
                <p className="mt-0.5 text-[9.5px] text-amber-800/90">
                  本次共待导入 {pendingImport.incoming.length} 本世界书，请选择如何处理同名冲突：
                </p>
              </div>
              <button
                type="button"
                onClick={() => setPendingImport(null)}
                aria-label="取消导入"
                className="rounded-lg p-1 text-amber-700 hover:bg-amber-100"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
            <div className="max-h-24 space-y-1 overflow-y-auto rounded-xl bg-white/80 p-2 text-[9.5px] text-slate-700">
              {pendingImport.conflicts.map((c) => (
                <div key={c.existingId} className="flex items-center justify-between gap-2">
                  <span className="truncate font-bold text-slate-800">《{c.name}》</span>
                  <span className="shrink-0 font-mono text-[9px] text-amber-700">
                    现有 {c.existingEntryCount} 条 → 新导入 {c.incomingEntryCount} 条
                  </span>
                </div>
              ))}
            </div>
            <div className="grid grid-cols-3 gap-1.5">
              <button
                type="button"
                onClick={() => resolvePendingImport('merge_entries')}
                className="rounded-xl bg-amber-600 px-2 py-1.5 text-[10px] font-black text-white shadow-xs hover:bg-amber-700 active:scale-95"
              >
                按条目合并（推荐）
              </button>
              <button
                type="button"
                onClick={() => resolvePendingImport('overwrite')}
                className="rounded-xl border border-rose-200 bg-rose-50 px-2 py-1.5 text-[10px] font-bold text-rose-700 hover:bg-rose-100 active:scale-95"
              >
                覆盖同名书
              </button>
              <button
                type="button"
                onClick={() => resolvePendingImport('keep_both')}
                className="rounded-xl border border-slate-200 bg-white px-2 py-1.5 text-[10px] font-bold text-slate-700 hover:bg-slate-50 active:scale-95"
              >
                保留两份
              </button>
            </div>
          </div>
        )}
        <div className="mt-3 flex gap-2 overflow-x-auto pb-1 scrollbar-none">
          {books.map((book) => (
            <button
              key={book.id}
              type="button"
              onClick={() => { setSelectedId(book.id); setEntryDraft(null); setEntryQuery(''); }}
              className={`shrink-0 rounded-xl border px-3 py-2 text-left transition-all ${
                selected?.id === book.id
                  ? 'border-pink-300 bg-gradient-to-br from-pink-50 to-rose-50 text-pink-800 shadow-xs'
                  : 'border-pink-100/70 bg-white/90 text-slate-600 hover:border-pink-200'
              }`}
            >
              <span className="block max-w-36 truncate text-[10px] font-bold">{book.name}</span>
              <span className="text-[8px] text-slate-400">{book.entries.length} 条 · {book.enabled ? '已启用' : '已停用'}</span>
            </button>
          ))}
          {books.length === 0 && (
            <div className="w-full rounded-xl border border-dashed border-pink-200 bg-white/70 p-4 text-center text-[10px] text-slate-400">
              还没有剧情世界书，可新建、导入 SillyTavern JSON，或导入自带世界书的角色卡自动同步。
            </div>
          )}
        </div>
        {/* 跨全部世界书全局搜索与冲突查重 */}
        {books.length > 0 && (
          <div className="mt-2.5 space-y-2 rounded-xl border border-pink-100/80 bg-pink-50/35 p-2.5">
            <div className="flex items-center gap-1.5">
              <div className="relative flex-1">
                <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3 w-3 -translate-y-1/2 text-slate-400" />
                <input
                  value={globalWbSearch}
                  onChange={(e) => setGlobalWbSearch(e.target.value)}
                  placeholder="跨全部世界书搜索关键词、条目名或正文…"
                  className="w-full rounded-lg border border-pink-200/80 bg-white py-1.5 pl-7 pr-2 text-[10px] text-slate-700 outline-none focus:border-pink-400"
                />
              </div>
              <button
                type="button"
                onClick={() => setShowWbConflicts((v) => !v)}
                className={`shrink-0 rounded-lg border px-2.5 py-1.5 text-[9.5px] font-black transition ${
                  showWbConflicts
                    ? 'border-amber-400 bg-amber-500 text-white'
                    : 'border-amber-200 bg-white text-amber-700 hover:bg-amber-50'
                }`}
              >
                查重冲突
              </button>
            </div>
            {globalWbSearch.trim() && (
              <div className="max-h-40 space-y-1 overflow-y-auto">
                {globalWbHits.length === 0 ? (
                  <p className="py-1 text-center text-[9.5px] text-slate-400">全库未找到匹配条目</p>
                ) : (
                  globalWbHits.map((hit) => (
                    <button
                      key={`${hit.bookId}::${hit.entryId}`}
                      type="button"
                      onClick={() => {
                        setSelectedId(hit.bookId);
                        setEntryQuery(hit.entryName);
                        setGlobalWbSearch('');
                      }}
                      className="w-full rounded-lg border border-pink-100 bg-white px-2.5 py-1.5 text-left hover:border-pink-300"
                    >
                      <div className="flex items-center justify-between gap-2 text-[9.5px] font-bold text-slate-800">
                        <span className="truncate">{hit.entryName}</span>
                        <span className="shrink-0 rounded bg-pink-50 px-1.5 py-0.5 text-[8.5px] text-pink-700">{hit.bookName}</span>
                      </div>
                      <p className="mt-0.5 truncate text-[8.5px] text-slate-500">{hit.preview}</p>
                    </button>
                  ))
                )}
              </div>
            )}
            {showWbConflicts && (
              <div className="max-h-44 space-y-1.5 overflow-y-auto rounded-lg border border-amber-200/80 bg-white p-2">
                {wbConflicts.length === 0 ? (
                  <p className="text-center text-[9.5px] font-bold text-emerald-600">✓ 已启用世界书中未发现重复关键词或重名冲突</p>
                ) : (
                  wbConflicts.map((c, idx) => (
                    <div key={`${c.kind}_${c.token}_${idx}`} className="rounded-lg border border-amber-100 bg-amber-50/50 px-2 py-1.5 text-[9px]">
                      <div className="font-bold text-amber-900">
                        {c.kind === 'duplicate_keyword' ? '关键词重叠' : '条目重名'}：「{c.token}」（{c.locations.length} 处）
                      </div>
                      <div className="mt-1 flex flex-wrap gap-1">
                        {c.locations.map((loc) => (
                          <button
                            key={`${loc.bookId}_${loc.entryId}`}
                            type="button"
                            onClick={() => { setSelectedId(loc.bookId); setEntryQuery(loc.entryName); }}
                            className="rounded border border-amber-200 bg-white px-1.5 py-0.5 text-[8.5px] font-semibold text-amber-800 hover:bg-amber-100"
                          >
                            {loc.bookName} / {loc.entryName}
                          </button>
                        ))}
                      </div>
                    </div>
                  ))
                )}
              </div>
            )}
          </div>
        )}
        {unsyncedCards.length > 0 && (
          <div className="mt-2.5 flex items-center justify-between gap-2 rounded-xl border border-indigo-100 bg-indigo-50/70 px-3 py-2">
            <span className="text-[9.5px] font-bold text-indigo-800">
              检测到 {unsyncedCards.length} 张旧角色卡带有内置世界书尚未同步到此页
            </span>
            <button
              type="button"
              onClick={() => void handleSyncEmbeddedCardBooks()}
              className="flex shrink-0 items-center gap-1 rounded-lg bg-indigo-600 px-2.5 py-1 text-[9px] font-black text-white hover:bg-indigo-700 active:scale-95"
            >
              <RefreshCw className="h-3 w-3" />一键同步
            </button>
          </div>
        )}
        {notice && (
          <div className="mt-2 flex items-center gap-1 rounded-xl border border-emerald-200 bg-emerald-50/90 px-3 py-2 text-[9px] font-bold text-emerald-700 backdrop-blur-xs">
            <Check className="h-3 w-3" />{notice}
          </div>
        )}
      </section>

      {selected && (
        <>
          <section className="space-y-3 rounded-2xl border border-pink-100/90 bg-white/95 backdrop-blur-xl p-4 shadow-[0_4px_20px_rgba(233,104,146,0.04)]">
            <div className="flex items-center justify-between">
              <h4 className="text-xs font-black text-slate-800">世界书设置</h4>
              <label className="flex items-center gap-1.5 text-[9px] font-bold text-slate-500">
                <input
                  type="checkbox"
                  checked={selected.enabled}
                  onChange={(event) => updateSelected({ enabled: event.target.checked }, event.target.checked ? '世界书已启用' : '世界书已停用')}
                  className="accent-pink-500 rounded"
                />
                参与对话
              </label>
            </div>
            <input
              aria-label="世界书名称"
              value={bookMetaDraft?.id === selected.id ? bookMetaDraft.name : selected.name}
              onChange={(event) => {
                const value = event.target.value;
                setBookMetaDraft((prev) => ({
                  id: selected.id,
                  name: value,
                  description: prev?.id === selected.id ? prev.description : selected.description,
                  scanDepth: prev?.id === selected.id ? prev.scanDepth : String(selected.scanDepth),
                  tokenBudget: prev?.id === selected.id ? prev.tokenBudget : String(selected.tokenBudget),
                }));
              }}
              onBlur={() => flushBookMetaDraft()}
              maxLength={100}
              className="w-full rounded-xl border border-pink-100 bg-slate-50/60 p-2.5 text-xs font-bold text-slate-800 outline-none transition focus:border-pink-300 focus:bg-white"
            />
            <textarea
              aria-label="世界书说明"
              value={bookMetaDraft?.id === selected.id ? bookMetaDraft.description : selected.description}
              onChange={(event) => {
                const value = event.target.value;
                setBookMetaDraft((prev) => ({
                  id: selected.id,
                  name: prev?.id === selected.id ? prev.name : selected.name,
                  description: value,
                  scanDepth: prev?.id === selected.id ? prev.scanDepth : String(selected.scanDepth),
                  tokenBudget: prev?.id === selected.id ? prev.tokenBudget : String(selected.tokenBudget),
                }));
              }}
              onBlur={() => flushBookMetaDraft()}
              rows={2}
              maxLength={500}
              placeholder="这本世界书适合哪些角色或剧情"
              className="w-full resize-y rounded-xl border border-pink-100 bg-slate-50/60 p-2.5 text-[10px] leading-relaxed text-slate-700 outline-none transition focus:border-pink-300 focus:bg-white"
            />
            <div className="grid grid-cols-2 gap-2">
              <label className="text-[9px] font-bold text-slate-500">
                扫描最近消息
                <input
                  type="number"
                  min="1"
                  max="40"
                  value={bookMetaDraft?.id === selected.id ? bookMetaDraft.scanDepth : String(selected.scanDepth)}
                  onChange={(event) => {
                    const value = event.target.value;
                    setBookMetaDraft((prev) => ({
                      id: selected.id,
                      name: prev?.id === selected.id ? prev.name : selected.name,
                      description: prev?.id === selected.id ? prev.description : selected.description,
                      scanDepth: value,
                      tokenBudget: prev?.id === selected.id ? prev.tokenBudget : String(selected.tokenBudget),
                    }));
                  }}
                  onBlur={() => flushBookMetaDraft()}
                  className="mt-1 w-full rounded-xl border border-pink-100 bg-slate-50/60 p-2 text-xs text-slate-800 outline-none focus:border-pink-300 focus:bg-white"
                />
              </label>
              <label className="text-[9px] font-bold text-slate-500">
                单书 Token 预算
                <input
                  type="number"
                  min="128"
                  max="8192"
                  value={bookMetaDraft?.id === selected.id ? bookMetaDraft.tokenBudget : String(selected.tokenBudget)}
                  onChange={(event) => {
                    const value = event.target.value;
                    setBookMetaDraft((prev) => ({
                      id: selected.id,
                      name: prev?.id === selected.id ? prev.name : selected.name,
                      description: prev?.id === selected.id ? prev.description : selected.description,
                      scanDepth: prev?.id === selected.id ? prev.scanDepth : String(selected.scanDepth),
                      tokenBudget: value,
                    }));
                  }}
                  onBlur={() => flushBookMetaDraft()}
                  className="mt-1 w-full rounded-xl border border-pink-100 bg-slate-50/60 p-2 text-xs text-slate-800 outline-none focus:border-pink-300 focus:bg-white"
                />
              </label>
            </div>
            <label className="flex items-center gap-1.5 text-[10px] font-bold text-slate-600">
              <input
                type="checkbox"
                checked={selected.recursiveScan === true}
                onChange={(event) => updateSelected({ recursiveScan: event.target.checked })}
                className="accent-pink-500 rounded"
              />
              启用递归扫描（A 条目命中后，其正文继续触发 B 条目，最多 3 层）
            </label>
            <label className="block text-[9px] font-bold text-slate-500">
              多书合并插入策略（insertion_strategy）
              <select
                value={selected.insertionStrategy || 'even'}
                onChange={(event) => updateSelected({ insertionStrategy: event.target.value as TavernWorldbookInsertionStrategy })}
                className="mt-1 w-full rounded-xl border border-pink-100 bg-slate-50/60 p-2 text-xs text-slate-800 outline-none focus:border-pink-300 focus:bg-white"
              >
                <option value="even">均衡按 Order 排序（默认 even）</option>
                <option value="character_first">角色内置书优先（character_first）</option>
                <option value="global_first">全局世界书优先（global_first）</option>
              </select>
            </label>
            <div className="grid grid-cols-2 gap-2">
              <label className="text-[9px] font-bold text-slate-500">
                最低命中兜底 (minActivations)
                <input
                  type="number"
                  min={0}
                  max={20}
                  value={selected.minActivations ?? 0}
                  onChange={(event) => updateSelected({ minActivations: Math.max(0, Math.min(20, Math.round(Number(event.target.value) || 0))) || undefined })}
                  className="mt-1 w-full rounded-xl border border-pink-100 bg-slate-50/60 p-2 text-xs text-slate-800 outline-none focus:border-pink-300 focus:bg-white"
                />
              </label>
              <label className="text-[9px] font-bold text-slate-500">
                兜底最大回溯深度 (depthMax)
                <input
                  type="number"
                  min={0}
                  max={100}
                  value={selected.minActivationsDepthMax ?? 0}
                  onChange={(event) => updateSelected({ minActivationsDepthMax: Math.max(0, Math.min(100, Math.round(Number(event.target.value) || 0))) || undefined })}
                  className="mt-1 w-full rounded-xl border border-pink-100 bg-slate-50/60 p-2 text-xs text-slate-800 outline-none focus:border-pink-300 focus:bg-white"
                />
              </label>
            </div>
            <div className="space-y-1.5 rounded-xl border border-pink-100/80 bg-pink-50/25 p-2.5">
              <div className="flex items-center justify-between">
                <span className="text-[9.5px] font-bold text-slate-600">生效范围（{selected.boundCardIds?.length ? `仅绑定 ${selected.boundCardIds.length} 张卡` : '全局生效'}）</span>
                {selected.boundCardIds && selected.boundCardIds.length > 0 && (
                  <button
                    type="button"
                    onClick={() => updateSelected({ boundCardIds: undefined }, '已恢复全局生效')}
                    className="text-[9px] font-bold text-pink-600 hover:underline"
                  >
                    改为全局
                  </button>
                )}
              </div>
              <div className="flex flex-wrap gap-1 max-h-24 overflow-y-auto">
                {availableCards.map((card) => {
                  const bound = Boolean(selected.boundCardIds?.includes(card.id));
                  return (
                    <button
                      key={card.id}
                      type="button"
                      onClick={() => {
                        const current = selected.boundCardIds || [];
                        const next = bound ? current.filter((id) => id !== card.id) : [...current, card.id];
                        updateSelected({ boundCardIds: next.length > 0 ? next : undefined });
                      }}
                      className={`rounded-lg border px-2 py-0.5 text-[9px] font-bold transition ${
                        bound
                          ? 'border-pink-400 bg-pink-500 text-white'
                          : 'border-pink-100 bg-white text-slate-600 hover:border-pink-200'
                      }`}
                    >
                      {card.name}
                    </button>
                  );
                })}
              </div>
            </div>
            <div className="grid grid-cols-3 gap-2">
              <button
                type="button"
                onClick={() => void exportBook()}
                className="flex items-center justify-center gap-1 rounded-xl border border-pink-100 bg-pink-50/70 py-2 text-[9px] font-bold text-pink-700 transition hover:bg-pink-100 active:scale-95"
              >
                <Download className="h-3.5 w-3.5" />导出当前
              </button>
              <button
                type="button"
                onClick={() => void exportAllBooks()}
                className="flex items-center justify-center gap-1 rounded-xl border border-sky-100 bg-sky-50/70 py-2 text-[9px] font-bold text-sky-700 transition hover:bg-sky-100 active:scale-95"
              >
                <Download className="h-3.5 w-3.5" />导出全部
              </button>
              <button
                type="button"
                onClick={() => void removeBook()}
                className="flex items-center justify-center gap-1 rounded-xl border border-rose-100 bg-rose-50/80 py-2 text-[9px] font-bold text-rose-600 transition hover:bg-rose-100 active:scale-95"
              >
                <Trash2 className="h-3.5 w-3.5" />删除
              </button>
            </div>
          </section>

          <section className="rounded-2xl border border-sky-100 bg-gradient-to-br from-sky-50/60 via-white to-sky-50/40 p-4 shadow-xs backdrop-blur-md">
            <div className="flex items-center gap-1.5 text-xs font-black text-sky-900">
              <FlaskConical className="h-4 w-4 text-sky-500" />命中试运行
            </div>
            <div className="mt-1 flex items-center justify-between gap-2">
              <p className="text-[9px] text-sky-600/80">输入模拟对话，演练蓝灯/绿灯/递归/预算截断与自动化触发（Dry-Run）。</p>
              <div className="flex shrink-0 gap-1">
                {(['current', 'all'] as const).map((sc) => (
                  <button
                    key={sc}
                    type="button"
                    onClick={() => setPreviewScope(sc)}
                    className={`rounded-lg px-2 py-0.5 text-[8.5px] font-bold transition ${
                      previewScope === sc ? 'bg-sky-600 text-white' : 'bg-white text-sky-700 border border-sky-200'
                    }`}
                  >
                    {sc === 'current' ? '仅当前书' : '全部启用书'}
                  </button>
                ))}
              </div>
            </div>
            <textarea
              value={previewText}
              onChange={(event) => setPreviewText(event.target.value)}
              rows={2}
              placeholder="例如：我们来到王都的北门……"
              className="mt-2 w-full rounded-xl border border-sky-100 bg-white/90 p-2.5 text-[10px] text-slate-700 outline-none focus:border-sky-300"
            />
            {previewText.trim() && dryRunResult && (
              <div className="mt-2 space-y-2 rounded-xl border border-sky-100/60 bg-white/90 p-2.5 text-[9px] leading-relaxed text-slate-700 shadow-xs">
                {matches.length ? (
                  <>
                    <div className="flex flex-wrap items-center justify-between gap-1 font-bold text-sky-800">
                      <span>命中 {matches.length} 条（≈ {Math.ceil(previewContext.length / 2.2)} tok）</span>
                      {dryRunResult.automationIds.length > 0 && (
                        <span className="rounded bg-violet-100 px-1.5 py-0.5 text-[8.5px] text-violet-700">
                          ⚡ 触发脚本：{dryRunResult.automationIds.join(', ')}
                        </span>
                      )}
                    </div>
                    <div className="flex flex-wrap gap-1">
                      {matches.map((match) => (
                        <span
                          key={`${match.bookId}_${match.entry.id}`}
                          className={`rounded-full px-2 py-0.5 text-[8.5px] font-bold ${
                            match.entry.constant
                              ? 'bg-sky-100 text-sky-800'
                              : 'bg-emerald-100 text-emerald-800'
                          }`}
                        >
                          {match.entry.constant ? '🔵 ' : '🟢 '}
                          {match.entry.name || match.entry.keywords[0]}
                          {match.entry.position === 'in_chat' ? ` (@D${match.entry.depth ?? 0})` : ''}
                          {match.entry.position === 'outlet' && match.entry.outletName ? ` ({{outlet::${match.entry.outletName}}})` : ''}
                        </span>
                      ))}
                    </div>
                    {dryRunResult.droppedMatches.length > 0 && (
                      <div className="rounded-lg bg-amber-50 px-2 py-1 text-[8.5px] font-bold text-amber-800">
                        ⚠️ 预算裁掉 {dryRunResult.droppedMatches.length} 条：{dryRunResult.droppedMatches.map((d) => d.entryName).join('、')}
                      </div>
                    )}
                    <pre className="mt-1 max-h-36 overflow-auto whitespace-pre-wrap border-t border-sky-100 pt-2 font-sans text-[9px] text-slate-600">{previewContext}</pre>
                  </>
                ) : (
                  '没有命中条目。'
                )}
              </div>
            )}
          </section>

          <section className="space-y-2.5">
            <div className="flex items-center justify-between px-1">
              <h4 className="text-xs font-black text-slate-800">
                剧情条目 ({filteredSelectedEntries.length}{entryQuery.trim() || entryFilter !== 'all' ? `/${selected.entries.length}` : ''})
              </h4>
              <button
                type="button"
                onClick={() => openEntry()}
                className="flex items-center gap-1 rounded-xl bg-gradient-to-r from-pink-500 to-rose-500 px-3 py-2 text-[9px] font-bold text-white shadow-sm shadow-pink-500/20 transition active:scale-95"
              >
                <Plus className="h-3.5 w-3.5" />新增条目
              </button>
            </div>
            {selected.entries.length > 0 && (
              <div className="space-y-1.5">
                {selected.entries.length > 4 && (
                  <div className="relative">
                    <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                    <input
                      value={entryQuery}
                      onChange={(event) => setEntryQuery(event.target.value)}
                      placeholder={`在 ${selected.entries.length} 条设定中搜索名称、关键词或正文…`}
                      className="w-full rounded-xl border border-pink-100 bg-white/95 py-2 pl-8 pr-8 text-[10.5px] text-slate-700 outline-none focus:border-pink-300"
                    />
                    {entryQuery && (
                      <button
                        type="button"
                        onClick={() => setEntryQuery('')}
                        aria-label="清空搜索"
                        className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
                      >
                        <X className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                )}
                <div className="flex flex-wrap items-center justify-between gap-1.5 rounded-xl border border-pink-100/80 bg-white/80 px-2.5 py-1.5">
                  <div className="flex flex-wrap items-center gap-1">
                    {([
                      ['all', '全部'],
                      ['enabled', '已启用'],
                      ['disabled', '已停用'],
                      ['constant', '蓝灯常驻'],
                      ['keyword', '绿灯触发'],
                    ] as const).map(([key, label]) => (
                      <button
                        key={key}
                        type="button"
                        onClick={() => setEntryFilter(key)}
                        className={`rounded-lg px-2 py-0.5 text-[9px] font-bold transition ${
                          entryFilter === key
                            ? 'bg-pink-500 text-white'
                            : 'bg-pink-50/70 text-slate-600 hover:bg-pink-100/70'
                        }`}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                  <div className="flex items-center gap-1.5">
                    <select
                      aria-label="条目排序"
                      value={entrySort}
                      onChange={(event) => setEntrySort(event.target.value as 'order' | 'priority' | 'priority_asc' | 'name' | 'tokens_desc' | 'trigger')}
                      className="rounded-lg border border-pink-100 bg-white px-1.5 py-0.5 text-[9px] font-bold text-slate-600 outline-none"
                    >
                      <option value="order">默认顺序</option>
                      <option value="priority">按优先级降序</option>
                      <option value="priority_asc">按优先级升序</option>
                      <option value="name">按名称排序</option>
                      <option value="tokens_desc">按字数/Token 降序</option>
                      <option value="trigger">按触发策略（蓝灯→向量→绿灯）</option>
                    </select>
                    <button
                      type="button"
                      disabled={filteredSelectedEntries.length === 0}
                      onClick={() => handleBulkToggleFilteredEntries(true)}
                      className="rounded-lg border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-[9px] font-bold text-emerald-700 hover:bg-emerald-100 disabled:opacity-40"
                    >
                      批量启用
                    </button>
                    <button
                      type="button"
                      disabled={filteredSelectedEntries.length === 0}
                      onClick={() => handleBulkToggleFilteredEntries(false)}
                      className="rounded-lg border border-slate-200 bg-slate-50 px-2 py-0.5 text-[9px] font-bold text-slate-600 hover:bg-slate-100 disabled:opacity-40"
                    >
                      批量停用
                    </button>
                    <button
                      type="button"
                      onClick={() => setShowBatchReplace((v) => !v)}
                      className={`rounded-lg border px-2 py-0.5 text-[9px] font-bold transition ${
                        showBatchReplace
                          ? 'border-violet-400 bg-violet-500 text-white'
                          : 'border-violet-200 bg-violet-50 text-violet-700 hover:bg-violet-100'
                      }`}
                    >
                      批量替换
                    </button>
                    <button
                      type="button"
                      disabled={selected.entries.length === 0}
                      onClick={() => setShowBatchProps((v) => !v)}
                      className={`rounded-lg border px-2 py-0.5 text-[9px] font-bold transition disabled:opacity-40 ${
                        showBatchProps
                          ? 'border-sky-500 bg-sky-600 text-white'
                          : 'border-sky-200 bg-sky-50 text-sky-700 hover:bg-sky-100'
                      }`}
                    >
                      ⚙️ 批量属性{selectedEntryIds.size > 0 ? ` (${selectedEntryIds.size})` : ''}
                    </button>
                    <button
                      type="button"
                      onClick={() => setShowSimulator((v) => !v)}
                      className={`rounded-lg border px-2 py-0.5 text-[9px] font-bold transition ${
                        showSimulator
                          ? 'border-emerald-500 bg-emerald-600 text-white'
                          : 'border-emerald-200 bg-emerald-50 text-emerald-700 hover:bg-emerald-100'
                      }`}
                    >
                      🧪 触发测试
                    </button>
                    <button
                      type="button"
                      disabled={selected.entries.length === 0}
                      onClick={() => setShowOrderReindex((v) => !v)}
                      className={`rounded-lg border px-2 py-0.5 text-[9px] font-bold transition disabled:opacity-40 ${
                        showOrderReindex
                          ? 'border-indigo-500 bg-indigo-600 text-white'
                          : 'border-indigo-200 bg-indigo-50 text-indigo-700 hover:bg-indigo-100'
                      }`}
                    >
                      📐 重排 Order
                    </button>
                    <button
                      type="button"
                      disabled={selected.entries.length === 0}
                      onClick={() => setShowRelationGraph((v) => !v)}
                      className={`rounded-lg border px-2 py-0.5 text-[9px] font-bold transition disabled:opacity-40 ${
                        showRelationGraph
                          ? 'border-pink-500 bg-pink-600 text-white'
                          : 'border-pink-200 bg-pink-50 text-pink-700 hover:bg-pink-100'
                      }`}
                    >
                      🕸️ 关联图谱
                    </button>
                    <button
                      type="button"
                      disabled={selected.entries.length === 0}
                      onClick={() => setShowHealthAudit((v) => !v)}
                      className={`rounded-lg border px-2 py-0.5 text-[9px] font-bold transition disabled:opacity-40 ${
                        showHealthAudit
                          ? 'border-amber-500 bg-amber-600 text-white'
                          : 'border-amber-200 bg-amber-50 text-amber-800 hover:bg-amber-100'
                      }`}
                    >
                      🩺 体检 ({auditWorldbookHealth(selected).score}分)
                    </button>
                    <button
                      type="button"
                      disabled={selected.entries.length < 2}
                      onClick={() => setShowDedupePanel((v) => !v)}
                      className={`rounded-lg border px-2 py-0.5 text-[9px] font-bold transition disabled:opacity-40 ${
                        showDedupePanel
                          ? 'border-teal-500 bg-teal-600 text-white'
                          : 'border-teal-200 bg-teal-50 text-teal-800 hover:bg-teal-100'
                      }`}
                    >
                      🧹 重复合并
                    </button>
                    <input
                      ref={mdCsvFileRef}
                      type="file"
                      accept=".md,.markdown,.csv,.txt,text/markdown,text/csv,text/plain"
                      className="hidden"
                      onChange={async (e) => {
                        const file = e.target.files?.[0];
                        e.target.value = '';
                        if (!file) return;
                        try {
                          if (file.size > 4_000_000) throw new Error('文件不能超过 4 MB');
                          const rawText = await file.text();
                          const baseName = file.name.replace(/\.(?:md|markdown|csv|txt)$/i, '').trim() || '批量导入世界书';
                          const res = parseMarkdownOrCsvToWorldbook(rawText, baseName);
                          if (res.entryCount === 0) throw new Error('未识别到有效的 Markdown 标题段落或 CSV 行');
                          if (books.length >= MAX_TAVERN_WORLDBOOKS) throw new Error(`世界书数量已达 ${MAX_TAVERN_WORLDBOOKS} 本上限`);
                          commit([res.book, ...books], `✨ 已从 ${res.format.toUpperCase()} 批量导入「${res.book.name}」（共 ${res.entryCount} 条词条）`);
                          setSelectedId(res.book.id);
                        } catch (err) {
                          setNotice(err instanceof Error ? err.message : 'MD/CSV 批量导入失败');
                        }
                      }}
                    />
                    <button
                      type="button"
                      onClick={() => mdCsvFileRef.current?.click()}
                      title="从 Obsidian/Notion Markdown 笔记或 CSV 表格一键生成世界书"
                      className="rounded-lg border border-sky-200 bg-sky-50 px-2 py-0.5 text-[9px] font-bold text-sky-700 hover:bg-sky-100"
                    >
                      📥 导入 MD/CSV
                    </button>
                    {selected.entries.length > 0 && (
                      <>
                        <button
                          type="button"
                          onClick={() => {
                            const md = exportWorldbookAsMarkdown(selected);
                            const blob = new Blob([md], { type: 'text/markdown;charset=utf-8' });
                            const url = URL.createObjectURL(blob);
                            const a = document.createElement('a');
                            a.href = url;
                            a.download = `${selected.name.replace(/[\\/:*?"<>|\s]+/g, '_').slice(0, 32)}.md`;
                            document.body.appendChild(a);
                            a.click();
                            a.remove();
                            window.setTimeout(() => URL.revokeObjectURL(url), 1000);
                          }}
                          className="rounded-lg border border-sky-200 bg-white px-2 py-0.5 text-[9px] font-bold text-sky-700 hover:bg-sky-50"
                        >
                          📤 导出 MD
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            const csv = exportWorldbookAsCsv(selected);
                            const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
                            const url = URL.createObjectURL(blob);
                            const a = document.createElement('a');
                            a.href = url;
                            a.download = `${selected.name.replace(/[\\/:*?"<>|\s]+/g, '_').slice(0, 32)}.csv`;
                            document.body.appendChild(a);
                            a.click();
                            a.remove();
                            window.setTimeout(() => URL.revokeObjectURL(url), 1000);
                          }}
                          className="rounded-lg border border-sky-200 bg-white px-2 py-0.5 text-[9px] font-bold text-sky-700 hover:bg-sky-50"
                        >
                          📤 CSV
                        </button>
                      </>
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        const cur = loadTavernVectorConfig();
                        const nextEnabled = !wiVectorEnabled;
                        const saved = saveTavernVectorConfig({ ...cur, worldInfoEnabled: nextEnabled });
                        setWiVectorEnabled(saved.worldInfoEnabled === true);
                        setWiVectorForAll(saved.worldInfoForAll === true);
                        setNotice(nextEnabled
                          ? `🧠 已开启世界书稠密向量语义触发（可在「扩展→向量记忆」调整阈值/全局兜底与一键预索引）`
                          : '已关闭世界书稠密向量语义触发（已标记词条仍保留本地词法余弦回退）');
                      }}
                      className={`rounded-lg border px-2 py-0.5 text-[9px] font-bold transition ${
                        wiVectorEnabled
                          ? 'border-violet-400 bg-violet-600 text-white shadow-xs'
                          : 'border-violet-200 bg-violet-50/70 text-violet-700 hover:bg-violet-100'
                      }`}
                      title="切换 ST 1.19 世界书稠密向量语义触发（无需命中字面关键词也能按语义相似度召回条目）"
                    >
                      🧠 向量触发:{wiVectorEnabled ? (wiVectorForAll ? '全局开' : '已开') : '关'}
                      {(() => {
                        const vecCnt = selected.entries.filter((e) => e.enabled && e.vectorized).length;
                        return vecCnt > 0 ? ` (${vecCnt})` : '';
                      })()}
                    </button>
                    {filteredSelectedEntries.length > 0 && filteredSelectedEntries.length < selected.entries.length && (
                      <button
                        type="button"
                        onClick={() => {
                          const json = exportFilteredWorldbookSubset(selected, filteredSelectedEntries.map((e) => e.id));
                          const blob = new Blob([json], { type: 'application/json;charset=utf-8' });
                          const url = URL.createObjectURL(blob);
                          const a = document.createElement('a');
                          a.href = url;
                          a.download = `${selected.name.replace(/[\\/:*?"<>|\s]+/g, '_').slice(0, 32)}_subset_${filteredSelectedEntries.length}.json`;
                          document.body.appendChild(a);
                          a.click();
                          a.remove();
                          window.setTimeout(() => URL.revokeObjectURL(url), 1000);
                        }}
                        className="rounded-lg border border-cyan-200 bg-cyan-50 px-2 py-0.5 text-[9px] font-bold text-cyan-700 hover:bg-cyan-100"
                      >
                        📤 导出筛选子集 ({filteredSelectedEntries.length})
                      </button>
                    )}
                  </div>
                </div>
                {showDedupePanel && (() => {
                  const pairs: WorldbookDuplicatePair[] = findWorldbookDuplicatePairs(selected);
                  const reasonLabel = (r: WorldbookDuplicatePair['reason']) =>
                    r === 'same_content' ? '正文重复' : r === 'same_name' ? '同名条目' : '关键词高重叠';
                  const applyMerge = (targetPairs: readonly WorldbookDuplicatePair[]) => {
                    const { nextBook, mergedCount, undoBook } = mergeWorldbookDuplicatePairs(selected, targetPairs);
                    if (mergedCount <= 0) return;
                    setDedupeUndoBook(undoBook);
                    commit(
                      books.map((b) => (b.id === selected.id ? nextBook : b)),
                      `🧹 已无损合并 ${mergedCount} 对重复词条（已保留并集关键词与非重复正文，支持撤销）`,
                    );
                  };
                  return (
                    <div className="space-y-2 rounded-2xl border border-teal-200 bg-teal-50/50 p-3 text-[10px]">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <div className="text-[11px] font-black text-teal-900">🧹 重复/相似词条自动合并器</div>
                          <div className="text-[9px] text-teal-700/80">检测同名、同正文或关键词重叠度 ≥ 70% 的词条，合并时取触发词并集并保留不重复设定。</div>
                        </div>
                        <div className="flex items-center gap-1.5">
                          {dedupeUndoBook && dedupeUndoBook.id === selected.id && (
                            <button
                              type="button"
                              onClick={() => {
                                commit(
                                  books.map((b) => (b.id === dedupeUndoBook.id ? dedupeUndoBook : b)),
                                  '↩️ 已撤销上次世界书重复词条合并',
                                );
                                setDedupeUndoBook(null);
                              }}
                              className="rounded-lg border border-amber-300 bg-amber-50 px-2 py-1 text-[9.5px] font-bold text-amber-800 hover:bg-amber-100"
                            >
                              ↩️ 撤销上次合并
                            </button>
                          )}
                          {pairs.length > 0 && (
                            <button
                              type="button"
                              onClick={() => applyMerge(pairs)}
                              className="rounded-lg bg-teal-600 px-2.5 py-1 text-[9.5px] font-black text-white shadow-xs hover:bg-teal-700 active:scale-95"
                            >
                              一键合并全部 ({pairs.length} 对)
                            </button>
                          )}
                        </div>
                      </div>
                      {pairs.length === 0 ? (
                        <div className="rounded-xl border border-teal-200/70 bg-white/90 px-3 py-2 text-[9.5px] font-bold text-teal-700">
                          ✅ 当前世界书未检测到同名、同正文或高重叠重复词条！
                        </div>
                      ) : (
                        <div className="max-h-48 space-y-1.5 overflow-y-auto pr-0.5">
                          {pairs.map((p) => (
                            <div
                              key={`${p.primaryId}_${p.duplicateId}`}
                              className="flex items-center justify-between gap-2 rounded-xl border border-teal-200/80 bg-white px-2.5 py-1.5"
                            >
                              <div className="min-w-0">
                                <div className="truncate font-bold text-slate-800">
                                  保留「{p.primaryLabel}」 ← 合并「{p.duplicateLabel}」
                                </div>
                                <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[8.5px] text-slate-500">
                                  <span className="rounded bg-teal-100 px-1.5 py-0.5 font-bold text-teal-800">{reasonLabel(p.reason)}</span>
                                  <span>相似度 {Math.round(p.similarity * 100)}%</span>
                                  <span>合并后触发词 {p.mergedKeywordCount} 个</span>
                                </div>
                              </div>
                              <button
                                type="button"
                                onClick={() => applyMerge([p])}
                                className="shrink-0 rounded-lg border border-teal-300 bg-teal-50 px-2 py-1 text-[9px] font-black text-teal-800 hover:bg-teal-100"
                              >
                                合并
                              </button>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  );
                })()}
                {entryFolders.length > 0 && (
                  <div className="flex flex-wrap items-center gap-1 pt-0.5">
                    <span className="text-[9px] font-bold text-slate-400">📁 分类：</span>
                    <button
                      type="button"
                      onClick={() => setSelectedFolder('')}
                      className={`rounded-lg px-2 py-0.5 text-[9px] font-bold transition ${
                        !selectedFolder ? 'bg-indigo-600 text-white' : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                      }`}
                    >
                      全部
                    </button>
                    {entryFolders.map((folder) => (
                      <button
                        key={folder.name}
                        type="button"
                        onClick={() => setSelectedFolder(selectedFolder === folder.name ? '' : folder.name)}
                        className={`rounded-lg px-2 py-0.5 text-[9px] font-bold transition ${
                          selectedFolder === folder.name ? 'bg-indigo-600 text-white' : 'bg-indigo-50 text-indigo-700 hover:bg-indigo-100'
                        }`}
                      >
                        {folder.name} ({folder.count})
                      </button>
                    ))}
                    {selectedFolder && (
                      <>
                        <button
                          type="button"
                          onClick={() => {
                            const updatedEntries = selected.entries.map((e) => (
                              getWorldbookEntryFolderName(e) === selectedFolder ? { ...e, enabled: true } : e
                            ));
                            updateSelected({ entries: updatedEntries }, `✅ 已一键启用分类「${selectedFolder}」全部词条`);
                          }}
                          className="rounded-lg border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-[8.5px] font-bold text-emerald-700 hover:bg-emerald-100"
                        >
                          ✓ 启用本夹
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            const updatedEntries = selected.entries.map((e) => (
                              getWorldbookEntryFolderName(e) === selectedFolder ? { ...e, enabled: false } : e
                            ));
                            updateSelected({ entries: updatedEntries }, `⏸️ 已一键停用分类「${selectedFolder}」全部词条`);
                          }}
                          className="rounded-lg border border-slate-200 bg-white px-2 py-0.5 text-[8.5px] font-bold text-slate-600 hover:bg-slate-100"
                        >
                          ✕ 停用本夹
                        </button>
                      </>
                    )}
                  </div>
                )}
                {showHealthAudit && (() => {
                  const health = auditWorldbookHealth(selected);
                  return (
                    <div className="space-y-1.5 rounded-xl border border-amber-200 bg-amber-50/50 p-2.5 text-[9.5px]">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="font-black text-amber-900">🩺 世界书健康体检 · {health.score} / 100 分</span>
                        <span className="font-mono text-[9px] font-bold text-amber-700">
                          蓝灯常驻 ~{health.constantTokens}t · 绿灯触发 ~{health.keywordTokens}t
                        </span>
                      </div>
                      {health.issues.length === 0 ? (
                        <p className="font-bold text-emerald-700">✓ 所有启用词条结构健康，无缺词、空正文或常驻过重问题。</p>
                      ) : (
                        <ul className="space-y-1">
                          {health.issues.map((issue, i) => (
                            <li
                              key={i}
                              className={`rounded-lg px-2 py-1 ${
                                issue.level === 'error'
                                  ? 'bg-rose-50 text-rose-700 font-bold'
                                  : issue.level === 'warn'
                                    ? 'bg-white text-amber-800'
                                    : 'bg-white text-slate-600'
                              }`}
                            >
                              {issue.level === 'error' ? '❌ ' : issue.level === 'warn' ? '⚠️ ' : '💡 '}
                              {issue.message}
                            </li>
                          ))}
                        </ul>
                      )}
                    </div>
                  );
                })()}
                {showRelationGraph && (() => {
                  const graph = analyzeWorldbookRelationGraph(selected);
                  return (
                    <div className="space-y-2 rounded-xl border border-pink-200 bg-pink-50/45 p-2.5 text-[9.5px]">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="font-black text-pink-900">🕸️ 递归触发关联图谱（ST Lorebook Studio）</span>
                        <span className="font-mono text-[9px] font-bold text-pink-700">
                          引用链 {graph.edges.length} 条 · 循环 {graph.cycles.length} 组 · 孤立 {graph.orphanNames.length} 条
                        </span>
                      </div>
                      {graph.cycles.length > 0 && (
                        <div className="rounded-lg border border-amber-200 bg-amber-50 px-2 py-1 text-amber-800">
                          ⚠️ 检测到双向循环引用：{graph.cycles.map((c) => `${c.aName} ⇄ ${c.bName}`).join('、')}
                        </div>
                      )}
                      {graph.hubEntries.length > 0 && (
                        <div className="flex flex-wrap items-center gap-1">
                          <span className="font-bold text-slate-600">核心枢纽词条：</span>
                          {graph.hubEntries.slice(0, 5).map((h) => (
                            <span key={h.entryId} className="rounded-md bg-white px-1.5 py-0.5 font-bold text-pink-700 border border-pink-200">
                              {h.name} (触发 {h.outDegree})
                            </span>
                          ))}
                        </div>
                      )}
                      {graph.edges.length === 0 ? (
                        <p className="text-slate-500">当前启用词条之间暂无关键词递归引用关系。</p>
                      ) : (
                        <div className="max-h-32 space-y-1 overflow-y-auto">
                          {graph.edges.slice(0, 16).map((edge, i) => (
                            <div key={`${edge.fromEntryId}_${edge.toEntryId}_${i}`} className="flex items-center gap-1.5 rounded-lg bg-white px-2 py-1 text-[9px]">
                              <span className="font-bold text-slate-800">{edge.fromName}</span>
                              <span className="rounded bg-pink-100 px-1 text-[8px] font-mono text-pink-700">──[{edge.matchedKeyword}]──▶</span>
                              <span className="font-bold text-indigo-700">{edge.toName}</span>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  );
                })()}
                {showOrderReindex && (
                  <div className="space-y-2 rounded-xl border border-indigo-200 bg-indigo-50/50 p-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[10px] font-black text-indigo-900">📐 批量重排 Order（ST 1.19 Apply Current Sorting）</span>
                      <span className="text-[9px] font-bold text-indigo-600">
                        共 {selected.entries.length} 条
                        {(() => {
                          const impact = collectWorldbookRenameImpact(selected, availableCards);
                          return impact.boundCardNames.length > 0
                            ? ` · 绑定 ${impact.boundCardNames.length} 张卡`
                            : '';
                        })()}
                      </span>
                    </div>
                    <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-4">
                      <label className="text-[9px] font-bold text-slate-600">
                        排序基准
                        <select
                          value={reindexSortBy}
                          onChange={(e) => setReindexSortBy(e.target.value as 'current' | 'view' | 'name' | 'priority' | 'order')}
                          className="mt-0.5 w-full rounded-lg border border-indigo-200 bg-white px-2 py-1 text-[10px] text-slate-800"
                        >
                          <option value="view">按当前 6 维视图排序 (ST 1.19)</option>
                          <option value="current">保持原始存储顺序</option>
                          <option value="name">按词条名</option>
                          <option value="priority">按优先级</option>
                          <option value="order">按旧 Order</option>
                        </select>
                      </label>
                      <label className="text-[9px] font-bold text-slate-600">
                        方向
                        <select
                          value={reindexDirection}
                          onChange={(e) => setReindexDirection(e.target.value as 'asc' | 'desc')}
                          className="mt-0.5 w-full rounded-lg border border-indigo-200 bg-white px-2 py-1 text-[10px] text-slate-800"
                        >
                          <option value="asc">递增 (Asc)</option>
                          <option value="desc">递减 (Desc)</option>
                        </select>
                      </label>
                      <label className="text-[9px] font-bold text-slate-600">
                        起始值 (Start)
                        <input
                          type="number"
                          min={0}
                          max={99999}
                          value={reindexStart}
                          onChange={(e) => setReindexStart(Math.max(0, Number(e.target.value) || 0))}
                          className="mt-0.5 w-full rounded-lg border border-indigo-200 bg-white px-2 py-1 font-mono text-[10px] text-slate-800"
                        />
                      </label>
                      <label className="text-[9px] font-bold text-slate-600">
                        步长 (Step)
                        <input
                          type="number"
                          min={1}
                          max={1000}
                          value={reindexStep}
                          onChange={(e) => setReindexStep(Math.max(1, Number(e.target.value) || 1))}
                          className="mt-0.5 w-full rounded-lg border border-indigo-200 bg-white px-2 py-1 font-mono text-[10px] text-slate-800"
                        />
                      </label>
                    </div>
                    {(() => {
                      const previewRes = reindexSortBy === 'view'
                        ? applyWorldbookDisplayOrderToEntries(
                            selected.entries,
                            filteredSelectedEntries.map((e) => e.id),
                            { start: reindexStart, step: reindexStep, direction: reindexDirection },
                          )
                        : null;
                      return (
                        <>
                          {previewRes && previewRes.preview.length > 0 && (
                            <div className="rounded-lg border border-indigo-100 bg-white/80 px-2 py-1 text-[8.5px] font-mono text-slate-600 space-y-0.5">
                              {previewRes.preview.slice(0, 3).map((p) => (
                                <div key={p.id} className="flex items-center justify-between gap-2 truncate">
                                  <span className="truncate">{p.name}</span>
                                  <span className="shrink-0 text-indigo-700">{p.oldOrder} → {p.newOrder}</span>
                                </div>
                              ))}
                            </div>
                          )}
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-[9px] text-slate-500">
                              预览范围：{reindexStart} → {reindexStart + Math.max(0, selected.entries.length - 1) * reindexStep}（{reindexDirection === 'asc' ? '升序' : '降序'}）
                            </span>
                            <button
                              type="button"
                              onClick={() => {
                                if (reindexSortBy === 'view') {
                                  const res = applyWorldbookDisplayOrderToEntries(
                                    selected.entries,
                                    filteredSelectedEntries.map((e) => e.id),
                                    { start: reindexStart, step: reindexStep, direction: reindexDirection },
                                  );
                                  updateSelected(
                                    { entries: res.entries },
                                    `已按当前视图排序（${res.start} 起步 / 步长 ${res.step} / ${res.direction === 'asc' ? '递增' : '递减'}）持久化写入 ${res.entries.length} 条 Order`,
                                  );
                                } else {
                                  const res = applyWorldbookEntryOrderReindex(selected.entries, {
                                    start: reindexStart,
                                    step: reindexStep,
                                    direction: reindexDirection,
                                    sortBy: reindexSortBy,
                                  });
                                  updateSelected(
                                    { entries: res.entries },
                                    `已按 ${res.start} 起步、步长 ${res.step}（${res.direction === 'asc' ? '递增' : '递减'}）重排 ${res.entries.length} 条 Order`,
                                  );
                                }
                                setShowOrderReindex(false);
                              }}
                              className="rounded-lg bg-indigo-600 px-3 py-1 text-[10px] font-black text-white hover:bg-indigo-700"
                            >
                              立即重排应用
                            </button>
                          </div>
                        </>
                      );
                    })()}
                  </div>
                )}
                {showSimulator && (() => {
                  const report = simulateTavernWorldbooks([selected], simSampleText);
                  return (
                    <div className="space-y-2 rounded-xl border border-emerald-200 bg-emerald-50/50 p-2.5">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[10px] font-black text-emerald-900">世界书实时触发模拟器（只读演练，不污染对话冷却）</span>
                        <span className="font-mono text-[9px] font-bold text-emerald-700">
                          命中 {report.injected.length} 条 · ~{report.totalEstimatedTokens} tok
                        </span>
                      </div>
                      <textarea
                        rows={2}
                        value={simSampleText}
                        onChange={(e) => setSimSampleText(e.target.value)}
                        placeholder="输入一段模拟聊天文本（空行分隔多轮），立即预览哪些词条会被命中及原因…"
                        className="w-full rounded-lg border border-emerald-200 bg-white px-2.5 py-1.5 text-[10px] text-slate-800 outline-none focus:border-emerald-400"
                      />
                      {report.injected.length === 0 ? (
                        <p className="text-[9.5px] text-slate-500">当前文本未命中任何词条（扫描了 {report.totalEnabledEntries} 条已启用词条）。</p>
                      ) : (
                        <div className="max-h-40 space-y-1 overflow-y-auto">
                          {report.injected.map((hit) => (
                            <div key={`${hit.bookId}_${hit.entryId}`} className="rounded-lg border border-emerald-200/80 bg-white px-2 py-1.5 text-[9.5px]">
                              <div className="flex flex-wrap items-center justify-between gap-1">
                                <span className="font-black text-slate-800">{hit.entryName}</span>
                                <span className="flex items-center gap-1 font-mono text-[8.5px] text-emerald-700">
                                  <span className="rounded bg-emerald-100 px-1 py-0.5">{hit.constant ? '蓝灯常驻' : `词:${hit.matchedKeyword}`}</span>
                                  <span className="rounded bg-slate-100 px-1 py-0.5 text-slate-600">{hit.position}{hit.position === 'in_chat' ? `@D${hit.depth ?? 4}` : ''}</span>
                                  <span>~{hit.estimatedTokens}t</span>
                                </span>
                              </div>
                              <p className="mt-0.5 truncate text-[9px] text-slate-500">{hit.preview}</p>
                            </div>
                          ))}
                        </div>
                      )}
                      {report.dropped.length > 0 && (
                        <div className="rounded-lg border border-amber-200 bg-amber-50 px-2 py-1 text-[9px] text-amber-800">
                          ⚠️ {report.dropped.length} 条因预算上限未注入：{report.dropped.map((d) => `${d.entryName}(${d.reason})`).join('、')}
                        </div>
                      )}
                    </div>
                  );
                })()}
                {showBatchReplace && (() => {
                  const replaceFields = {
                    name: batchReplaceScope === 'all' || batchReplaceScope === 'name',
                    keywords: batchReplaceScope === 'all' || batchReplaceScope === 'keywords',
                    content: batchReplaceScope === 'all' || batchReplaceScope === 'content',
                  };
                  const replaceOpts = {
                    find: batchFindText,
                    replace: batchReplaceText,
                    useRegex: batchReplaceRegex,
                    caseSensitive: batchReplaceCase,
                    fields: replaceFields,
                    ...(batchReplaceBookScope === 'current' ? { bookIds: [selected.id] } : {}),
                    ...(batchReplaceBookScope === 'enabled' ? { enabledBooksOnly: true } : {}),
                  };
                  const preview = batchFindText ? previewWorldbookBulkReplace(books, replaceOpts) : null;
                  return (
                    <div className="space-y-2 rounded-xl border border-violet-200 bg-violet-50/50 p-2.5">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="text-[10px] font-black text-violet-900">
                          🔍 跨书批量查找替换（{batchReplaceBookScope === 'current' ? `当前书 ${selected.entries.length} 条` : batchReplaceBookScope === 'enabled' ? '全部已启用世界书' : `全部 ${books.length} 本世界书`}）
                        </span>
                        <div className="flex items-center gap-1.5">
                          {batchReplaceUndoBooks && (
                            <button
                              type="button"
                              onClick={() => {
                                commit(batchReplaceUndoBooks, '↩️ 已撤销上次世界书批量替换');
                                setBatchReplaceUndoBooks(null);
                              }}
                              className="rounded-lg border border-amber-300 bg-amber-50 px-2 py-0.5 text-[9.5px] font-bold text-amber-800 hover:bg-amber-100"
                            >
                              ↩️ 撤销上次替换
                            </button>
                          )}
                          <button type="button" onClick={() => setShowBatchReplace(false)} className="text-slate-400 hover:text-slate-600" aria-label="关闭批量替换"><X className="h-3.5 w-3.5" /></button>
                        </div>
                      </div>
                      <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
                        <input
                          value={batchFindText}
                          onChange={(e) => setBatchFindText(e.target.value)}
                          placeholder="查找文本或正则…"
                          className="rounded-lg border border-violet-200 bg-white px-2.5 py-1.5 text-[10px] text-slate-800 outline-none focus:border-violet-400"
                        />
                        <input
                          value={batchReplaceText}
                          onChange={(e) => setBatchReplaceText(e.target.value)}
                          placeholder="替换为（支持正则 $1，留空即删除）…"
                          className="rounded-lg border border-violet-200 bg-white px-2.5 py-1.5 text-[10px] text-slate-800 outline-none focus:border-violet-400"
                        />
                      </div>
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-2 text-[9.5px] font-bold text-slate-600">
                          <select
                            aria-label="作用书目范围"
                            value={batchReplaceBookScope}
                            onChange={(e) => setBatchReplaceBookScope(e.target.value as 'current' | 'enabled' | 'all_books')}
                            className="rounded-lg border border-violet-200 bg-white px-1.5 py-1 text-[9.5px] text-slate-700 outline-none"
                          >
                            <option value="current">仅当前世界书</option>
                            <option value="enabled">全部已启用世界书</option>
                            <option value="all_books">全部世界书</option>
                          </select>
                          <select
                            aria-label="替换范围"
                            value={batchReplaceScope}
                            onChange={(e) => setBatchReplaceScope(e.target.value as 'all' | 'content' | 'keywords' | 'name')}
                            className="rounded-lg border border-violet-200 bg-white px-1.5 py-1 text-[9.5px] text-slate-700 outline-none"
                          >
                            <option value="all">全部字段</option>
                            <option value="content">仅正文</option>
                            <option value="keywords">仅关键词</option>
                            <option value="name">仅名称</option>
                          </select>
                          <label className="flex items-center gap-1 cursor-pointer">
                            <input type="checkbox" checked={batchReplaceCase} onChange={(e) => setBatchReplaceCase(e.target.checked)} className="accent-violet-500" />
                            区分大小写
                          </label>
                          <label className="flex items-center gap-1 cursor-pointer">
                            <input type="checkbox" checked={batchReplaceRegex} onChange={(e) => setBatchReplaceRegex(e.target.checked)} className="accent-violet-500" />
                            正则
                          </label>
                        </div>
                        <button
                          type="button"
                          disabled={!preview || !preview.ok || preview.totalHits === 0}
                          onClick={() => {
                            const applied = applyWorldbookBulkReplace(books, replaceOpts);
                            if (!applied.ok || applied.totalReplacements === 0) return;
                            setBatchReplaceUndoBooks(applied.undoSnapshot);
                            commit(applied.nextBooks, `已批量替换 ${applied.changedEntries} 条设定中的 ${applied.totalReplacements} 处匹配（可点撤销还原）`);
                            setBatchFindText('');
                            setBatchReplaceText('');
                          }}
                          className="rounded-lg bg-violet-600 px-3 py-1 text-[9.5px] font-black text-white shadow-xs hover:bg-violet-700 disabled:opacity-40"
                        >
                          执行替换{preview && preview.ok && preview.totalHits > 0 ? ` (${preview.totalHits} 处)` : ''}
                        </button>
                      </div>
                      {preview && !preview.ok && preview.error && (
                        <div className="text-[9.5px] font-bold text-rose-600">{preview.error}</div>
                      )}
                      {preview && preview.ok && batchFindText && (
                        <div className="space-y-1.5">
                          <div className="text-[9px] font-bold text-violet-700">
                            {preview.totalHits > 0
                              ? `预览：将影响 ${preview.matchedEntries} 条设定，共替换 ${preview.totalHits} 处。`
                              : '未在目标范围中找到匹配项。'}
                          </div>
                          {preview.previews.length > 0 && (
                            <div className="max-h-36 space-y-1 overflow-y-auto rounded-lg border border-violet-100 bg-white/90 p-1.5">
                              {preview.previews.slice(0, 12).map((p) => (
                                <div key={`${p.bookId}_${p.entryId}`} className="rounded border border-slate-100 bg-slate-50/70 px-2 py-1 text-[9px]">
                                  <div className="flex items-center justify-between gap-2 font-bold text-slate-700">
                                    <span className="truncate">{batchReplaceBookScope !== 'current' ? `[${p.bookName}] ` : ''}{p.entryLabel}</span>
                                    <span className="shrink-0 text-violet-600">{p.hits} 处</span>
                                  </div>
                                  <div className="mt-0.5 truncate text-rose-600/80 line-through">{p.beforeSnippet}</div>
                                  <div className="truncate text-emerald-700">{p.afterSnippet}</div>
                                </div>
                              ))}
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })()}
                {showBatchProps && (() => {
                  const targetIds = selectedEntryIds.size > 0
                    ? selectedEntryIds
                    : new Set(filteredSelectedEntries.map((e) => e.id));
                  return (
                    <div data-wi-batch-props="true" className="space-y-2 rounded-xl border border-sky-200 bg-sky-50/60 p-2.5">
                      <div className="flex flex-wrap items-center justify-between gap-1.5">
                        <span className="text-[10px] font-black text-sky-900">
                          ⚙️ 多选批量属性修改（目标：{selectedEntryIds.size > 0 ? `已勾选 ${selectedEntryIds.size} 条` : `当前筛选全部 ${filteredSelectedEntries.length} 条`}）
                        </span>
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => setSelectedEntryIds(new Set(filteredSelectedEntries.map((e) => e.id)))}
                            className="rounded border border-sky-200 bg-white px-1.5 py-0.5 text-[9px] font-bold text-sky-700 hover:bg-sky-50"
                          >
                            全选当前
                          </button>
                          <button
                            type="button"
                            onClick={() => setSelectedEntryIds((prev) => new Set(filteredSelectedEntries.filter((e) => !prev.has(e.id)).map((e) => e.id)))}
                            className="rounded border border-sky-200 bg-white px-1.5 py-0.5 text-[9px] font-bold text-slate-600 hover:bg-slate-50"
                          >
                            反选
                          </button>
                          <button
                            type="button"
                            onClick={() => setSelectedEntryIds(new Set())}
                            className="rounded border border-slate-200 bg-white px-1.5 py-0.5 text-[9px] font-bold text-slate-500 hover:bg-slate-50"
                          >
                            清空勾选
                          </button>
                        </div>
                      </div>
                      <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-3">
                        <label className="text-[9px] font-bold text-slate-600">
                          插入位置
                          <select
                            value={batchPropPosition}
                            onChange={(e) => setBatchPropPosition(e.target.value as '' | TavernWorldbookPosition)}
                            className="mt-0.5 w-full rounded-lg border border-sky-200 bg-white px-2 py-1 text-[10px] text-slate-800"
                          >
                            <option value="">（不修改）</option>
                            <option value="before_char">角色卡前 (Before Char)</option>
                            <option value="after_char">角色卡后 (After Char)</option>
                            <option value="before_an">作者注释前 (Before AN)</option>
                            <option value="after_an">作者注释后 (After AN)</option>
                            <option value="before_em">对话范例前 (Before EM)</option>
                            <option value="after_em">对话范例后 (After EM)</option>
                            <option value="in_chat">聊天深度注入 (@D)</option>
                            <option value="outlet">宏插槽输出 (Outlet)</option>
                          </select>
                        </label>
                        <label className="text-[9px] font-bold text-slate-600">
                          @D 深度（留空不改）
                          <input
                            type="number"
                            min={0}
                            max={999}
                            value={batchPropDepth}
                            onChange={(e) => setBatchPropDepth(e.target.value)}
                            placeholder="例如 4"
                            className="mt-0.5 w-full rounded-lg border border-sky-200 bg-white px-2 py-1 font-mono text-[10px] text-slate-800"
                          />
                        </label>
                        <label className="text-[9px] font-bold text-slate-600">
                          触发概率 %（留空不改）
                          <input
                            type="number"
                            min={0}
                            max={100}
                            value={batchPropProb}
                            onChange={(e) => setBatchPropProb(e.target.value)}
                            placeholder="0..100"
                            className="mt-0.5 w-full rounded-lg border border-sky-200 bg-white px-2 py-1 font-mono text-[10px] text-slate-800"
                          />
                        </label>
                        <label className="text-[9px] font-bold text-slate-600">
                          黏性 Sticky（0清除）
                          <input
                            type="number"
                            min={0}
                            max={99}
                            value={batchPropSticky}
                            onChange={(e) => setBatchPropSticky(e.target.value)}
                            placeholder="留空不改"
                            className="mt-0.5 w-full rounded-lg border border-sky-200 bg-white px-2 py-1 font-mono text-[10px] text-slate-800"
                          />
                        </label>
                        <label className="text-[9px] font-bold text-slate-600">
                          冷却 Cooldown（0清除）
                          <input
                            type="number"
                            min={0}
                            max={99}
                            value={batchPropCooldown}
                            onChange={(e) => setBatchPropCooldown(e.target.value)}
                            placeholder="留空不改"
                            className="mt-0.5 w-full rounded-lg border border-sky-200 bg-white px-2 py-1 font-mono text-[10px] text-slate-800"
                          />
                        </label>
                        <label className="text-[9px] font-bold text-slate-600">
                          延迟 Delay（0清除）
                          <input
                            type="number"
                            min={0}
                            max={99}
                            value={batchPropDelay}
                            onChange={(e) => setBatchPropDelay(e.target.value)}
                            placeholder="留空不改"
                            className="mt-0.5 w-full rounded-lg border border-sky-200 bg-white px-2 py-1 font-mono text-[10px] text-slate-800"
                          />
                        </label>
                      </div>
                      <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <button
                            type="button"
                            disabled={targetIds.size === 0}
                            onClick={() => {
                              const json = exportFilteredWorldbookSubset(selected, Array.from(targetIds));
                              const blob = new Blob([json], { type: 'application/json;charset=utf-8' });
                              const url = URL.createObjectURL(blob);
                              const a = document.createElement('a');
                              a.href = url;
                              a.download = `${selected.name.replace(/[\\/:*?"<>|\s]+/g, '_').slice(0, 32)}_selected_${targetIds.size}.json`;
                              document.body.appendChild(a);
                              a.click();
                              a.remove();
                              window.setTimeout(() => URL.revokeObjectURL(url), 1000);
                              setNotice(`已导出 ${targetIds.size} 条选中词条为独立世界书 JSON`);
                            }}
                            className="rounded-lg border border-sky-300 bg-white px-2.5 py-1 text-[9.5px] font-bold text-sky-700 hover:bg-sky-100 disabled:opacity-40"
                          >
                            📦 导出选中子集 JSON ({targetIds.size})
                          </button>
                          {books.length >= 2 && targetIds.size > 0 && (
                            <select
                              aria-label="批量跨书复制或迁移选中词条"
                              defaultValue=""
                              onChange={(e) => {
                                const val = e.target.value;
                                e.target.value = '';
                                if (!val || !selected) return;
                                const [mode, targetBookId] = val.split('::') as ['copy' | 'move', string];
                                const res = batchTransferWorldbookEntriesAcrossBooks(
                                  books,
                                  selected.id,
                                  Array.from(targetIds),
                                  targetBookId,
                                  mode,
                                );
                                if (res.transferredCount === 0) {
                                  setNotice(res.reason || '批量跨书迁移失败');
                                  return;
                                }
                                commit(
                                  res.books,
                                  `已批量${mode === 'move' ? '迁移' : '复制'} ${res.transferredCount} 条词条至「${res.targetBookName}」`,
                                );
                                setSelectedEntryIds(new Set());
                              }}
                              className="rounded-lg border border-indigo-200 bg-white px-2 py-1 text-[9.5px] font-bold text-indigo-700 outline-none"
                            >
                              <option value="">↗ 批量跨书 ({targetIds.size})…</option>
                              {books.filter((b) => b.id !== selected.id).map((b) => (
                                <React.Fragment key={b.id}>
                                  <option value={`copy::${b.id}`}>批量复制到 {b.name}</option>
                                  <option value={`move::${b.id}`}>批量迁移到 {b.name}</option>
                                </React.Fragment>
                              ))}
                            </select>
                          )}
                        </div>
                        <button
                          type="button"
                          disabled={targetIds.size === 0}
                          onClick={() => {
                            const patch = {
                              ...(batchPropPosition ? { position: batchPropPosition } : {}),
                              ...(batchPropDepth.trim() !== '' ? { depth: Number(batchPropDepth) } : {}),
                              ...(batchPropProb.trim() !== '' ? { probability: Number(batchPropProb) } : {}),
                              ...(batchPropSticky.trim() !== '' ? { sticky: Number(batchPropSticky) } : {}),
                              ...(batchPropCooldown.trim() !== '' ? { cooldown: Number(batchPropCooldown) } : {}),
                              ...(batchPropDelay.trim() !== '' ? { delay: Number(batchPropDelay) } : {}),
                            };
                            const res = applyWorldbookBatchPropertyPatch(selected.entries, targetIds, patch);
                            if (res.updatedCount === 0) {
                              setNotice('请至少填写一项要批量修改的属性');
                              return;
                            }
                            updateSelected({ entries: res.entries }, `⚙️ 已批量更新 ${res.updatedCount} 条词条属性`);
                          }}
                          className="rounded-lg bg-sky-600 px-3 py-1 text-[9.5px] font-black text-white shadow-xs hover:bg-sky-700 disabled:opacity-40"
                        >
                          应用属性到 {targetIds.size} 条
                        </button>
                      </div>
                    </div>
                  );
                })()}
              </div>
            )}
            {entryDraft && (
              <div ref={entryEditorRef} className="scroll-mt-3 space-y-2.5 rounded-2xl border-2 border-pink-200 bg-white/[0.98] p-4 shadow-xl backdrop-blur-xl">
                <div className="flex items-center justify-between">
                  <h5 className="text-[11px] font-black text-slate-800">编辑剧情条目</h5>
                  <button type="button" onClick={() => setEntryDraft(null)} aria-label="关闭条目编辑" className="text-slate-400 hover:text-slate-600">
                    <X className="h-4 w-4" />
                  </button>
                </div>
                <input
                  value={entryDraft.name}
                  onChange={(event) => setEntryDraft({ ...entryDraft, name: event.target.value })}
                  placeholder="条目名称（可选）"
                  maxLength={100}
                  className="w-full rounded-xl border border-pink-100 bg-slate-50/50 p-2.5 text-xs text-slate-800 outline-none focus:border-pink-300 focus:bg-white"
                />
                <input
                  value={entryDraft.keywordText}
                  onChange={(event) => setEntryDraft({ ...entryDraft, keywordText: event.target.value })}
                  placeholder="主关键词，逗号分隔"
                  className="w-full rounded-xl border border-pink-100 bg-slate-50/50 p-2.5 text-xs text-slate-800 outline-none focus:border-pink-300 focus:bg-white"
                />
                <input
                  value={entryDraft.secondaryText}
                  onChange={(event) => setEntryDraft({ ...entryDraft, secondaryText: event.target.value })}
                  placeholder="次关键词（可选，需再命中其中一个）"
                  className="w-full rounded-xl border border-pink-100 bg-slate-50/50 p-2.5 text-xs text-slate-800 outline-none focus:border-pink-300 focus:bg-white"
                />
                <textarea
                  ref={entryContentRef}
                  value={entryDraft.content}
                  onChange={(event) => {
                    setEntryMacroCursor(event.target.selectionStart ?? event.target.value.length);
                    setEntryMacroForceOpen(false);
                    setEntryDraft({ ...entryDraft, content: event.target.value });
                  }}
                  onKeyUp={(e) => setEntryMacroCursor(e.currentTarget.selectionStart ?? 0)}
                  onClick={(e) => setEntryMacroCursor(e.currentTarget.selectionStart ?? 0)}
                  onKeyDown={(e) => {
                    if (e.ctrlKey && e.code === 'Space') {
                      e.preventDefault();
                      setEntryMacroCursor(e.currentTarget.selectionStart ?? entryDraft.content.length);
                      setEntryMacroForceOpen(true);
                    } else if (e.key === 'Escape' && entryMacroForceOpen) {
                      setEntryMacroForceOpen(false);
                    }
                  }}
                  rows={6}
                  maxLength={12000}
                  placeholder="命中后注入给 AI 的背景、人物关系或世界规则（输入 {{ 或 Ctrl+Space 联想宏）"
                  className="w-full resize-y rounded-xl border border-pink-100 bg-slate-50/50 p-2.5 text-xs leading-relaxed text-slate-800 outline-none focus:border-pink-300 focus:bg-white"
                />
                <TavernMacroAutocompletePopover
                  value={entryDraft.content}
                  cursorPos={entryMacroCursor}
                  forceOpen={entryMacroForceOpen}
                  outletNames={selected?.entries.filter((e) => e.position === 'outlet' && e.outletName).map((e) => e.outletName as string) || []}
                  onDismiss={() => setEntryMacroForceOpen(false)}
                  onSelect={(nextText, nextCursor) => {
                    const clipped = nextText.slice(0, 12000);
                    setEntryDraft({ ...entryDraft, content: clipped });
                    setEntryMacroForceOpen(false);
                    setEntryMacroCursor(Math.min(nextCursor, clipped.length));
                    window.requestAnimationFrame(() => {
                      entryContentRef.current?.focus();
                      entryContentRef.current?.setSelectionRange(nextCursor, nextCursor);
                    });
                  }}
                />
                <div className="grid grid-cols-2 gap-2">
                  <label className="text-[9px] font-bold text-slate-500">
                    注入位置
                    <select
                      value={entryDraft.position || 'after_char'}
                      onChange={(event) => setEntryDraft({ ...entryDraft, position: event.target.value as TavernWorldbookPosition })}
                      className="mt-1 w-full rounded-xl border border-pink-100 bg-slate-50/50 p-2 text-[10.5px] text-slate-800 outline-none focus:border-pink-300 focus:bg-white"
                    >
                      <option value="before_char">角色卡前 (Before Char)</option>
                      <option value="after_char">角色卡后 (After Char · 默认)</option>
                      <option value="before_an">作者注释前 (Before AN)</option>
                      <option value="after_an">作者注释后 (After AN)</option>
                      <option value="before_em">对话范例前 (Before EM)</option>
                      <option value="after_em">对话范例后 (After EM)</option>
                      <option value="in_chat">聊天深度注入 (@D)</option>
                      <option value="outlet">宏插槽输出 (Outlet)</option>
                    </select>
                  </label>
                  <label className="text-[9px] font-bold text-slate-500">
                    次关键词逻辑
                    <select
                      value={entryDraft.selectiveLogic || 'and_any'}
                      onChange={(event) => setEntryDraft({ ...entryDraft, selectiveLogic: event.target.value as TavernWorldbookSelectiveLogic })}
                      className="mt-1 w-full rounded-xl border border-pink-100 bg-slate-50/50 p-2 text-[10.5px] text-slate-800 outline-none focus:border-pink-300 focus:bg-white"
                    >
                      <option value="and_any">包含任一 (AND ANY)</option>
                      <option value="and_all">包含全部 (AND ALL)</option>
                      <option value="not_any">排除任一 (NOT ANY)</option>
                      <option value="not_all">排除全部 (NOT ALL)</option>
                    </select>
                  </label>
                </div>
                {entryDraft.position === 'outlet' && (
                  <label className="block text-[9px] font-bold text-slate-500">
                    Outlet 插槽名（在预设/卡片中通过 {'{{outlet::名称}}'} 引用）
                    <input
                      type="text"
                      maxLength={80}
                      value={entryDraft.outletName || ''}
                      onChange={(event) => setEntryDraft({ ...entryDraft, outletName: event.target.value })}
                      placeholder="例如：StatusRules 或 WorldLore"
                      className="mt-1 w-full rounded-xl border border-pink-100 bg-slate-50/50 p-2 text-xs text-slate-800 outline-none focus:border-pink-300 focus:bg-white"
                    />
                  </label>
                )}
                <div className="grid grid-cols-2 gap-2">
                  <label className="text-[9px] font-bold text-slate-500">
                    互斥分组 (Inclusion Group，可选)
                    <input
                      type="text"
                      maxLength={120}
                      value={entryDraft.group || ''}
                      onChange={(event) => setEntryDraft({ ...entryDraft, group: event.target.value })}
                      placeholder="同组每轮仅触发 1 条，如 weather"
                      className="mt-1 w-full rounded-xl border border-pink-100 bg-slate-50/50 p-2 text-[10.5px] text-slate-800 outline-none focus:border-pink-300 focus:bg-white"
                    />
                  </label>
                  <div className="flex flex-col justify-end gap-1 pb-1 text-[9px] font-bold text-slate-500">
                    <label className="flex items-center gap-1.5">
                      <input type="checkbox" checked={Boolean(entryDraft.ignoreBudget)} onChange={(event) => setEntryDraft({ ...entryDraft, ignoreBudget: event.target.checked })} className="accent-emerald-500 rounded" />
                      忽略单书预算 (Ignore Budget)
                    </label>
                    <label className="flex items-center gap-1.5">
                      <input type="checkbox" checked={Boolean(entryDraft.groupOverride)} onChange={(event) => setEntryDraft({ ...entryDraft, groupOverride: event.target.checked })} className="accent-violet-500 rounded" />
                      同组优先覆盖 (Group Override)
                    </label>
                  </div>
                </div>
                {entryDraft.position === 'in_chat' && (
                  <div className="grid grid-cols-2 gap-2">
                    <label className="text-[9px] font-bold text-slate-500">
                      深度 @D (0=最新)
                      <input
                        type="number"
                        min="0"
                        max="20"
                        value={entryDraft.depth ?? 0}
                        onChange={(event) => setEntryDraft({ ...entryDraft, depth: Number(event.target.value) })}
                        className="mt-1 w-full rounded-xl border border-pink-100 bg-slate-50/50 p-2 text-xs text-slate-800 outline-none"
                      />
                    </label>
                    <label className="text-[9px] font-bold text-slate-500">
                      注入角色
                      <select
                        value={entryDraft.role || 'system'}
                        onChange={(event) => setEntryDraft({ ...entryDraft, role: event.target.value as TavernWorldbookRole })}
                        className="mt-1 w-full rounded-xl border border-pink-100 bg-slate-50/50 p-2 text-[10.5px] text-slate-800 outline-none"
                      >
                        <option value="system">System</option>
                        <option value="user">User</option>
                        <option value="assistant">Assistant</option>
                      </select>
                    </label>
                  </div>
                )}
                <div className="grid grid-cols-4 gap-1.5">
                  <label className="text-[8.5px] font-bold text-slate-500">
                    概率 %
                    <input type="number" min="0" max="100" value={entryDraft.probability ?? 100} onChange={(event) => setEntryDraft({ ...entryDraft, probability: Number(event.target.value) })} className="mt-0.5 w-full rounded-lg border border-pink-100 bg-slate-50/50 p-1.5 text-[10px] text-slate-800" />
                  </label>
                  <label className="text-[8.5px] font-bold text-slate-500">
                    粘性(轮)
                    <input type="number" min="0" max="50" value={entryDraft.sticky ?? 0} onChange={(event) => setEntryDraft({ ...entryDraft, sticky: Number(event.target.value) })} className="mt-0.5 w-full rounded-lg border border-pink-100 bg-slate-50/50 p-1.5 text-[10px] text-slate-800" />
                  </label>
                  <label className="text-[8.5px] font-bold text-slate-500">
                    冷却(轮)
                    <input type="number" min="0" max="50" value={entryDraft.cooldown ?? 0} onChange={(event) => setEntryDraft({ ...entryDraft, cooldown: Number(event.target.value) })} className="mt-0.5 w-full rounded-lg border border-pink-100 bg-slate-50/50 p-1.5 text-[10px] text-slate-800" />
                  </label>
                  <label className="text-[8.5px] font-bold text-slate-500">
                    延迟(条)
                    <input type="number" min="0" max="200" value={entryDraft.delay ?? 0} onChange={(event) => setEntryDraft({ ...entryDraft, delay: Number(event.target.value) })} className="mt-0.5 w-full rounded-lg border border-pink-100 bg-slate-50/50 p-1.5 text-[10px] text-slate-800" />
                  </label>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <label className="text-[9px] font-bold text-slate-500">
                    优先级
                    <input
                      type="number"
                      min="0"
                      max="9999"
                      value={entryDraft.priority}
                      onChange={(event) => setEntryDraft({ ...entryDraft, priority: Number(event.target.value) })}
                      className="mt-1 w-full rounded-xl border border-pink-100 bg-slate-50/50 p-2 text-slate-800 outline-none focus:border-pink-300 focus:bg-white"
                    />
                  </label>
                  <div className="space-y-1.5 pt-1 text-[9px] font-bold text-slate-500">
                    <label className="flex items-center gap-1.5">
                      <input type="checkbox" checked={entryDraft.enabled} onChange={(event) => setEntryDraft({ ...entryDraft, enabled: event.target.checked })} className="accent-pink-500 rounded" />
                      启用条目
                    </label>
                    <label className="flex items-center gap-1.5">
                      <input type="checkbox" checked={Boolean(entryDraft.constant)} onChange={(event) => setEntryDraft({ ...entryDraft, constant: event.target.checked })} className="accent-sky-500 rounded" />
                      常驻蓝灯（无需关键词）
                    </label>
                    <label className="flex items-center gap-1.5">
                      <input type="checkbox" checked={Boolean(entryDraft.vectorized)} onChange={(event) => setEntryDraft({ ...entryDraft, vectorized: event.target.checked })} className="accent-violet-500 rounded" />
                      向量语义激活（无需字面词）
                    </label>
                    <label className="flex items-center gap-1.5">
                      <input type="checkbox" checked={entryDraft.caseSensitive} onChange={(event) => setEntryDraft({ ...entryDraft, caseSensitive: event.target.checked })} className="accent-pink-500 rounded" />
                      区分大小写
                    </label>
                    <label className="flex items-center gap-1.5">
                      <input type="checkbox" checked={Boolean(entryDraft.matchWholeWords)} onChange={(event) => setEntryDraft({ ...entryDraft, matchWholeWords: event.target.checked })} className="accent-pink-500 rounded" />
                      整词匹配
                    </label>
                    <label className="flex items-center gap-1.5">
                      <input type="checkbox" checked={Boolean(entryDraft.useRegex)} onChange={(event) => setEntryDraft({ ...entryDraft, useRegex: event.target.checked })} className="accent-pink-500 rounded" />
                      正则关键词
                    </label>
                  </div>
                </div>
                <details className="rounded-xl border border-indigo-200/70 bg-indigo-50/40 p-2.5">
                  <summary className="cursor-pointer select-none text-[10px] font-bold text-indigo-800">
                    ⚙️ ST 1.19 高阶触发、递归、分组权重、角色过滤与扩展扫描源
                  </summary>
                  <div className="mt-2.5 space-y-2.5 text-[9.5px] text-slate-700">
                    <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                      <label className="block font-bold text-slate-600">
                        分组权重 (Group Weight)
                        <input
                          type="number"
                          min="1"
                          max="1000"
                          value={entryDraft.groupWeight ?? 100}
                          onChange={(e) => setEntryDraft({ ...entryDraft, groupWeight: Number(e.target.value) || 100 })}
                          className="mt-0.5 w-full rounded-lg border border-indigo-200 bg-white px-2 py-1 font-mono text-[10px]"
                        />
                      </label>
                      <label className="block font-bold text-slate-600">
                        单条扫描深度 (Scan Depth)
                        <input
                          type="number"
                          min="0"
                          max="40"
                          placeholder="0=跟随全局"
                          value={entryDraft.scanDepth ?? 0}
                          onChange={(e) => {
                            const v = Number(e.target.value);
                            setEntryDraft({ ...entryDraft, scanDepth: v > 0 ? Math.min(40, Math.round(v)) : undefined });
                          }}
                          className="mt-0.5 w-full rounded-lg border border-indigo-200 bg-white px-2 py-1 font-mono text-[10px]"
                        />
                      </label>
                      <label className="block font-bold text-slate-600">
                        延迟到递归层级 (0=不限)
                        <input
                          type="number"
                          min="0"
                          max="3"
                          value={entryDraft.delayUntilRecursion === true ? 1 : typeof entryDraft.delayUntilRecursion === 'number' ? entryDraft.delayUntilRecursion : 0}
                          onChange={(e) => {
                            const v = Math.max(0, Math.min(3, Math.round(Number(e.target.value) || 0)));
                            setEntryDraft({ ...entryDraft, delayUntilRecursion: v > 0 ? v : undefined });
                          }}
                          className="mt-0.5 w-full rounded-lg border border-indigo-200 bg-white px-2 py-1 font-mono text-[10px]"
                        />
                      </label>
                    </div>
                    <div className="flex flex-wrap gap-3 font-semibold text-slate-600">
                      <label className="flex items-center gap-1 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={Boolean(entryDraft.excludeRecursion)}
                          onChange={(e) => setEntryDraft({ ...entryDraft, excludeRecursion: e.target.checked })}
                          className="accent-indigo-600 rounded"
                        />
                        排除递归触发 (Exclude Recursion)
                      </label>
                      <label className="flex items-center gap-1 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={Boolean(entryDraft.preventRecursion)}
                          onChange={(e) => setEntryDraft({ ...entryDraft, preventRecursion: e.target.checked })}
                          className="accent-indigo-600 rounded"
                        />
                        阻止向后级联 (Prevent Recursion)
                      </label>
                      <label className="flex items-center gap-1 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={Boolean(entryDraft.useGroupScoring)}
                          onChange={(e) => setEntryDraft({ ...entryDraft, useGroupScoring: e.target.checked })}
                          className="accent-indigo-600 rounded"
                        />
                        按关键词命中分竞争 (Group Scoring)
                      </label>
                    </div>
                    <label className="block font-bold text-slate-600">
                      自动化触发 ID（Automation ID · 命中时自动执行同名 Quick Reply）
                      <input
                        type="text"
                        maxLength={120}
                        value={entryDraft.automationId || ''}
                        onChange={(e) => setEntryDraft({ ...entryDraft, automationId: e.target.value })}
                        placeholder="留空不触发；填写后与 QR 的 automationId 精确联动"
                        className="mt-0.5 w-full rounded-lg border border-indigo-200 bg-white px-2 py-1 text-[10px]"
                      />
                    </label>
                    <div>
                      <div className="mb-1 font-bold text-slate-600">仅在指定生成场景触发（全不选 = 全部场景生效）</div>
                      <div className="flex flex-wrap gap-1.5">
                        {(['normal', 'continue', 'regenerate', 'impersonate', 'quiet'] as const).map((trig) => {
                          const active = (entryDraft.triggers || []).includes(trig);
                          return (
                            <button
                              key={trig}
                              type="button"
                              onClick={() => {
                                const cur = new Set(entryDraft.triggers || []);
                                if (cur.has(trig)) cur.delete(trig);
                                else cur.add(trig);
                                setEntryDraft({ ...entryDraft, triggers: cur.size > 0 ? [...cur] : undefined });
                              }}
                              className={`rounded-md px-2 py-0.5 text-[9px] font-bold transition ${
                                active ? 'bg-indigo-600 text-white' : 'border border-indigo-200 bg-white text-indigo-700 hover:bg-indigo-50'
                              }`}
                            >
                              {trig}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                    <div className="rounded-lg border border-indigo-100 bg-white/80 p-2 space-y-1.5">
                      <div className="flex items-center justify-between">
                        <span className="font-bold text-slate-600">角色过滤 (Character Filter)</span>
                        <label className="flex items-center gap-1 text-[9px] font-semibold text-rose-600 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={Boolean(entryDraft.characterFilter?.isExclude)}
                            onChange={(e) => {
                              const prev = entryDraft.characterFilter || {};
                              const next = { ...prev, isExclude: e.target.checked };
                              const empty = !next.isExclude && !(next.names?.length) && !(next.tags?.length);
                              setEntryDraft({ ...entryDraft, characterFilter: empty ? undefined : next });
                            }}
                            className="accent-rose-500 rounded"
                          />
                          反选排除模式 (Exclude)
                        </label>
                      </div>
                      <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
                        <input
                          type="text"
                          value={(entryDraft.characterFilter?.names || []).join(', ')}
                          onChange={(e) => {
                            const names = e.target.value.split(/[,，]/).map((s) => s.trim()).filter(Boolean);
                            const prev = entryDraft.characterFilter || {};
                            const next = { ...prev, names: names.length > 0 ? names : undefined };
                            const empty = !next.isExclude && !(next.names?.length) && !(next.tags?.length);
                            setEntryDraft({ ...entryDraft, characterFilter: empty ? undefined : next });
                          }}
                          placeholder="限定角色名（逗号分隔，如：莲, Ren）"
                          className="w-full rounded-lg border border-indigo-200 bg-white px-2 py-1 text-[9.5px]"
                        />
                        <input
                          type="text"
                          value={(entryDraft.characterFilter?.tags || []).join(', ')}
                          onChange={(e) => {
                            const tags = e.target.value.split(/[,，]/).map((s) => s.trim()).filter(Boolean);
                            const prev = entryDraft.characterFilter || {};
                            const next = { ...prev, tags: tags.length > 0 ? tags : undefined };
                            const empty = !next.isExclude && !(next.names?.length) && !(next.tags?.length);
                            setEntryDraft({ ...entryDraft, characterFilter: empty ? undefined : next });
                          }}
                          placeholder="限定角色标签（逗号分隔，如：幻想, RPG）"
                          className="w-full rounded-lg border border-indigo-200 bg-white px-2 py-1 text-[9.5px]"
                        />
                      </div>
                    </div>
                    <div>
                      <div className="mb-1 font-bold text-slate-600">扩展扫描源（除聊天历史外额外扫描的字段）</div>
                      <div className="grid grid-cols-2 gap-1 sm:grid-cols-3 text-[9px] font-semibold text-slate-600">
                        {([
                          ['matchPersonaDescription', '玩家人设简介'],
                          ['matchCharacterDescription', '角色设定描述'],
                          ['matchCharacterPersonality', '角色性格概要'],
                          ['matchCharacterDepthPrompt', '角色内置深度提示'],
                          ['matchScenario', '当前场景设定'],
                          ['matchCreatorNotes', '创作者备注'],
                        ] as const).map(([field, label]) => (
                          <label key={field} className="flex items-center gap-1 cursor-pointer">
                            <input
                              type="checkbox"
                              checked={Boolean(entryDraft[field])}
                              onChange={(e) => setEntryDraft({ ...entryDraft, [field]: e.target.checked })}
                              className="accent-indigo-600 rounded"
                            />
                            {label}
                          </label>
                        ))}
                      </div>
                    </div>
                  </div>
                </details>
                <button
                  type="button"
                  onClick={saveEntry}
                  className="flex w-full items-center justify-center gap-1 rounded-xl bg-gradient-to-r from-pink-500 to-rose-500 py-2.5 text-[10px] font-black text-white shadow-sm shadow-pink-500/20 active:scale-98"
                >
                  <Save className="h-3.5 w-3.5" />保存条目
                </button>
              </div>
            )}
            {filteredSelectedEntries.map((entry) => (
              <article
                key={entry.id}
                className={`rounded-2xl border p-3.5 transition-all ${
                  showBatchProps && selectedEntryIds.has(entry.id)
                    ? 'border-sky-400 bg-sky-50/40 ring-1 ring-sky-300'
                    : entry.enabled
                      ? 'border-pink-100/80 bg-white/95 shadow-xs hover:border-pink-200'
                      : 'border-slate-100 bg-slate-50/70 opacity-60'
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  {showBatchProps && (
                    <input
                      type="checkbox"
                      aria-label={`勾选词条 ${entry.name || entry.keywords[0] || '常驻设定'}`}
                      checked={selectedEntryIds.has(entry.id)}
                      onChange={() => setSelectedEntryIds((prev) => {
                        const next = new Set(prev);
                        if (next.has(entry.id)) next.delete(entry.id);
                        else next.add(entry.id);
                        return next;
                      })}
                      className="mt-1 h-3.5 w-3.5 shrink-0 rounded accent-sky-600"
                    />
                  )}
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <h5 className="truncate text-[11px] font-black text-slate-800">{entry.name || entry.keywords[0] || '常驻设定'}</h5>
                      {entry.constant && (
                        <span className="rounded bg-sky-50 px-1.5 py-0.5 text-[8px] font-bold text-sky-700 border border-sky-200">蓝灯常驻</span>
                      )}
                      {entry.position === 'in_chat' && (
                        <span className="rounded bg-violet-50 px-1.5 py-0.5 text-[8px] font-bold text-violet-700 border border-violet-200">@D{entry.depth ?? 0}</span>
                      )}
                      {entry.position === 'before_an' && (
                        <span className="rounded bg-indigo-50 px-1.5 py-0.5 text-[8px] font-bold text-indigo-700 border border-indigo-200">AN前</span>
                      )}
                      {entry.position === 'after_an' && (
                        <span className="rounded bg-indigo-50 px-1.5 py-0.5 text-[8px] font-bold text-indigo-700 border border-indigo-200">AN后</span>
                      )}
                      {entry.position === 'before_em' && (
                        <span className="rounded bg-teal-50 px-1.5 py-0.5 text-[8px] font-bold text-teal-700 border border-teal-200">范例前</span>
                      )}
                      {entry.position === 'after_em' && (
                        <span className="rounded bg-teal-50 px-1.5 py-0.5 text-[8px] font-bold text-teal-700 border border-teal-200">范例后</span>
                      )}
                      {entry.position === 'outlet' && (
                        <span className="rounded bg-fuchsia-50 px-1.5 py-0.5 text-[8px] font-bold text-fuchsia-700 border border-fuchsia-200">Outlet:{entry.outletName || '未命名'}</span>
                      )}
                      {entry.group && (
                        <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[8px] font-bold text-slate-600 border border-slate-200">组:{entry.group}</span>
                      )}
                      {entry.ignoreBudget && (
                        <span className="rounded bg-emerald-50 px-1.5 py-0.5 text-[8px] font-bold text-emerald-700 border border-emerald-200">免预算</span>
                      )}
                      {entry.vectorized && (
                        <span className="rounded bg-purple-50 px-1.5 py-0.5 text-[8px] font-bold text-purple-700 border border-purple-200">向量语义</span>
                      )}
                      {entry.probability !== undefined && entry.probability < 100 && (
                        <span className="rounded bg-amber-50 px-1.5 py-0.5 text-[8px] font-bold text-amber-700 border border-amber-200">{entry.probability}%</span>
                      )}
                      <span className="rounded bg-pink-50 px-1.5 py-0.5 text-[8px] font-bold text-pink-600">优先级 {entry.priority}</span>
                    </div>
                    <div className="mt-1.5 flex flex-wrap gap-1">
                      {entry.keywords.map((keyword) => (
                        <span key={keyword} className="rounded-md border border-pink-100 bg-pink-50/60 px-1.5 py-0.5 text-[8px] font-bold text-pink-700">
                          #{keyword}
                        </span>
                      ))}
                    </div>
                    {entry.secondaryKeywords.length > 0 && (
                      <p className="mt-1 text-[8px] text-slate-400">并且包含：{entry.secondaryKeywords.join(' / ')}</p>
                    )}
                    <p className="mt-2 line-clamp-3 whitespace-pre-wrap text-[9px] leading-relaxed text-slate-600">{entry.content}</p>
                  </div>
                  <div className="flex shrink-0 gap-1">
                    <button
                      type="button"
                      onClick={() => updateSelected({ entries: selected.entries.map((item) => item.id === entry.id ? { ...item, enabled: !item.enabled } : item) })}
                      aria-label={`${entry.enabled ? '停用' : '启用'} ${entry.name || entry.keywords[0] || '常驻设定'}`}
                      className="rounded-lg border border-pink-100 bg-white p-1.5 text-emerald-600 hover:bg-emerald-50"
                    >
                      <Check className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => cloneEntry(entry)}
                      title="复制此条目"
                      aria-label={`复制 ${entry.name || entry.keywords[0] || '常驻设定'}`}
                      className="rounded-lg border border-pink-100 bg-white p-1.5 text-slate-500 hover:bg-amber-50 hover:text-amber-600"
                    >
                      <Copy className="h-3.5 w-3.5" />
                    </button>
                    {books.length >= 2 && (
                      <select
                        aria-label={`跨书复制或迁移 ${entry.name || entry.keywords[0] || '词条'}`}
                        defaultValue=""
                        onChange={(e) => {
                          const val = e.target.value;
                          e.target.value = '';
                          if (!val || !selected) return;
                          const [mode, targetBookId] = val.split('::') as ['copy' | 'move', string];
                          const res = transferWorldbookEntryAcrossBooks(books, selected.id, entry.id, targetBookId, mode);
                          if (!res.transferred) {
                            setNotice(res.reason || '跨书迁移失败');
                            return;
                          }
                          commit(res.books, `已将词条${mode === 'move' ? '迁移' : '复制'}至「${res.targetBookName}」`);
                        }}
                        className="max-w-[78px] rounded-lg border border-indigo-100 bg-indigo-50/70 px-1 py-1 text-[8.5px] font-bold text-indigo-700 outline-none"
                      >
                        <option value="">↗ 跨书…</option>
                        {books.filter((b) => b.id !== selected.id).map((b) => (
                          <React.Fragment key={b.id}>
                            <option value={`copy::${b.id}`}>复制到 {b.name}</option>
                            <option value={`move::${b.id}`}>迁移到 {b.name}</option>
                          </React.Fragment>
                        ))}
                      </select>
                    )}
                    <button
                      type="button"
                      onClick={() => openEntry(entry)}
                      aria-label={`编辑 ${entry.name || entry.keywords[0] || '常驻设定'}`}
                      className="rounded-lg border border-pink-100 bg-white p-1.5 text-slate-600 hover:text-pink-600 hover:bg-pink-50"
                    >
                      <Pencil className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => deleteEntry(entry)}
                      aria-label={`删除 ${entry.name || entry.keywords[0] || '常驻设定'}`}
                      className="rounded-lg border border-pink-100 bg-white p-1.5 text-rose-500 hover:bg-rose-50"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              </article>
            ))}
            {selected.entries.length === 0 && !entryDraft && (
              <div className="rounded-2xl border border-dashed border-pink-200 bg-white/70 p-6 text-center text-[10px] text-slate-400">
                这本世界书还没有条目。
              </div>
            )}
            {selected.entries.length > 0 && filteredSelectedEntries.length === 0 && !entryDraft && (
              <div className="rounded-2xl border border-dashed border-pink-200 bg-white/70 p-5 text-center text-[10px] text-slate-400">
                未找到包含「{entryQuery}」的条目。
              </div>
            )}
          </section>
        </>
      )}
        </>
      )}
    </div>
  );
};
