import { createTavernDocumentId } from '../../core/tavern/tavernDocumentBridge';
import { useTavernDocumentBridge } from './useTavernDocumentBridge';
import { useOverlayBack } from './useOverlayBack';
import { DelimitedListTextarea } from './DelimitedListInput';
import React, { lazy, Suspense, useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  Code2,
  Copy,
  Download,
  FileUp,
  FlaskConical,
  Layers,
  MessageSquarePlus,
  Pencil,
  Plus,
  Power,
  Puzzle,
  Save,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import { TAVERN_CARDS_CHANGED_EVENT, TavernStore } from '../../core/tavern/tavernData';
import { readPersistedTavernActiveBranchId } from '../../core/tavern/tavernBranchMemory';
import { TAVERN_LARGE_STORAGE_HYDRATED_EVENT } from '../../core/tavern/tavernLargeStorage';
import {
  InstalledStExtension,
  MAX_ST_EXTENSIONS,
  TAVERN_ST_EXT_ERRORS_CHANGED_EVENT,
  buildStExtensionSandboxDoc,
  clearStExtensionPromptsFor,
  clearStExtensionRuntimeErrors,
  getStExtensionRuntimeErrors,
  loadInstalledStExtensions,
  parseStExtensionZip,
  recordStExtensionRuntimeError,
  saveInstalledStExtensions,
} from '../../core/tavern/stExtensionHost';
import {
  BUILT_IN_ST_REGEX_PACKS,
  MAX_ST_REGEX_SCRIPTS,
  MAX_TAVERN_REGEX_PRESETS,
  SillyTavernRegexScript,
  TavernRegexPreset,
  applyTavernRegexPresetById,
  captureTavernRegexPreset,
  debugStRegexScripts,
  duplicateStRegexScript,
  exportSingleStRegexScriptJson,
  exportStRegexScriptsJson,
  importStRegexScripts,
  installBuiltInStRegexPack,
  loadGlobalStRegexScripts,
  loadTavernRegexPresets,
  moveStRegexScript,
  saveGlobalStRegexScripts,
  saveTavernRegexPresets,
  testStRegexScriptLive,
} from '../../core/tavern/tavernRegexScripts';
import {
  loadTavernExtensionMasterState,
  saveTavernExtensionMasterState,
  type TavernExtensionMasterState,
} from '../../core/tavern/tavernExtensionMaster';
import {
  discoverTavernMcpTools,
  loadTavernMcpServers,
  MAX_TAVERN_MCP_SERVERS,
  saveTavernMcpServers,
  type TavernMcpServerConfig,
} from '../../core/tavern/tavernMcpClient';
import { exportTextFile } from '../../core/ui/exportFile';
import {
  BUILT_IN_QR_STARTER_PACKS,
  MAX_QUICK_REPLY_SETS,
  TavernQuickReplyItem,
  TavernQuickReplySet,
  duplicateQuickReplySet,
  exportSillyTavernQuickReplyJson,
  importSillyTavernQuickReplyJson,
  installBuiltInQuickReplyPack,
  loadTavernQuickReplySets,
  moveQuickReplyItem,
  saveTavernQuickReplySets,
} from '../../core/tavern/tavernQuickReplies';

/**
 * Wave 50 (9th Lazy-Split Slimming):
 * - Vector RAG (`vectorizeChatMessagesBatch`, `clearTavernVectorIndex`, `clearAllTavernVectorCacheAsync`,
 *   `hybridBm25Weight`, `worldInfoEnabled`, `worldInfoForAll`, `vectorizeWorldbookEntriesBatch`,
 *   `const getVectorCredentialScope = ...` origin-change guard `getVectorCredentialScope(prev.baseUrl) === getVectorCredentialScope(next.baseUrl) ? next : { ...next, apiKey: '', rememberApiKey: false }`)
 *   lives in lazy-loaded `./TavernExtensionsVectorSection`.
 * - Translation / Caption / Custom TTS / Text Blip live in lazy-loaded `./TavernExtensionsMediaSection`.
 */
const TavernExtensionsVectorSection = lazy(() =>
  import('./TavernExtensionsVectorSection').then((m) => ({ default: m.TavernExtensionsVectorSection })),
);
const TavernExtensionsRegexSection = lazy(() =>
  import('./TavernExtensionsRegexSection').then((m) => ({ default: m.TavernExtensionsRegexSection })),
);
const TavernExtensionsQrSection = lazy(() =>
  import('./TavernExtensionsQrSection').then((m) => ({ default: m.TavernExtensionsQrSection })),
);
const TavernExtensionsMediaSection = lazy(() =>
  import('./TavernExtensionsMediaSection').then((m) => ({ default: m.TavernExtensionsMediaSection })),
);

export type TavernEcosystemSection = 'plugins' | 'st_regex' | 'quick_replies' | 'vector' | 'translation' | 'custom_tts';

interface StExtensionSandboxCardProps {
  extension: InstalledStExtension;
  onUpdateSettings: (id: string, settings: Record<string, unknown>) => void;
  onNotice: (message: string) => void;
}

const StExtensionSandboxCard: React.FC<StExtensionSandboxCardProps> = ({
  extension,
  onUpdateSettings,
  onNotice,
}) => {
  const iframeRef = useRef<HTMLIFrameElement>(null);
  const [height, setHeight] = useState(140);
  const [lastError, setLastError] = useState('');

  const documentId = useMemo(createTavernDocumentId, [extension.id, extension.entryJs, extension.styleCss, extension.installedAt]);
  const srcDoc = useMemo(
    () =>
      buildStExtensionSandboxDoc(extension, {
        charName: '角色',
        userName: '你',
        characterId: 'settings_preview',
        messages: [],
        variables: {},
      }, documentId),
    [documentId],
  );

  const bridge = useTavernDocumentBridge(iframeRef, documentId, (raw) => {
      if (!raw || typeof raw !== 'object') return;
      const data = raw as { __ycyStExt?: boolean; extensionId?: string; type?: string; payload?: unknown };
      if (data.__ycyStExt !== true || data.extensionId !== extension.id) return;

      if (data.type === 'resize' && typeof data.payload === 'number') {
        const nextH = Math.min(900, Math.max(72, Math.round(data.payload)));
        setHeight(nextH);
      } else if (data.type === 'saveSettings' && data.payload && typeof data.payload === 'object' && !Array.isArray(data.payload)) {
        onUpdateSettings(extension.id, data.payload as Record<string, unknown>);
      } else if (data.type === 'notice' && typeof data.payload === 'string') {
        onNotice(`${extension.displayName}：${data.payload.slice(0, 120)}`);
      } else if (data.type === 'error' && typeof data.payload === 'string') {
        setLastError(data.payload.slice(0, 220));
        recordStExtensionRuntimeError(extension.id, extension.displayName, data.payload);
      }
  });

  return (
    <div className="mt-2.5 overflow-hidden rounded-xl border border-pink-100 bg-slate-50/70">
      <div className="flex items-center justify-between border-b border-pink-100/80 bg-white/80 px-2.5 py-1.5 text-[9px] text-slate-500">
        <span>隔离沙盒面板（仅允许脚本，已物理隔离密钥与硬件）</span>
        <span className="font-mono text-[8px] text-pink-600">sandbox=&quot;allow-scripts&quot;</span>
      </div>
      {lastError && (
        <div className="border-b border-rose-100 bg-rose-50 px-2.5 py-1.5 text-[9px] font-bold text-rose-600">
          插件运行提示：{lastError}
        </div>
      )}
      <iframe
        key={documentId}
        ref={iframeRef}
        onLoad={bridge.onLoad}
        title={`st-extension-${extension.id}`}
        sandbox="allow-scripts"
        srcDoc={srcDoc}
        style={{ height: `${height}px` }}
        className="w-full border-0 bg-transparent"
      />
    </div>
  );
};

interface TavernExtensionsPanelProps {
  section: TavernEcosystemSection;
}

const placementBadgeText = (code: number): string => {
  if (code === 1) return '用户输入';
  if (code === 2) return 'AI 回复';
  if (code === 3) return '斜杠命令';
  if (code === 5) return '世界书';
  return `位置 ${code}`;
};

export const TavernExtensionsPanel: React.FC<TavernExtensionsPanelProps> = ({ section }) => {
  const [notice, setNotice] = useState('');
  const noticeTimerRef = useRef<number | null>(null);
  const isMountedRef = useRef(true);

  // 1. ST 前端插件宿主机 + 远程 MCP-over-HTTP 工具挂载
  const [stExtErrorVersion, setStExtErrorVersion] = useState(0);
  useEffect(() => {
    const onErrChanged = () => setStExtErrorVersion((v) => v + 1);
    window.addEventListener(TAVERN_ST_EXT_ERRORS_CHANGED_EVENT, onErrChanged);
    return () => window.removeEventListener(TAVERN_ST_EXT_ERRORS_CHANGED_EVENT, onErrChanged);
  }, []);
  const [extensions, setExtensions] = useState<InstalledStExtension[]>(() => loadInstalledStExtensions());
  const [extMasterState, setExtMasterState] = useState<TavernExtensionMasterState>(() => loadTavernExtensionMasterState());
  const [draftTestOpen, setDraftTestOpen] = useState(true);
  const [draftTestInput, setDraftTestInput] = useState('<status>好感: 65 | 心情: 开心</status>\n她微微抬眸看了你一眼。');
  const [expandedExtIds, setExpandedExtIds] = useState<Record<string, boolean>>({});
  const extZipRef = useRef<HTMLInputElement>(null);
  const [mcpServers, setMcpServers] = useState<TavernMcpServerConfig[]>(() => loadTavernMcpServers());
  const [mcpNameDraft, setMcpNameDraft] = useState('');
  const [mcpUrlDraft, setMcpUrlDraft] = useState('');
  const [mcpAuthDraft, setMcpAuthDraft] = useState('');
  const [mcpRememberAuth, setMcpRememberAuth] = useState(false);
  const [mcpDiscoveringId, setMcpDiscoveringId] = useState<string | null>(null);

  const handleAddMcpServer = () => {
    const url = mcpUrlDraft.trim();
    if (!url) return;
    const slug = (mcpNameDraft.trim() || `mcp_${mcpServers.length + 1}`).toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '') || `srv_${mcpServers.length + 1}`;
    const candidate: TavernMcpServerConfig = {
      id: `mcp_${Date.now().toString(36)}`,
      name: mcpNameDraft.trim() || `MCP 服务 ${mcpServers.length + 1}`,
      slug,
      url,
      enabled: true,
      ...(mcpAuthDraft.trim() ? { authHeader: mcpAuthDraft.trim() } : {}),
      rememberAuth: mcpRememberAuth,
      discoveredTools: [],
    };
    const saved = saveTavernMcpServers([candidate, ...mcpServers]);
    if (saved.length === mcpServers.length) {
      flashNotice('MCP Server 地址无效，请使用合法 http(s):// 地址');
      return;
    }
    setMcpServers(saved);
    setMcpNameDraft('');
    setMcpUrlDraft('');
    setMcpAuthDraft('');
    flashNotice(`已添加远程 MCP 服务「${candidate.name}」，点击「探测工具」即可发现远程工具`);
  };

  const handleDiscoverMcp = async (srv: TavernMcpServerConfig) => {
    if (mcpDiscoveringId) return;
    setMcpDiscoveringId(srv.id);
    try {
      const tools = await discoverTavernMcpTools(srv);
      if (!isMountedRef.current) return;
      const latest = loadTavernMcpServers();
      const updated = saveTavernMcpServers(latest.map((s) => (
        s.id === srv.id ? { ...s, discoveredTools: tools, lastSyncedAt: Date.now() } : s
      )));
      setMcpServers(updated);
      flashNotice(`已从「${srv.name}」发现 ${tools.length} 个远程 MCP 工具（开启工具调用后可用）`);
    } catch (err) {
      if (isMountedRef.current) {
        flashNotice(`探测「${srv.name}」失败：${err instanceof Error ? err.message : '连接异常'}`);
      }
    } finally {
      if (isMountedRef.current) setMcpDiscoveringId(null);
    }
  };

  useEffect(() => {
    isMountedRef.current = true;
    const onHydrated = () => {
      setExtensions(loadInstalledStExtensions());
      setStRegexScripts(loadGlobalStRegexScripts());
      setQrSets(loadTavernQuickReplySets());
      setAvailableCards(TavernStore.getInstance().getCards());
    };
    window.addEventListener(TAVERN_LARGE_STORAGE_HYDRATED_EVENT, onHydrated);
    return () => {
      isMountedRef.current = false;
      window.removeEventListener(TAVERN_LARGE_STORAGE_HYDRATED_EVENT, onHydrated);
    };
  }, []);

  // 2. ST 正则脚本 (regex_scripts) + 方案预设集
  const [stRegexScripts, setStRegexScripts] = useState<SillyTavernRegexScript[]>(() => loadGlobalStRegexScripts());
  const [regexPresets, setRegexPresets] = useState<TavernRegexPreset[]>(() => loadTavernRegexPresets());
  const [regexPresetNameInput, setRegexPresetNameInput] = useState('');
  const [regexDraft, setRegexDraft] = useState<SillyTavernRegexScript | null>(null);
  const regexDraftBaselineRef = useRef<string>('');
  const openRegexDraftSafely = (next: SillyTavernRegexScript | null): boolean => {
    if (regexDraft) {
      const isDirty = JSON.stringify(regexDraft) !== regexDraftBaselineRef.current;
      if (isDirty && typeof window !== 'undefined' && typeof window.confirm === 'function' && !window.confirm('当前 ST 正则脚本草稿有未保存修改，确定放弃吗？')) {
        return false;
      }
    }
    regexDraftBaselineRef.current = next ? JSON.stringify(next) : '';
    setRegexDraft(next);
    return true;
  };
  useOverlayBack(() => { openRegexDraftSafely(null); }, Boolean(regexDraft) && section === 'st_regex');
  const [regexQuery, setRegexQuery] = useState('');
  const stRegexFileRef = useRef<HTMLInputElement>(null);
  const [regexDebugInput, setRegexDebugInput] = useState('');
  const [regexDebugPlacement, setRegexDebugPlacement] = useState<'ai_output' | 'user_input' | 'world_info' | 'reasoning'>('ai_output');
  const [regexDebugMode, setRegexDebugMode] = useState<'display' | 'prompt'>('display');
  const [regexDebugDepth, setRegexDebugDepth] = useState<number>(0);
  const regexDebugTrace = useMemo(() => {
    if (!regexDebugInput) return null;
    const activeScripts = regexDraft ? [regexDraft] : stRegexScripts;
    return debugStRegexScripts(regexDebugInput, activeScripts, {
      placement: regexDebugPlacement,
      mode: regexDebugMode,
      depth: regexDebugDepth,
      macroContext: { char: '测试角色', user: '旅人' },
    });
  }, [regexDebugInput, regexDebugPlacement, regexDebugMode, regexDebugDepth, regexDraft, stRegexScripts]);

  // 3. Quick Replies
  const [qrSets, setQrSets] = useState<TavernQuickReplySet[]>(() => loadTavernQuickReplySets());
  const [newQrLabel, setNewQrLabel] = useState('');
  const [newQrMessage, setNewQrMessage] = useState('');
  const [newQrPreventAuto, setNewQrPreventAuto] = useState(false);
  const [editingQrDraft, setEditingQrDraft] = useState<{ setId: string; item: TavernQuickReplyItem } | null>(null);
  const qrDraftBaselineRef = useRef<string>('');
  const cloneQrItem = (item: TavernQuickReplyItem): TavernQuickReplyItem => ({
    ...item,
    children: item.children ? item.children.map((c) => ({ ...c })) : undefined,
  });
  const openQrDraftSafely = (next: { setId: string; item: TavernQuickReplyItem } | null): boolean => {
    if (editingQrDraft) {
      const isDirty = JSON.stringify(editingQrDraft) !== qrDraftBaselineRef.current;
      if (isDirty && typeof window !== 'undefined' && typeof window.confirm === 'function' && !window.confirm('当前快捷回复按钮草稿有未保存修改，确定放弃吗？')) {
        return false;
      }
    }
    qrDraftBaselineRef.current = next ? JSON.stringify(next) : '';
    setEditingQrDraft(next);
    return true;
  };
  useOverlayBack(() => { openQrDraftSafely(null); }, Boolean(editingQrDraft) && section === 'quick_replies');
  const [bindingSetId, setBindingSetId] = useState<string | null>(null);
  const [availableCards, setAvailableCards] = useState(() => TavernStore.getInstance().getCards());
  const qrFileRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const onCardsChanged = () => setAvailableCards(TavernStore.getInstance().getCards());
    window.addEventListener(TAVERN_CARDS_CHANGED_EVENT, onCardsChanged);
    return () => window.removeEventListener(TAVERN_CARDS_CHANGED_EVENT, onCardsChanged);
  }, []);

  useEffect(() => () => {
    if (noticeTimerRef.current !== null) window.clearTimeout(noticeTimerRef.current);
  }, []);

  const flashNotice = (msg: string) => {
    if (!isMountedRef.current) return;
    setNotice(msg);
    if (noticeTimerRef.current !== null) window.clearTimeout(noticeTimerRef.current);
    noticeTimerRef.current = window.setTimeout(() => {
      noticeTimerRef.current = null;
      setNotice('');
    }, 2800);
  };

  // --- ST Extensions handlers ---
  const commitExtensions = (next: InstalledStExtension[], msg?: string) => {
    if (!saveInstalledStExtensions(next)) {
      flashNotice('本地存储空间不足，插件保存失败');
      return;
    }
    setExtensions(next);
    if (msg) flashNotice(msg);
  };

  const handleImportExtensionZip = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;
    try {
      if (file.size > 12_000_000) throw new Error('插件包不能超过 12 MB');
      const parsed = await parseStExtensionZip(await file.arrayBuffer());
      const filtered = extensions.filter((item) => item.id !== parsed.id);
      if (filtered.length >= MAX_ST_EXTENSIONS) {
        throw new Error(`最多安装 ${MAX_ST_EXTENSIONS} 个 ST 插件`);
      }
      commitExtensions([parsed, ...filtered], `已安装 ST 插件「${parsed.displayName}」`);
      setExpandedExtIds((prev) => ({ ...prev, [parsed.id]: true }));
    } catch (error) {
      flashNotice(error instanceof Error ? error.message : 'ST 插件包解析失败');
    } finally {
      event.target.value = '';
    }
  };

  const handleUpdateExtensionSettings = (id: string, settings: Record<string, unknown>) => {
    setExtensions((prev) => {
      const next = prev.map((item) => (item.id === id ? { ...item, settings } : item));
      saveInstalledStExtensions(next);
      return next;
    });
  };

  const toggleExtensionEnabled = (ext: InstalledStExtension) => {
    const nextEnabled = !ext.enabled;
    if (!nextEnabled) clearStExtensionPromptsFor(ext.id);
    commitExtensions(
      extensions.map((item) => (item.id === ext.id ? { ...item, enabled: nextEnabled } : item)),
      `${ext.displayName} 已${nextEnabled ? '启用' : '停用'}`,
    );
  };

  const removeExtension = (ext: InstalledStExtension) => {
    if (!window.confirm(`确定卸载 ST 插件「${ext.displayName}」吗？`)) return;
    clearStExtensionPromptsFor(ext.id);
    commitExtensions(extensions.filter((item) => item.id !== ext.id), `已卸载「${ext.displayName}」`);
  };

  // --- ST Regex handlers ---
  const commitStRegex = (next: SillyTavernRegexScript[], msg?: string): boolean => {
    if (!saveGlobalStRegexScripts(next)) {
      flashNotice('本地存储失败，ST 正则脚本未保存');
      return false;
    }
    setStRegexScripts(loadGlobalStRegexScripts());
    if (msg) flashNotice(msg);
    return true;
  };

  const filteredStRegexScripts = useMemo(() => {
    const q = regexQuery.trim().toLowerCase();
    if (!q) return stRegexScripts;
    return stRegexScripts.filter((s) => (
      s.scriptName.toLowerCase().includes(q)
      || s.findRegex.toLowerCase().includes(q)
      || s.replaceString.toLowerCase().includes(q)
    ));
  }, [stRegexScripts, regexQuery]);

  const handleBulkToggleFilteredRegex = (nextDisabled: boolean) => {
    if (filteredStRegexScripts.length === 0) return;
    const idSet = new Set(filteredStRegexScripts.map((s) => s.id));
    const changed = stRegexScripts.filter((s) => idSet.has(s.id) && Boolean(s.disabled) !== nextDisabled).length;
    if (changed === 0) {
      flashNotice(nextDisabled ? '当前列表脚本已全部处于停用状态' : '当前列表脚本已全部处于启用状态');
      return;
    }
    commitStRegex(
      stRegexScripts.map((s) => (idSet.has(s.id) ? { ...s, disabled: nextDisabled } : s)),
      `已批量${nextDisabled ? '停用' : '启用'} ${changed} 条 ST 正则脚本`,
    );
  };

  const handleImportStRegex = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;
    try {
      if (file.size > 4_000_000) throw new Error('ST 正则文件不能超过 4 MB');
      const imported = importStRegexScripts(JSON.parse(await file.text()));
      if (imported.length === 0) throw new Error('未识别到有效的 SillyTavern regex_scripts');
      const byId = new Map(stRegexScripts.map((s) => [s.id, s]));
      let added = 0;
      imported.forEach((script) => {
        if (byId.size >= MAX_ST_REGEX_SCRIPTS && !byId.has(script.id)) return;
        byId.set(script.id, script);
        added += 1;
      });
      commitStRegex([...byId.values()], `已导入 ${added} 条 ST 正则脚本`);
    } catch (error) {
      flashNotice(error instanceof Error ? error.message : 'ST 正则导入失败');
    } finally {
      event.target.value = '';
    }
  };

  const handleExportAllStRegex = async () => {
    if (stRegexScripts.length === 0) {
      flashNotice('当前没有可导出的 ST 正则脚本');
      return;
    }
    try {
      const content = exportStRegexScriptsJson(stRegexScripts);
      await exportTextFile(
        `st-regex-scripts-${new Date().toISOString().slice(0, 10)}.json`,
        content,
        { dialogTitle: '导出 SillyTavern 正则脚本 JSON' },
      );
      flashNotice(`已导出 ${stRegexScripts.length} 条 SillyTavern 正则脚本`);
    } catch (error) {
      flashNotice(error instanceof Error ? error.message : 'ST 正则导出失败');
    }
  };

  // --- Quick Replies handlers ---
  const commitQrSets = (next: TavernQuickReplySet[], msg?: string): boolean => {
    if (!saveTavernQuickReplySets(next)) {
      flashNotice('快捷回复保存失败');
      return false;
    }
    setQrSets(loadTavernQuickReplySets());
    if (msg) flashNotice(msg);
    return true;
  };

  const handleImportQuickReplies = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;
    try {
      if (file.size > 2_000_000) throw new Error('快捷回复文件不能超过 2 MB');
      const imported = importSillyTavernQuickReplyJson(JSON.parse(await file.text()));
      if (imported.length === 0) throw new Error('未识别到有效的 Quick Replies 数据');
      const availableSlots = Math.max(0, MAX_QUICK_REPLY_SETS - qrSets.length);
      if (availableSlots === 0) {
        flashNotice(`快捷回复集已达上限（${MAX_QUICK_REPLY_SETS} 组），请先删除不需要的旧集合再导入`);
        return;
      }
      const accepted = imported.slice(0, availableSlots);
      const merged = [...accepted, ...qrSets];
      const suffix = accepted.length < imported.length ? `（已达 ${MAX_QUICK_REPLY_SETS} 组上限，略过 ${imported.length - accepted.length} 组）` : '';
      commitQrSets(merged, `已导入 ${accepted.length} 组快捷回复${suffix}`);
    } catch (error) {
      flashNotice(error instanceof Error ? error.message : 'Quick Replies 导入失败');
    } finally {
      event.target.value = '';
    }
  };

  const handleExportQuickReplySet = async (set: TavernQuickReplySet) => {
    try {
      const json = exportSillyTavernQuickReplyJson(set);
      const safeName = set.name.replace(/[\\/:*?"<>|]/g, '-').slice(0, 40) || 'quick-replies';
      await exportTextFile(`qr-${safeName}.json`, json, {
        dialogTitle: `导出快捷回复集 ${set.name}`,
      });
      flashNotice(`已导出快捷回复集「${set.name}」（ST QR v2 JSON）`);
    } catch (error) {
      flashNotice(error instanceof Error ? error.message : '快捷回复集导出失败');
    }
  };

  const handleSaveQrItemDraft = () => {
    if (!editingQrDraft) return;
    const label = editingQrDraft.item.label.trim().slice(0, 40);
    const message = editingQrDraft.item.message.trim().slice(0, 4000);
    const cleanChildren = (editingQrDraft.item.children || [])
      .map((c, idx) => ({
        id: c.id || `qrsub_${Date.now().toString(36)}_${idx}`,
        label: c.label.trim().slice(0, 40),
        message: c.message.trim().slice(0, 4000),
        ...(c.preventAutoExecute ? { preventAutoExecute: true } : {}),
      }))
      .filter((c) => c.label && c.message)
      .slice(0, 16);
    const cleanContextSets = (editingQrDraft.item.contextSets || [])
      .map((ref) => ({ set: (ref.set || '').trim().slice(0, 80), ...(ref.isChained ? { isChained: true } : {}) }))
      .filter((ref) => Boolean(ref.set))
      .slice(0, 16);
    if (!label || (!message && cleanChildren.length === 0 && cleanContextSets.length === 0)) {
      flashNotice('请填写按钮名称与指令内容（或添加至少一条子菜单项/级联快捷集）');
      return;
    }
    const cleanItem: TavernQuickReplyItem = {
      id: editingQrDraft.item.id,
      label,
      message,
      ...(editingQrDraft.item.title?.trim() ? { title: editingQrDraft.item.title.trim().slice(0, 120) } : {}),
      ...(editingQrDraft.item.preventAutoExecute ? { preventAutoExecute: true } : {}),
      ...(editingQrDraft.item.isHidden ? { isHidden: true } : {}),
      ...(cleanChildren.length > 0 ? { children: cleanChildren } : {}),
      ...(cleanContextSets.length > 0 ? { contextSets: cleanContextSets } : {}),
      ...(editingQrDraft.item.executeOnStartup ? { executeOnStartup: true } : {}),
      ...(editingQrDraft.item.executeOnUser ? { executeOnUser: true } : {}),
      ...(editingQrDraft.item.executeOnAi ? { executeOnAi: true } : {}),
      ...(editingQrDraft.item.executeBeforeGeneration ? { executeBeforeGeneration: true } : {}),
      ...(editingQrDraft.item.color ? { color: editingQrDraft.item.color } : {}),
      ...(editingQrDraft.item.executeOnChatChange ? { executeOnChatChange: true } : {}),
      ...(editingQrDraft.item.executeOnNewChat ? { executeOnNewChat: true } : {}),
      ...(editingQrDraft.item.executeOnGroupMemberDraft ? { executeOnGroupMemberDraft: true } : {}),
      ...(editingQrDraft.item.automationId?.trim() ? { automationId: editingQrDraft.item.automationId.trim().slice(0, 80) } : {}),
    };
    if (commitQrSets(
      qrSets.map((s) => (
        s.id === editingQrDraft.setId
          ? {
              ...s,
              items: s.items.map((it) => (it.id === cleanItem.id ? cleanItem : it)),
              updatedAt: Date.now(),
            }
          : s
      )),
      `已更新快捷按钮「${label}」`,
    )) {
      setEditingQrDraft(null);
    }
  };

  const handleAddQuickReplyButton = () => {
    const label = newQrLabel.trim();
    const message = newQrMessage.trim();
    if (!label || !message) {
      flashNotice('请填写按钮名称与发送内容');
      return;
    }
    const customSetId = 'qrset_custom_default';
    const existing = qrSets.find((s) => s.id === customSetId);
    if (!existing && qrSets.length >= MAX_QUICK_REPLY_SETS) {
      flashNotice(`快捷回复集已达上限（${MAX_QUICK_REPLY_SETS} 组），请先删除一组后再新建按钮`);
      return;
    }
    const newItem = {
      id: `qr_${Date.now().toString(36)}`,
      label: label.slice(0, 40),
      message: message.slice(0, 4000),
      ...(newQrPreventAuto ? { preventAutoExecute: true } : {}),
    };
    const nextSets = existing
      ? qrSets.map((s) => (s.id === customSetId ? { ...s, items: [...s.items, newItem], updatedAt: Date.now() } : s))
      : [{ id: customSetId, name: '常用快捷指令', enabled: true, items: [newItem], updatedAt: Date.now() }, ...qrSets];
    if (commitQrSets(nextSets, `已添加快捷按钮「${label}」`)) {
      setNewQrLabel('');
      setNewQrMessage('');
      setNewQrPreventAuto(false);
    }
  };

  const handleSaveRegexDraft = () => {
    if (!regexDraft) return;
    if (!regexDraft.scriptName.trim() || !regexDraft.findRegex.trim()) {
      flashNotice('请填写脚本名称和正则表达式');
      return;
    }
    const placement = regexDraft.placement.length > 0 ? regexDraft.placement : [2];
    const clean: SillyTavernRegexScript = {
      ...regexDraft,
      scriptName: regexDraft.scriptName.trim().slice(0, 100),
      findRegex: regexDraft.findRegex.trim().slice(0, 2000),
      placement,
    };
    const exists = stRegexScripts.some((s) => s.id === clean.id);
    if (!exists && stRegexScripts.length >= MAX_ST_REGEX_SCRIPTS) {
      flashNotice(`最多保存 ${MAX_ST_REGEX_SCRIPTS} 条 ST 正则脚本`);
      return;
    }
    const next = exists
      ? stRegexScripts.map((s) => (s.id === clean.id ? clean : s))
      : [clean, ...stRegexScripts];
    if (commitStRegex(next, exists ? 'ST 正则脚本已更新' : 'ST 正则脚本已创建')) {
      setRegexDraft(null);
    }
  };

  const handleRemoveQuickReplyItem = (setId: string, itemId: string): boolean => {
    const targetSet = qrSets.find((s) => s.id === setId);
    const targetItem = targetSet?.items.find((it) => it.id === itemId);
    const willRemoveWholeSet = Boolean(targetSet && targetSet.items.length <= 1);
    const confirmMsg = willRemoveWholeSet
      ? `「${targetItem?.label || '该按钮'}」是快捷组「${targetSet?.name || ''}」的最后一条按钮，移除后将一并删除整个快捷组，确定继续吗？`
      : `确定移除快捷按钮「${targetItem?.label || '未命名'}」吗？`;
    if (typeof window !== 'undefined' && typeof window.confirm === 'function' && !window.confirm(confirmMsg)) {
      return false;
    }
    const next = qrSets
      .map((s) => (s.id === setId ? { ...s, items: s.items.filter((it) => it.id !== itemId), updatedAt: Date.now() } : s))
      .filter((s) => s.items.length > 0);
    commitQrSets(next, willRemoveWholeSet ? '已移除按钮并清理空快捷组' : '已移除快捷按钮');
    return true;
  };

  const handleToggleQrSetCardBinding = (setId: string, cardId: string) => {
    const next = qrSets.map((s) => {
      if (s.id !== setId) return s;
      const current = s.boundCardIds || [];
      const updated = current.includes(cardId)
        ? current.filter((id) => id !== cardId)
        : [...current, cardId];
      return { ...s, boundCardIds: updated.length > 0 ? updated : undefined, updatedAt: Date.now() };
    });
    commitQrSets(next, '已更新角色卡绑定范围');
  };

  return (
    <div className="space-y-4 text-[#263247]">
      {notice && (
        <div className="flex items-center gap-1.5 rounded-2xl border border-emerald-200 bg-emerald-50 px-3.5 py-2 text-[10px] font-bold text-emerald-700">
          <Check className="h-3.5 w-3.5 shrink-0" />
          <span>{notice}</span>
        </div>
      )}

      {(section === 'plugins' || section === 'st_regex' || section === 'quick_replies') && (
        <section className={`rounded-2xl border p-3 transition ${
          extMasterState.paused
            ? 'border-amber-300 bg-amber-50/90'
            : 'border-slate-200/80 bg-white/90'
        }`}>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-1.5 text-[11px] font-black text-slate-800">
                <Power className={`h-3.5 w-3.5 ${extMasterState.paused ? 'text-amber-600' : 'text-emerald-600'}`} />
                <span>扩展全局安全总开关（ST 1.16 Master Toggle）</span>
                {extMasterState.paused && (
                  <span className="rounded-full bg-amber-500 px-1.5 py-0.5 text-[8.5px] font-black text-white">已全局暂停</span>
                )}
              </div>
              <p className="mt-0.5 text-[9.5px] text-slate-500">
                {extMasterState.paused
                  ? '排障安全模式生效中：已暂时跳过所选扩展子系统，恢复后将完整保留每条规则原本的开关状态。'
                  : '遇到角色卡排版异常或脚本冲突时，可一键全局暂停扩展做对照排障，无需逐条关闭。'}
              </p>
            </div>
            <button
              type="button"
              onClick={() => {
                const next = saveTavernExtensionMasterState({ paused: !extMasterState.paused });
                setExtMasterState(next);
                flashNotice(next.paused ? '已开启扩展安全暂停模式（保留所有单条配置）' : '已恢复全部酒馆扩展运行');
              }}
              className={`shrink-0 rounded-xl px-3 py-1.5 text-[10px] font-black shadow-xs transition ${
                extMasterState.paused
                  ? 'bg-emerald-600 text-white hover:bg-emerald-700'
                  : 'border border-amber-300 bg-amber-50 text-amber-800 hover:bg-amber-100'
              }`}
            >
              {extMasterState.paused ? '一键恢复扩展' : '一键全局暂停'}
            </button>
          </div>
          {extMasterState.paused && (
            <div className="mt-2 flex flex-wrap gap-3 border-t border-amber-200/80 pt-2 text-[9.5px] font-bold text-amber-900">
              {([
                ['pauseRegex', '暂停 ST 正则'],
                ['pauseQuickReplies', '暂停 QR 自动钩子'],
                ['pauseMcp', '暂停远程 MCP 工具'],
                ['pausePlugins', '暂停 ST 插件注入'],
              ] as const).map(([key, label]) => (
                <label key={key} className="inline-flex items-center gap-1 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={extMasterState[key]}
                    onChange={(e) => setExtMasterState(saveTavernExtensionMasterState({ [key]: e.target.checked }))}
                    className="h-3 w-3 accent-amber-600"
                  />
                  <span>{label}</span>
                </label>
              ))}
            </div>
          )}
        </section>
      )}

      {section === 'plugins' && (
        <>
          <input ref={extZipRef} type="file" accept=".zip,application/zip" onChange={handleImportExtensionZip} className="hidden" />
          <section className="rounded-[26px] border border-pink-200 bg-gradient-to-br from-[#fff5f9] via-white to-[#f6f5ff] p-4 shadow-[0_12px_30px_rgba(147,51,106,0.08)]">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 className="flex items-center gap-1.5 text-sm font-black text-[#6f234b]">
                  <Puzzle className="h-4 w-4 text-pink-500" />
                  SillyTavern 前端插件宿主机
                </h3>
                <p className="mt-1 text-[10px] leading-relaxed text-[#7c5368]">
                  支持导入标准 ST 插件 <code>.zip</code>（含 <code>manifest.json</code>）。内置 <code>SillyTavern.getContext()</code>、<code>eventSource</code>、<code>setExtensionPrompt</code>、<code>TavernHelper</code> 与轻量 jQuery 兼容层。
                </p>
              </div>
              <button
                type="button"
                disabled={extensions.length >= MAX_ST_EXTENSIONS}
                onClick={() => extZipRef.current?.click()}
                className="flex shrink-0 items-center gap-1 rounded-xl bg-pink-500 px-3 py-2 text-[10px] font-black text-white shadow-sm disabled:opacity-40"
              >
                <FileUp className="h-3.5 w-3.5" />
                导入 .zip
              </button>
            </div>
            <div className="mt-2.5 rounded-xl bg-amber-50 px-3 py-2 text-[9px] leading-relaxed text-amber-800">
              安全沙盒隔离：第三方插件运行在独立无同源权限的 iframe 沙盒内，无法读取你的 API Key、本地隐私记录或蓝牙硬件控制接口。
            </div>
          </section>

          <section className="space-y-2.5">
            <div className="flex items-center justify-between px-1">
              <h4 className="text-xs font-black text-[#6f234b]">已安装插件 ({extensions.length}/{MAX_ST_EXTENSIONS})</h4>
            </div>
            {extensions.map((ext) => {
              const expanded = Boolean(expandedExtIds[ext.id]);
              void stExtErrorVersion;
              const extErrors = getStExtensionRuntimeErrors(ext.id);
              return (
                <article
                  key={ext.id}
                  className={`rounded-2xl border p-3.5 ${ext.enabled ? 'border-pink-200 bg-white' : 'border-slate-200 bg-slate-50 opacity-65'}`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <h5 className="text-xs font-black text-[#53213c]">{ext.displayName}</h5>
                        <span className="rounded bg-pink-50 px-1.5 py-0.5 text-[8px] font-bold text-pink-700">v{ext.version}</span>
                        {ext.author && <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[8px] font-bold text-slate-500">{ext.author}</span>}
                        {extErrors.length > 0 && (
                          <span
                            data-testid="st-ext-error-badge"
                            className="rounded-full bg-rose-100 px-1.5 py-0.5 text-[8px] font-black text-rose-700"
                          >
                            ⚠ {extErrors.length} 条异常
                          </span>
                        )}
                      </div>
                      {ext.description && <p className="mt-1 text-[10px] leading-relaxed text-slate-500">{ext.description}</p>}
                    </div>
                    <div className="flex shrink-0 items-center gap-1">
                      <button
                        type="button"
                        onClick={() => setExpandedExtIds((prev) => ({ ...prev, [ext.id]: !prev[ext.id] }))}
                        className="rounded-lg border border-pink-100 bg-pink-50/70 px-2 py-1 text-[9px] font-black text-pink-700"
                      >
                        {expanded ? '收起面板' : '插件面板'}
                      </button>
                      <button
                        type="button"
                        onClick={() => toggleExtensionEnabled(ext)}
                        aria-label={`${ext.enabled ? '停用' : '启用'} ${ext.displayName}`}
                        className={`rounded-lg border p-1.5 ${ext.enabled ? 'border-emerald-200 bg-emerald-50 text-emerald-600' : 'border-slate-200 bg-white text-slate-400'}`}
                      >
                        <Power className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => removeExtension(ext)}
                        aria-label={`卸载 ${ext.displayName}`}
                        className="rounded-lg border border-rose-100 bg-white p-1.5 text-rose-500"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                  {extErrors.length > 0 && (
                    <div className="mt-2 rounded-xl border border-rose-200 bg-rose-50/75 p-2 text-[9.5px] text-rose-700 space-y-1">
                      <div className="flex items-center justify-between">
                        <span className="font-black">最近运行错误（{extErrors.length}）</span>
                        <button
                          type="button"
                          onClick={() => clearStExtensionRuntimeErrors(ext.id)}
                          className="rounded px-1.5 py-0.5 text-[8.5px] font-bold text-rose-600 hover:bg-rose-100"
                        >
                          清空日志
                        </button>
                      </div>
                      <div className="max-h-24 space-y-1 overflow-y-auto font-mono text-[9px]">
                        {extErrors.slice(0, 5).map((err) => (
                          <div key={err.id} className="truncate">
                            [{new Date(err.timestamp).toLocaleTimeString('zh-CN', { hour12: false })}] {err.message}
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                  {ext.enabled && expanded && (
                    <StExtensionSandboxCard
                      extension={ext}
                      onUpdateSettings={handleUpdateExtensionSettings}
                      onNotice={flashNotice}
                    />
                  )}
                </article>
              );
            })}
            {extensions.length === 0 && (
              <div className="rounded-2xl border border-dashed border-pink-200 bg-white p-7 text-center text-[10px] text-slate-500">
                还没有安装 SillyTavern 前端插件。点击右上角导入包含 <code>manifest.json</code> 的插件 <code>.zip</code> 包即可启用。
              </div>
            )}
          </section>

          {/* 远程 MCP-over-HTTP 工具挂载（ST 1.19+ Tool Calling 扩展） */}
          <section className="rounded-[26px] border border-teal-200 bg-gradient-to-br from-teal-50/70 via-white to-cyan-50/50 p-4 space-y-3 shadow-[0_10px_24px_rgba(13,148,136,0.06)]">
            <div>
              <h4 className="text-xs font-black text-teal-900">🔌 远程 MCP-over-HTTP 工具挂载 ({mcpServers.length}/{MAX_TAVERN_MCP_SERVERS})</h4>
              <p className="mt-1 text-[10px] leading-relaxed text-slate-600">
                接入支持 JSON-RPC 2.0 Streamable HTTP 的远程 MCP Server（如自建 RPG 规则服、天气/检索工具）。在「模型 API」开启原生工具调用后，角色会自动获得这些安全隔离的外部工具。
              </p>
            </div>
            <div className="space-y-1.5 rounded-2xl border border-teal-100 bg-white p-3">
              <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
                <input
                  type="text"
                  value={mcpNameDraft}
                  onChange={(e) => setMcpNameDraft(e.target.value)}
                  placeholder="服务名称（如 DND 规则服）"
                  className="rounded-xl border border-teal-200 px-2.5 py-1.5 text-[10.5px]"
                />
                <input
                  type="url"
                  value={mcpUrlDraft}
                  onChange={(e) => setMcpUrlDraft(e.target.value)}
                  placeholder="MCP Endpoint (http://127.0.0.1:8787/mcp 或 https://...)"
                  className="rounded-xl border border-teal-200 px-2.5 py-1.5 font-mono text-[10.5px]"
                />
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <input
                  type="password"
                  autoComplete="off"
                  value={mcpAuthDraft}
                  onChange={(e) => setMcpAuthDraft(e.target.value)}
                  placeholder="可选 Bearer Token / Authorization"
                  className="min-w-[160px] flex-1 rounded-xl border border-teal-200 px-2.5 py-1 text-[10px]"
                />
                <label className="inline-flex items-center gap-1 text-[9.5px] font-bold text-slate-600">
                  <input
                    type="checkbox"
                    checked={mcpRememberAuth}
                    onChange={(e) => setMcpRememberAuth(e.target.checked)}
                    className="accent-teal-600"
                  />
                  记住鉴权
                </label>
                <button
                  type="button"
                  disabled={!mcpUrlDraft.trim() || mcpServers.length >= MAX_TAVERN_MCP_SERVERS}
                  onClick={handleAddMcpServer}
                  className="rounded-xl bg-teal-600 px-3 py-1.5 text-[10px] font-black text-white shadow-xs hover:bg-teal-700 disabled:opacity-45"
                >
                  添加 MCP
                </button>
              </div>
            </div>
            {mcpServers.length > 0 && (
              <div className="space-y-2">
                {mcpServers.map((srv) => (
                  <div key={srv.id} className={`rounded-2xl border p-3 space-y-1.5 ${srv.enabled ? 'border-teal-200 bg-white' : 'border-slate-200 bg-slate-50 opacity-65'}`}>
                    <div className="flex items-center justify-between gap-2">
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5 text-[11px] font-black text-slate-800">
                          <span className="truncate">{srv.name}</span>
                          <span className="rounded bg-teal-50 px-1.5 py-0.5 font-mono text-[8.5px] text-teal-700">
                            {srv.discoveredTools.length} 工具
                          </span>
                        </div>
                        <div className="truncate font-mono text-[9px] text-slate-400">{srv.url}</div>
                      </div>
                      <div className="flex shrink-0 items-center gap-1">
                        <button
                          type="button"
                          disabled={mcpDiscoveringId === srv.id}
                          onClick={() => void handleDiscoverMcp(srv)}
                          className="rounded-lg border border-teal-200 bg-teal-50 px-2 py-1 text-[9.5px] font-bold text-teal-700 hover:bg-teal-100 disabled:opacity-50"
                        >
                          {mcpDiscoveringId === srv.id ? '探测中…' : '探测工具'}
                        </button>
                        <button
                          type="button"
                          onClick={() => setMcpServers(saveTavernMcpServers(mcpServers.map((s) => (s.id === srv.id ? { ...s, enabled: !s.enabled } : s))))}
                          className={`rounded-lg border px-2 py-1 text-[9.5px] font-bold ${srv.enabled ? 'border-emerald-200 bg-emerald-50 text-emerald-700' : 'border-slate-200 bg-white text-slate-500'}`}
                        >
                          {srv.enabled ? '已启用' : '已停用'}
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            if (typeof window !== 'undefined' && !window.confirm(`确定移除 MCP 服务器「${srv.name}」吗？（其端点与鉴权配置将一并清除）`)) {
                              return;
                            }
                            setMcpServers(saveTavernMcpServers(mcpServers.filter((s) => s.id !== srv.id)));
                          }}
                          aria-label={`移除 MCP ${srv.name}`}
                          className="rounded-lg border border-rose-100 bg-white p-1 text-rose-500 hover:bg-rose-50"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                    {srv.discoveredTools.length > 0 && (
                      <div className="flex flex-wrap gap-1 pt-0.5">
                        {srv.discoveredTools.map((t) => (
                          <span key={t.name} title={t.description} className="rounded-md border border-teal-100 bg-teal-50/70 px-1.5 py-0.5 font-mono text-[9px] text-teal-800">
                            {t.name}
                          </span>
                        ))}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </section>
        </>
      )}

      {section === 'st_regex' && (
        <Suspense fallback={<div className="rounded-2xl border border-violet-100 bg-white/80 p-6 text-center text-[11px] font-bold text-violet-600">正在加载 ST 正则脚本编辑器…</div>}>
          <TavernExtensionsRegexSection ctx={{ commitStRegex, draftTestInput, draftTestOpen, filteredStRegexScripts, flashNotice, handleBulkToggleFilteredRegex, handleExportAllStRegex, handleImportStRegex, handleSaveRegexDraft, openRegexDraftSafely, placementBadgeText, regexDebugDepth, regexDebugInput, regexDebugMode, regexDebugPlacement, regexDebugTrace, regexDraft, regexPresetNameInput, regexPresets, regexQuery, setDraftTestInput, setDraftTestOpen, setNotice, setRegexDebugDepth, setRegexDebugInput, setRegexDebugMode, setRegexDebugPlacement, setRegexDraft, setRegexPresetNameInput, setRegexPresets, setRegexQuery, setStRegexScripts, stRegexFileRef, stRegexScripts }} />
        </Suspense>
      )}

      {section === 'quick_replies' && (
        <Suspense fallback={<div className="rounded-2xl border border-amber-100 bg-white/80 p-6 text-center text-[11px] font-bold text-amber-600">正在加载快捷回复栏编辑器…</div>}>
          <TavernExtensionsQrSection ctx={{ availableCards, bindingSetId, cloneQrItem, commitQrSets, editingQrDraft, flashNotice, handleAddQuickReplyButton, handleExportQuickReplySet, handleImportQuickReplies, handleRemoveQuickReplyItem, handleSaveQrItemDraft, handleToggleQrSetCardBinding, newQrLabel, newQrMessage, newQrPreventAuto, openQrDraftSafely, qrDraftBaselineRef, qrFileRef, qrSets, setBindingSetId, setEditingQrDraft, setNewQrLabel, setNewQrMessage, setNewQrPreventAuto, setNotice }} />
        </Suspense>
      )}

      {section === 'vector' && (
        <Suspense fallback={<div className="rounded-2xl border border-emerald-100 bg-white/80 p-6 text-center text-[11px] font-bold text-emerald-600">正在加载向量语义记忆配置…</div>}>
          <TavernExtensionsVectorSection flashNotice={flashNotice} />
        </Suspense>
      )}

      {(section === 'translation' || section === 'custom_tts') && (
        <Suspense fallback={<div className="rounded-2xl border border-sky-100 bg-white/80 p-6 text-center text-[11px] font-bold text-sky-600">正在加载媒体与语言扩展配置…</div>}>
          <TavernExtensionsMediaSection mode={section} availableCards={availableCards} flashNotice={flashNotice} />
        </Suspense>
      )}
    </div>
  );
};
