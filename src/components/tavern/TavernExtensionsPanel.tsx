import { createTavernDocumentId } from '../../core/tavern/tavernDocumentBridge';
import { useTavernDocumentBridge } from './useTavernDocumentBridge';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Brain,
  Check,
  Code2,
  Copy,
  Download,
  Eye,
  EyeOff,
  FileUp,
  FlaskConical,
  Languages,
  Layers,
  MessageSquarePlus,
  Pencil,
  Plus,
  Power,
  Puzzle,
  Save,
  Search,
  Trash2,
  Volume2,
  X,
} from 'lucide-react';
import { TAVERN_CARDS_CHANGED_EVENT, TavernStore } from '../../core/tavern/tavernData';
import { TAVERN_LARGE_STORAGE_HYDRATED_EVENT } from '../../core/tavern/tavernLargeStorage';
import { parseCustomModelApiBaseUrl, parseLocalNetworkApiBaseUrl } from '../../core/apiBaseUrl';
import {
  InstalledStExtension,
  MAX_ST_EXTENSIONS,
  buildStExtensionSandboxDoc,
  clearStExtensionPromptsFor,
  loadInstalledStExtensions,
  parseStExtensionZip,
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
  loadTavernTextBlipConfig,
  playTavernTextBlip,
  saveTavernTextBlipConfig,
  type TavernBlipWaveform,
  type TavernTextBlipConfig,
} from '../../core/tavern/tavernTextBlip';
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
import {
  TavernVectorConfig,
  buildVectorSummaryPrompt,
  clearTavernVectorIndex,
  collectWorldbookVectorCandidates,
  DEFAULT_VECTOR_SUMMARY_PROMPT,
  getTavernVectorIndexStats,
  clearAllTavernVectorCacheAsync,
  getTavernVectorCacheStatsAsync,
  loadTavernVectorConfig,
  saveTavernVectorConfig,
  vectorizeChatMessagesBatch,
  vectorizeWorldbookEntriesBatch,
  type TavernVectorIndexStats,
} from '../../core/tavern/tavernVectorMemory';
import { LLMClient } from '../../core/ai/llmClient';
import { useAppStore } from '../../store/useAppStore';
import { loadTavernWorldbooks } from '../../core/tavern/tavernWorldbooks';
import { loadChatWorldbookIds } from '../../core/tavern/tavernData';
import {
  TavernTranslationConfig,
  TavernTranslationQuickMode,
  applyTranslationQuickMode,
  getTranslationQuickMode,
  loadTavernTranslationConfig,
  saveTavernTranslationConfig,
} from '../../core/tavern/tavernTranslator';
import {
  TAVERN_CAPTION_PRESETS,
  type TavernCaptionPresetId,
  type TavernImageCaptionConfig,
  loadTavernImageCaptionConfig,
  saveTavernImageCaptionConfig,
} from '../../core/tavern/tavernImageCaption';
import {
  TAVERN_CUSTOM_TTS_PROVIDER_META,
  TavernCustomTtsConfig,
  TavernCustomTtsProvider,
  getCustomTtsCredentialScope,
  loadTavernCustomTtsConfig,
  saveTavernCustomTtsConfig,
  speakWithCustomTts,
  stopCustomTtsPlayback,
} from '../../core/tavern/tavernCustomTts';

export type TavernEcosystemSection = 'plugins' | 'st_regex' | 'quick_replies' | 'vector' | 'translation' | 'custom_tts';

const getVectorCredentialScope = (baseUrl: string): string => {
  const trimmed = String(baseUrl || '').trim();
  if (!trimmed) return '';
  const normalized = parseLocalNetworkApiBaseUrl(trimmed) || parseCustomModelApiBaseUrl(trimmed);
  if (!normalized) return trimmed.toLowerCase();
  try {
    return new URL(normalized).origin.toLowerCase();
  } catch {
    return normalized.toLowerCase();
  }
};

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
  const [captionConfig, setCaptionConfig] = useState<TavernImageCaptionConfig>(() => loadTavernImageCaptionConfig());
  const noticeTimerRef = useRef<number | null>(null);
  const isMountedRef = useRef(true);

  // 1. ST 前端插件宿主机 + 远程 MCP-over-HTTP 工具挂载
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
      const updated = saveTavernMcpServers(mcpServers.map((s) => (
        s.id === srv.id ? { ...s, discoveredTools: tools, lastSyncedAt: Date.now() } : s
      )));
      setMcpServers(updated);
      flashNotice(`已从「${srv.name}」发现 ${tools.length} 个远程 MCP 工具（开启工具调用后可用）`);
    } catch (err) {
      flashNotice(`探测「${srv.name}」失败：${err instanceof Error ? err.message : '连接异常'}`);
    } finally {
      setMcpDiscoveringId(null);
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
  const [blipConfig, setBlipConfig] = useState<TavernTextBlipConfig>(() => loadTavernTextBlipConfig());
  const [regexDraft, setRegexDraft] = useState<SillyTavernRegexScript | null>(null);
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
  const [bindingSetId, setBindingSetId] = useState<string | null>(null);
  const [availableCards, setAvailableCards] = useState(() => TavernStore.getInstance().getCards());
  const qrFileRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const onCardsChanged = () => setAvailableCards(TavernStore.getInstance().getCards());
    window.addEventListener(TAVERN_CARDS_CHANGED_EVENT, onCardsChanged);
    return () => window.removeEventListener(TAVERN_CARDS_CHANGED_EVENT, onCardsChanged);
  }, []);

  // 4. 向量语义记忆 (Embedding RAG)
  const [vectorConfig, setVectorConfig] = useState<TavernVectorConfig>(() => loadTavernVectorConfig());
  const [showVectorKey, setShowVectorKey] = useState(false);
  const [vectorStats, setVectorStats] = useState<TavernVectorIndexStats | null>(null);
  const [vectorizing, setVectorizing] = useState(false);
  const [vectorProgress, setVectorProgress] = useState<{
    done: number;
    total: number;
    newlyEmbedded: number;
    summarized?: number;
    stage?: 'scanning' | 'summarizing' | 'embedding';
  } | null>(null);
  const vectorizeControllerRef = useRef<AbortController | null>(null);

  const refreshVectorStats = async () => {
    const activeId = TavernStore.getInstance().getActiveCard()?.id;
    const stats = await getTavernVectorIndexStats(activeId);
    if (isMountedRef.current) setVectorStats(stats);
  };

  useEffect(() => {
    void refreshVectorStats();
  }, [section]);

  // 5. 内置双语翻译
  const [translationConfig, setTranslationConfig] = useState<TavernTranslationConfig>(() => loadTavernTranslationConfig());

  // 6. 自定义通用 TTS + 流式分句语音
  const [customTtsConfig, setCustomTtsConfig] = useState<TavernCustomTtsConfig>(() => loadTavernCustomTtsConfig());
  const [showTtsKey, setShowTtsKey] = useState(false);
  const [ttsTesting, setTtsTesting] = useState(false);

  useEffect(() => () => {
    if (noticeTimerRef.current !== null) window.clearTimeout(noticeTimerRef.current);
    vectorizeControllerRef.current?.abort();
    stopCustomTtsPlayback();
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
    if (!label || (!message && cleanChildren.length === 0)) {
      flashNotice('请填写按钮名称与指令内容（或添加至少一条子菜单项）');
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
      ...(editingQrDraft.item.executeOnStartup ? { executeOnStartup: true } : {}),
      ...(editingQrDraft.item.executeOnUser ? { executeOnUser: true } : {}),
      ...(editingQrDraft.item.executeOnAi ? { executeOnAi: true } : {}),
      ...(editingQrDraft.item.executeBeforeGeneration ? { executeBeforeGeneration: true } : {}),
      ...(editingQrDraft.item.color ? { color: editingQrDraft.item.color } : {}),
      ...(editingQrDraft.item.executeOnChatChange ? { executeOnChatChange: true } : {}),
      ...(editingQrDraft.item.executeOnNewChat ? { executeOnNewChat: true } : {}),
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

  const handleRemoveQuickReplyItem = (setId: string, itemId: string) => {
    const next = qrSets
      .map((s) => (s.id === setId ? { ...s, items: s.items.filter((it) => it.id !== itemId), updatedAt: Date.now() } : s))
      .filter((s) => s.items.length > 0);
    commitQrSets(next, '已移除快捷按钮');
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

  // --- Vector RAG handlers ---
  const handleSaveVectorConfig = () => {
    const saved = saveTavernVectorConfig(vectorConfig);
    setVectorConfig(saved);
    flashNotice(saved.enabled ? '向量语义记忆已启用并保存' : '向量语义记忆配置已保存');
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
                          onClick={() => setMcpServers(saveTavernMcpServers(mcpServers.filter((s) => s.id !== srv.id)))}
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
        <>
          <input ref={stRegexFileRef} type="file" accept=".json,application/json" onChange={handleImportStRegex} className="hidden" />
          <section className="rounded-[26px] border border-violet-200 bg-gradient-to-br from-[#f6f3ff] via-white to-[#fdf4ff] p-4 shadow-[0_12px_30px_rgba(91,33,182,0.08)]">
            <div className="flex flex-wrap items-start justify-between gap-2.5">
              <div className="min-w-0 flex-1">
                <h3 className="flex items-center gap-1.5 text-sm font-black text-[#4c2479]">
                  <Code2 className="h-4 w-4 shrink-0 text-violet-500" />
                  SillyTavern 正则脚本 (regex_scripts)
                </h3>
                <p className="mt-1 text-[10px] leading-relaxed text-[#6b5384]">
                  原生兼容 ST 导出的正则 JSON 与角色卡内置 <code>extensions.regex_scripts</code>。支持 <code>markdownOnly</code>（仅美化渲染，含 HTML 状态栏卡片沙盒）与 <code>promptOnly</code>（仅改写提示词）。
                </p>
              </div>
              <div className="flex flex-wrap shrink-0 items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setRegexDraft({
                    id: `st_rx_${Date.now().toString(36)}`,
                    scriptName: '',
                    findRegex: '',
                    replaceString: '',
                    trimStrings: [],
                    placement: [2],
                    disabled: false,
                    markdownOnly: true,
                    promptOnly: false,
                  })}
                  className="flex items-center gap-1 whitespace-nowrap rounded-xl border border-violet-200 bg-white px-2.5 py-2 text-[10px] font-black text-violet-700 shadow-xs"
                >
                  <Plus className="h-3.5 w-3.5" />
                  新建
                </button>
                <button
                  type="button"
                  onClick={() => stRegexFileRef.current?.click()}
                  className="flex items-center gap-1 whitespace-nowrap rounded-xl bg-violet-600 px-3 py-2 text-[10px] font-black text-white shadow-sm"
                >
                  <FileUp className="h-3.5 w-3.5" />
                  导入 JSON
                </button>
                {stRegexScripts.length > 0 && (
                  <button
                    type="button"
                    onClick={() => void handleExportAllStRegex()}
                    className="flex items-center gap-1 whitespace-nowrap rounded-xl border border-violet-200 bg-white px-2.5 py-2 text-[10px] font-black text-violet-700 shadow-xs hover:bg-violet-50"
                  >
                    <Download className="h-3.5 w-3.5" />
                    导出 JSON
                  </button>
                )}
              </div>
            </div>
          </section>

          {regexDraft && (
            <section className="space-y-2.5 rounded-2xl border-2 border-violet-300 bg-[#fbf8ff] p-3.5">
              <div className="flex items-center justify-between">
                <h4 className="text-xs font-black text-[#4c2479]">
                  {stRegexScripts.some((s) => s.id === regexDraft.id) ? '编辑' : '新建'} ST 正则脚本
                </h4>
                <button type="button" onClick={() => setRegexDraft(null)} aria-label="关闭正则编辑" className="text-slate-400 hover:text-slate-700">
                  <X className="h-4 w-4" />
                </button>
              </div>
              <input
                value={regexDraft.scriptName}
                onChange={(e) => setRegexDraft({ ...regexDraft, scriptName: e.target.value })}
                maxLength={100}
                placeholder="脚本名称（例如：剥离历史状态栏 / 美化状态卡片）"
                className="w-full rounded-xl border border-violet-100 bg-white px-2.5 py-2 text-xs font-bold"
              />
              <label className="block text-[9.5px] font-bold text-[#6b5384]">
                查找正则（支持 <code>/pattern/flags</code> 或裸正则）
                <input
                  value={regexDraft.findRegex}
                  onChange={(e) => setRegexDraft({ ...regexDraft, findRegex: e.target.value })}
                  maxLength={2000}
                  placeholder="/<status>[\s\S]*?<\/status>/gi"
                  className="mt-1 w-full rounded-xl border border-violet-100 bg-white px-2.5 py-2 font-mono text-xs"
                />
              </label>
              <label className="block text-[9.5px] font-bold text-[#6b5384]">
                替换为（支持 <code>$1</code>、<code>{'{{match}}'}</code> 或 HTML 卡片代码；留空表示删除）
                <textarea
                  value={regexDraft.replaceString}
                  onChange={(e) => setRegexDraft({ ...regexDraft, replaceString: e.target.value })}
                  rows={3}
                  className="mt-1 w-full resize-y rounded-xl border border-violet-100 bg-white px-2.5 py-2 font-mono text-xs"
                />
              </label>
              <div className="flex flex-wrap gap-3 text-[10px] font-bold text-[#5b3d7a]">
                <label className="flex items-center gap-1">
                  <input
                    type="checkbox"
                    checked={regexDraft.placement.includes(1)}
                    onChange={(e) => setRegexDraft({
                      ...regexDraft,
                      placement: e.target.checked
                        ? [...new Set([...regexDraft.placement, 1])]
                        : regexDraft.placement.filter((p) => p !== 1),
                    })}
                    className="accent-violet-600"
                  />
                  用户输入
                </label>
                <label className="flex items-center gap-1">
                  <input
                    type="checkbox"
                    checked={regexDraft.placement.includes(2)}
                    onChange={(e) => setRegexDraft({
                      ...regexDraft,
                      placement: e.target.checked
                        ? [...new Set([...regexDraft.placement, 2])]
                        : regexDraft.placement.filter((p) => p !== 2),
                    })}
                    className="accent-violet-600"
                  />
                  AI 回复
                </label>
                <label className="flex items-center gap-1">
                  <input
                    type="checkbox"
                    checked={regexDraft.markdownOnly}
                    onChange={(e) => setRegexDraft({ ...regexDraft, markdownOnly: e.target.checked })}
                    className="accent-violet-600"
                  />
                  仅美化显示 (markdownOnly)
                </label>
                <label className="flex items-center gap-1">
                  <input
                    type="checkbox"
                    checked={regexDraft.promptOnly}
                    onChange={(e) => setRegexDraft({ ...regexDraft, promptOnly: e.target.checked })}
                    className="accent-violet-600"
                  />
                  仅发给 AI 时生效 (promptOnly)
                </label>
                <label className="flex items-center gap-1">
                  <input
                    type="checkbox"
                    checked={regexDraft.runOnEdit === true}
                    onChange={(e) => setRegexDraft({ ...regexDraft, runOnEdit: e.target.checked })}
                    className="accent-violet-600"
                  />
                  手动改楼时也运行 (runOnEdit)
                </label>
              </div>
              <div className="rounded-xl border border-indigo-200 bg-indigo-50/50 p-2.5 space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-1.5">
                  <button
                    type="button"
                    onClick={() => setDraftTestOpen((v) => !v)}
                    className="flex items-center gap-1 text-[10px] font-black text-indigo-800"
                  >
                    <FlaskConical className="h-3.5 w-3.5 text-indigo-600" />
                    <span>实时测试沙盒（Test Mode）</span>
                    <span className="font-normal text-indigo-500">{draftTestOpen ? '▾' : '▸'}</span>
                  </button>
                  {draftTestOpen && (
                    <div className="flex flex-wrap gap-1">
                      <button
                        type="button"
                        onClick={() => setDraftTestInput('<status>好感: 65 | 心情: 开心</status>\n她微微抬眸看了你一眼。')}
                        className="rounded border border-indigo-200 bg-white px-1.5 py-0.5 text-[8.5px] font-bold text-indigo-700 hover:bg-indigo-100"
                      >
                        状态栏样例
                      </button>
                      <button
                        type="button"
                        onClick={() => setDraftTestInput('<think>先观察对方的情绪变化</think>\n“你今天怎么来得这么早？”')}
                        className="rounded border border-indigo-200 bg-white px-1.5 py-0.5 text-[8.5px] font-bold text-indigo-700 hover:bg-indigo-100"
                      >
                        思维链样例
                      </button>
                    </div>
                  )}
                </div>
                {draftTestOpen && (() => {
                  const live = testStRegexScriptLive(regexDraft, draftTestInput);
                  return (
                    <div className="space-y-1.5">
                      <textarea
                        rows={2}
                        value={draftTestInput}
                        onChange={(e) => setDraftTestInput(e.target.value)}
                        placeholder="输入测试文本，实时验证当前正则与 $1 捕获组…"
                        className="w-full resize-y rounded-lg border border-indigo-200 bg-white p-2 font-mono text-[10px] text-slate-800 outline-none focus:border-indigo-400"
                      />
                      <div className="flex flex-wrap items-center justify-between gap-1 text-[9px] font-bold">
                        {live.error ? (
                          <span className="text-rose-600">❌ {live.error}</span>
                        ) : (
                          <span className={live.matchCount > 0 ? 'text-emerald-700' : 'text-slate-500'}>
                            {live.matchCount > 0 ? `✅ 命中 ${live.matchCount} 次${live.changed ? '（已改写输出）' : '（内容未变化）'}` : '未命中当前测试文本'}
                          </span>
                        )}
                        {live.captures.length > 0 && live.captures[0].groups.length > 0 && (
                          <span className="font-mono text-indigo-700 truncate max-w-full">
                            捕获组: {live.captures[0].groups.map((g, i) => `$${i + 1}="${g}"`).join(' ')}
                          </span>
                        )}
                      </div>
                      <pre className="max-h-24 overflow-auto whitespace-pre-wrap rounded-lg border border-indigo-100 bg-white p-2 font-mono text-[10px] text-slate-800">
                        {live.output || '（替换结果为空）'}
                      </pre>
                    </div>
                  );
                })()}
              </div>
              <button
                type="button"
                onClick={handleSaveRegexDraft}
                className="flex w-full items-center justify-center gap-1 rounded-xl bg-violet-600 py-2 text-[10.5px] font-black text-white"
              >
                <Save className="h-3.5 w-3.5" />
                保存 ST 正则脚本
              </button>
            </section>
          )}

          {/* ST 1.19 正则实时调试台 (extensions/regex/debugger.html) */}
          <section className="rounded-2xl border border-indigo-200 bg-indigo-50/45 p-3.5 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 text-xs font-black text-indigo-900">
                <FlaskConical className="h-4 w-4 text-indigo-600" />
                ST 正则实时调试台（Debugger）
              </div>
              <span className="text-[9.5px] font-bold text-indigo-600">
                {regexDraft ? '正在单独调试草稿脚本' : `按顺序调试全部 ${stRegexScripts.length} 条脚本`}
              </span>
            </div>
            <div className="grid grid-cols-3 gap-1.5 text-[10px]">
              <select
                value={regexDebugPlacement}
                onChange={(e) => setRegexDebugPlacement(e.target.value as 'ai_output' | 'user_input' | 'world_info' | 'reasoning')}
                className="rounded-xl border border-indigo-200 bg-white px-2 py-1 font-bold text-slate-700"
              >
                <option value="ai_output">AI 输出 (2)</option>
                <option value="user_input">用户输入 (1)</option>
                <option value="world_info">世界书 (5)</option>
                <option value="reasoning">思维链 (6)</option>
              </select>
              <select
                value={regexDebugMode}
                onChange={(e) => setRegexDebugMode(e.target.value as 'display' | 'prompt')}
                className="rounded-xl border border-indigo-200 bg-white px-2 py-1 font-bold text-slate-700"
              >
                <option value="display">界面展示 (display)</option>
                <option value="prompt">发给模型 (prompt)</option>
              </select>
              <label className="flex items-center justify-center gap-1 rounded-xl border border-indigo-200 bg-white px-2 py-1 font-bold text-slate-700">
                <span>深度@D</span>
                <input
                  type="number"
                  min={-1}
                  max={50}
                  value={regexDebugDepth}
                  onChange={(e) => {
                    const parsed = Number(e.target.value);
                    setRegexDebugDepth(Number.isFinite(parsed) ? Math.max(-1, Math.min(50, Math.round(parsed))) : 0);
                  }}
                  className="w-10 text-center font-mono outline-none"
                />
              </label>
              <button
                type="button"
                onClick={async () => {
                  const store = TavernStore.getInstance();
                  const active = store.getActiveCard();
                  if (!active) return flashNotice('未找到当前角色卡');
                  const sess = (await store.getSessionAsync(active.id)) || [];
                  const latestAi = [...sess].reverse().find((m) => m.role === 'assistant' && m.content.trim());
                  if (!latestAi) return flashNotice('当前角色暂无可载入的 AI 回复样本');
                  setRegexDebugInput(latestAi.content.slice(0, 6_000));
                  flashNotice(`已载入「${active.nickname || active.name}」最新一条 AI 回复用于试跑`);
                }}
                className="rounded-lg border border-indigo-200 bg-white px-2 py-0.5 text-[9.5px] font-bold text-indigo-700 hover:bg-indigo-50"
              >
                📥 载入最新 AI 回复
              </button>
            </div>
            <textarea
              rows={3}
              value={regexDebugInput}
              onChange={(e) => setRegexDebugInput(e.target.value)}
              placeholder="粘贴一段 AI 输出或状态栏原文，实时查看每条 ST 正则的命中情况、捕获样例与最终替换结果…"
              className="w-full resize-y rounded-xl border border-indigo-200 bg-white p-2.5 font-mono text-[10.5px] text-slate-800 outline-none focus:border-indigo-400"
            />
            {regexDebugTrace && (
              <div data-regex-timing-bench="true" className="space-y-2 rounded-xl border border-indigo-100 bg-white p-2.5 text-[10px]">
                <div className="flex flex-wrap items-center justify-between gap-1 border-b border-indigo-50 pb-1.5 font-bold text-slate-700">
                  <span>
                    最终替换输出（命中 {regexDebugTrace.matchedScriptCount} 条 · 耗时 {regexDebugTrace.totalDurationMs.toFixed(2)}ms
                    {regexDebugTrace.slowScriptCount > 0 ? ` · ⚠️ ${regexDebugTrace.slowScriptCount} 条慢正则` : ''}）
                  </span>
                  <span className="font-mono text-[9.5px] text-slate-400">{regexDebugTrace.input.length} → {regexDebugTrace.output.length} 字</span>
                </div>
                <pre className="max-h-36 overflow-auto whitespace-pre-wrap rounded-lg bg-slate-50 p-2 font-mono text-[10px] text-slate-800">
                  {regexDebugTrace.output || '（替换结果为空）'}
                </pre>
                {regexDebugTrace.steps.length > 0 && (
                  <div className="space-y-1 pt-1">
                    {regexDebugTrace.steps.map((step) => (
                      <div key={step.scriptId} className="flex flex-wrap items-center justify-between gap-1 rounded-lg border border-slate-100 px-2 py-1">
                        <span className="font-bold text-slate-700">{step.scriptName}</span>
                        <div className="flex items-center gap-1">
                          {step.status !== 'skipped' && (
                            <span className={`rounded px-1.5 py-0.5 font-mono text-[8.5px] font-bold ${
                              step.isSlow ? 'bg-amber-100 text-amber-800' : 'bg-slate-100 text-slate-500'
                            }`}>
                              {step.isSlow ? `⚠️ ${step.durationMs.toFixed(2)}ms` : `${step.durationMs.toFixed(2)}ms`}
                              {step.charDelta !== 0 ? ` · ${step.charDelta > 0 ? '+' : ''}${step.charDelta}字` : ''}
                            </span>
                          )}
                          <span className={`rounded px-1.5 py-0.5 text-[9px] font-bold ${
                            step.status === 'matched'
                              ? 'bg-emerald-100 text-emerald-700'
                              : step.status === 'invalid'
                                ? 'bg-rose-100 text-rose-700'
                                : 'bg-slate-100 text-slate-500'
                          }`}>
                            {step.status === 'matched'
                              ? `命中 ${step.matchCount} 次`
                              : step.status === 'no_match'
                                ? '未命中'
                                : step.reason || '已跳过'}
                          </span>
                        </div>
                        {step.sampleMatches.length > 0 && (
                          <div className="w-full truncate font-mono text-[9px] text-indigo-600">
                            捕获样例：{step.sampleMatches.join(' | ')}
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
            <div className="mt-3 rounded-2xl border border-violet-100 bg-violet-50/45 p-3 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[10px] font-black text-[#4c2479]">🎁 官方正则开箱套装（零门槛一键安装）</span>
                <span className="text-[9px] text-[#6d4c93]">仅美化显示层，不破坏原始剧情</span>
              </div>
              <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-3">
                {BUILT_IN_ST_REGEX_PACKS.map((pack) => {
                  const allInstalled = pack.scripts.every((s) => stRegexScripts.some((cur) => cur.scriptName.trim().toLowerCase() === s.scriptName.trim().toLowerCase()));
                  return (
                    <button
                      key={pack.id}
                      type="button"
                      disabled={allInstalled}
                      onClick={() => {
                        const res = installBuiltInStRegexPack(stRegexScripts, pack.id);
                        if (res.addedCount === 0) {
                          flashNotice(`正则套装「${pack.name}」已安装`);
                          return;
                        }
                        commitStRegex(res.scripts, `已安装「${res.packName}」（新增 ${res.addedCount} 条正则）`);
                      }}
                      className={`rounded-xl border p-2 text-left transition ${
                        allInstalled
                          ? 'border-emerald-200 bg-emerald-50/70 opacity-75'
                          : 'border-violet-200 bg-white hover:border-violet-400 hover:bg-violet-50/40'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-1">
                        <span className="text-[10px] font-black text-slate-800">{pack.name}</span>
                        <span className={`rounded px-1.5 py-0.5 text-[8px] font-black ${allInstalled ? 'bg-emerald-100 text-emerald-700' : 'bg-violet-100 text-violet-700'}`}>
                          {allInstalled ? '已安装' : `+${pack.scripts.length} 条`}
                        </span>
                      </div>
                      <p className="mt-1 text-[9px] leading-snug text-slate-500">{pack.description}</p>
                    </button>
                  );
                })}
              </div>
            </div>
          </section>

          <section className="rounded-2xl border border-violet-200/80 bg-violet-50/45 p-3 space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h4 className="text-[11px] font-black text-[#4c2479]">📦 正则方案预设集（Regex Presets · {regexPresets.length}/{MAX_TAVERN_REGEX_PRESETS}）</h4>
                <p className="text-[9px] text-slate-500">保存当前所有正则脚本的开关组合，随时一键切回（支持被连接方案全栈快照联动）。</p>
              </div>
              <div className="flex items-center gap-1.5">
                <input
                  value={regexPresetNameInput}
                  onChange={(e) => setRegexPresetNameInput(e.target.value.slice(0, 40))}
                  placeholder="方案名（如：古风纯享）"
                  className="w-32 rounded-lg border border-violet-200 bg-white px-2 py-1 text-[10px] text-slate-700 outline-none focus:border-violet-400"
                />
                <button
                  type="button"
                  onClick={() => {
                    const name = regexPresetNameInput.trim() || `正则方案 ${regexPresets.length + 1}`;
                    const existing = regexPresets.find((p) => p.name === name);
                    const preset = captureTavernRegexPreset(name, stRegexScripts, existing?.id);
                    const ok = saveTavernRegexPresets([preset, ...regexPresets.filter((p) => p.id !== preset.id)]);
                    if (!ok) {
                      flashNotice('保存正则方案失败，本地存储空间可能不足');
                      return;
                    }
                    setRegexPresets(loadTavernRegexPresets());
                    setRegexPresetNameInput('');
                    flashNotice(`已保存正则方案「${preset.name}」（启用 ${preset.enabledScriptIds.length} 条）`);
                  }}
                  className="rounded-lg bg-violet-600 px-2.5 py-1 text-[10px] font-bold text-white hover:bg-violet-700 active:scale-95"
                >
                  存为方案
                </button>
              </div>
            </div>
            {regexPresets.length > 0 ? (
              <div className="flex flex-wrap gap-1.5">
                {regexPresets.map((preset) => (
                  <div
                    key={preset.id}
                    className="inline-flex items-center rounded-xl border border-violet-200 bg-white text-[10px] font-bold text-slate-700 shadow-2xs"
                  >
                    <button
                      type="button"
                      onClick={() => {
                        const res = applyTavernRegexPresetById(preset.id);
                        if (!res) return;
                        setStRegexScripts(res.scripts);
                        flashNotice(`已切换正则方案「${res.presetName}」（已启用 ${res.enabledCount} 条脚本）`);
                      }}
                      className="px-2.5 py-1 text-left hover:text-violet-700"
                      title={`点击一键启用此方案包含的 ${preset.enabledScriptIds.length} 条正则`}
                    >
                      <span>{preset.name}</span>
                      <span className="ml-1 text-[8.5px] text-violet-500">({preset.enabledScriptIds.length})</span>
                    </button>
                    <button
                      type="button"
                      aria-label={`删除正则方案 ${preset.name}`}
                      onClick={() => {
                        saveTavernRegexPresets(regexPresets.filter((p) => p.id !== preset.id));
                        setRegexPresets(loadTavernRegexPresets());
                        flashNotice(`已删除正则方案「${preset.name}」`);
                      }}
                      className="border-l border-violet-100 px-1.5 py-1 text-slate-400 hover:text-rose-500"
                    >
                      ×
                    </button>
                  </div>
                ))}
              </div>
            ) : (
              <p className="text-[9.5px] text-slate-400">暂无已保存方案；调好下方脚本开关后点击「存为方案」即可沉淀模板。</p>
            )}
          </section>

          <section className="space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2 px-1">
              <h4 className="text-xs font-black text-[#4c2479]">
                全局 ST 正则脚本 ({filteredStRegexScripts.length}{regexQuery.trim() ? `/${stRegexScripts.length}` : `/${MAX_ST_REGEX_SCRIPTS}`})
              </h4>
              {stRegexScripts.length > 0 && (
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    disabled={filteredStRegexScripts.length === 0}
                    onClick={() => handleBulkToggleFilteredRegex(false)}
                    className="rounded-lg border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-[9px] font-bold text-emerald-700 hover:bg-emerald-100 disabled:opacity-40"
                  >
                    批量启用
                  </button>
                  <button
                    type="button"
                    disabled={filteredStRegexScripts.length === 0}
                    onClick={() => handleBulkToggleFilteredRegex(true)}
                    className="rounded-lg border border-slate-200 bg-white px-2 py-0.5 text-[9px] font-bold text-slate-600 hover:bg-slate-100 disabled:opacity-40"
                  >
                    批量停用
                  </button>
                </div>
              )}
            </div>
            {stRegexScripts.length > 2 && (
              <div className="relative">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                <input
                  value={regexQuery}
                  onChange={(e) => setRegexQuery(e.target.value)}
                  placeholder="搜索正则脚本名称、匹配表达式或替换内容…"
                  className="w-full rounded-xl border border-violet-200 bg-white py-1.5 pl-8 pr-8 text-[10.5px] text-slate-700 outline-none focus:border-violet-400"
                />
                {regexQuery && (
                  <button
                    type="button"
                    onClick={() => setRegexQuery('')}
                    aria-label="清空正则搜索"
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>
            )}
            {filteredStRegexScripts.map((script) => (
              <article
                key={script.id}
                className={`rounded-2xl border p-3.5 ${!script.disabled ? 'border-violet-200 bg-white' : 'border-slate-200 bg-slate-50 opacity-60'}`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-1">
                      <h5 className="text-[11px] font-black text-[#4c2479]">{script.scriptName}</h5>
                      {script.markdownOnly && (
                        <span className="rounded bg-fuchsia-50 px-1.5 py-0.5 text-[8px] font-bold text-fuchsia-700">仅美化渲染</span>
                      )}
                      {script.promptOnly && (
                        <span className="rounded bg-amber-50 px-1.5 py-0.5 text-[8px] font-bold text-amber-700">仅改写提示词</span>
                      )}
                      {script.placement.map((code) => (
                        <span key={code} className="rounded bg-violet-50 px-1.5 py-0.5 text-[8px] font-bold text-violet-700">
                          {placementBadgeText(code)}
                        </span>
                      ))}
                    </div>
                    <p className="mt-1.5 truncate font-mono text-[9px] text-slate-500">{script.findRegex}</p>
                  </div>
                  <div className="flex shrink-0 flex-wrap items-center gap-1">
                    {stRegexScripts.length > 1 && (() => {
                      const rawIdx = stRegexScripts.findIndex((item) => item.id === script.id);
                      return (
                        <>
                          <button
                            type="button"
                            disabled={rawIdx <= 0}
                            onClick={() => {
                              const res = moveStRegexScript(stRegexScripts, script.id, 'up');
                              if (res.moved) commitStRegex(res.scripts, `已上移「${script.scriptName}」执行顺位`);
                            }}
                            title="上移执行顺位（正则链自上而下依次执行）"
                            aria-label={`上移 ${script.scriptName}`}
                            className="rounded-lg border border-violet-100 bg-white px-1.5 py-1 text-[10px] font-black text-violet-600 hover:bg-violet-50 disabled:opacity-30"
                          >
                            ↑
                          </button>
                          <button
                            type="button"
                            disabled={rawIdx < 0 || rawIdx >= stRegexScripts.length - 1}
                            onClick={() => {
                              const res = moveStRegexScript(stRegexScripts, script.id, 'down');
                              if (res.moved) commitStRegex(res.scripts, `已下移「${script.scriptName}」执行顺位`);
                            }}
                            title="下移执行顺位"
                            aria-label={`下移 ${script.scriptName}`}
                            className="rounded-lg border border-violet-100 bg-white px-1.5 py-1 text-[10px] font-black text-violet-600 hover:bg-violet-50 disabled:opacity-30"
                          >
                            ↓
                          </button>
                        </>
                      );
                    })()}
                    <button
                      type="button"
                      onClick={() => {
                        const safeName = (script.scriptName || 'regex_script').replace(/[\\/:*?"<>|\s]+/g, '_').slice(0, 36);
                        void exportTextFile(`${safeName}.json`, exportSingleStRegexScriptJson(script), { dialogTitle: '导出单条 ST 正则 JSON' });
                        setNotice(`已导出单条正则「${script.scriptName}」`);
                      }}
                      title="导出单条 SillyTavern 正则 JSON"
                      aria-label={`导出 ${script.scriptName}`}
                      className="rounded-lg border border-violet-100 bg-white p-1.5 text-sky-600 hover:bg-sky-50"
                    >
                      <Download className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        const res = duplicateStRegexScript(stRegexScripts, script.id);
                        if (!res.duplicated) {
                          setNotice(res.reason === 'limit' ? `最多保存 ${MAX_ST_REGEX_SCRIPTS} 条全局正则脚本` : '克隆失败');
                          return;
                        }
                        commitStRegex(res.scripts, `已克隆正则脚本「${res.duplicated.scriptName}」`);
                      }}
                      title="克隆此正则脚本副本"
                      aria-label={`复制 ${script.scriptName}`}
                      className="rounded-lg border border-violet-100 bg-white p-1.5 text-slate-500 hover:bg-amber-50 hover:text-amber-600"
                    >
                      <Copy className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setRegexDraft({ ...script, placement: [...script.placement], trimStrings: [...script.trimStrings] })}
                      aria-label={`编辑 ${script.scriptName}`}
                      className="rounded-lg border border-violet-100 bg-white p-1.5 text-violet-600"
                    >
                      <Pencil className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        commitStRegex(
                          stRegexScripts.map((item) => (item.id === script.id ? { ...item, disabled: !item.disabled } : item)),
                          `${script.scriptName} 已${script.disabled ? '启用' : '停用'}`,
                        )
                      }
                      aria-label={`${script.disabled ? '启用' : '停用'} ${script.scriptName}`}
                      className={`rounded-lg border p-1.5 ${!script.disabled ? 'border-emerald-200 bg-emerald-50 text-emerald-600' : 'border-slate-200 bg-white text-slate-400'}`}
                    >
                      <Check className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        if (!window.confirm(`确定删除 ST 正则脚本「${script.scriptName}」吗？`)) return;
                        if (commitStRegex(stRegexScripts.filter((item) => item.id !== script.id), '脚本已删除')) {
                          setRegexDraft((prev) => (prev?.id === script.id ? null : prev));
                        }
                      }}
                      aria-label={`删除 ${script.scriptName}`}
                      className="rounded-lg border border-rose-100 bg-white p-1.5 text-rose-500"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              </article>
            ))}
            {stRegexScripts.length === 0 && (
              <div className="rounded-2xl border border-dashed border-violet-200 bg-white p-7 text-center text-[10px] text-slate-500">
                还没有导入全局 ST 正则脚本。角色卡自带的 <code>regex_scripts</code> 会在导入角色卡时自动生效，无需重复导入。
              </div>
            )}
          </section>
        </>
      )}

      {section === 'quick_replies' && (
        <>
          <input ref={qrFileRef} type="file" accept=".json,application/json" onChange={handleImportQuickReplies} className="hidden" />
          <section className="rounded-[26px] border border-amber-200 bg-gradient-to-br from-[#fffbeb] via-white to-[#fff5f5] p-4 shadow-[0_12px_30px_rgba(180,83,9,0.07)]">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 className="flex items-center gap-1.5 text-sm font-black text-[#78350f]">
                  <MessageSquarePlus className="h-4 w-4 text-amber-500" />
                  Quick Replies 快捷回复栏
                </h3>
                <p className="mt-1 text-[10px] leading-relaxed text-[#92613b]">
                  兼容 SillyTavern Quick Replies <code>.json</code> 导入，也可直接新建常用快捷按钮，显示在酒馆聊天输入框上方一键触发。
                </p>
              </div>
              <button
                type="button"
                onClick={() => qrFileRef.current?.click()}
                className="flex shrink-0 items-center gap-1 rounded-xl bg-amber-500 px-3 py-2 text-[10px] font-black text-white shadow-sm"
              >
                <FileUp className="h-3.5 w-3.5" />
                导入 ST QR
              </button>
            </div>

            <div className="mt-3 space-y-2 rounded-2xl border border-amber-100 bg-white/90 p-3">
              <div className="text-[10px] font-black text-[#78350f]">快速新建快捷按钮</div>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-[140px_1fr]">
                <input
                  value={newQrLabel}
                  onChange={(e) => setNewQrLabel(e.target.value)}
                  maxLength={40}
                  placeholder="按钮名（如：推进剧情）"
                  className="rounded-xl border border-amber-100 bg-white px-2.5 py-2 text-xs font-bold"
                />
                <input
                  value={newQrMessage}
                  onChange={(e) => setNewQrMessage(e.target.value)}
                  maxLength={4000}
                  placeholder="点击后发送的文本或 /setvar 指令"
                  className="rounded-xl border border-amber-100 bg-white px-2.5 py-2 text-xs"
                />
              </div>
              <div className="flex items-center justify-between gap-2">
                <label className="flex items-center gap-1.5 text-[10px] font-bold text-[#78350f]">
                  <input
                    type="checkbox"
                    checked={newQrPreventAuto}
                    onChange={(e) => setNewQrPreventAuto(e.target.checked)}
                    className="accent-amber-500"
                  />
                  仅填入输入框不自动发送
                </label>
                <button
                  type="button"
                  onClick={handleAddQuickReplyButton}
                  className="flex items-center gap-1 rounded-xl bg-[#78350f] px-3 py-1.5 text-[10px] font-black text-white"
                >
                  <Plus className="h-3 w-3" />
                  添加按钮
                </button>
              </div>
            </div>
            <div className="mt-3 rounded-2xl border border-amber-100 bg-amber-50/50 p-3 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[10px] font-black text-[#78350f]">🎁 官方开箱套装（零脚本门槛一键安装）</span>
                <span className="text-[9px] text-[#92613b]">自动启用并出现在聊天栏上方</span>
              </div>
              <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-3">
                {BUILT_IN_QR_STARTER_PACKS.map((pack) => {
                  const installed = qrSets.some((s) => s.name.trim() === pack.name.trim());
                  return (
                    <button
                      key={pack.id}
                      type="button"
                      disabled={installed}
                      onClick={() => {
                        const res = installBuiltInQuickReplyPack(qrSets, pack.id);
                        if (!res.installed) {
                          flashNotice(
                            res.reason === 'limit'
                              ? '快捷回复组已达数量上限，请先删除旧组再安装'
                              : `套装「${pack.name}」已安装`,
                          );
                          return;
                        }
                        commitQrSets(res.sets, `已安装官方快捷套装「${res.packName}」`);
                      }}
                      className={`rounded-xl border p-2 text-left transition ${
                        installed
                          ? 'border-emerald-200 bg-emerald-50/70 opacity-75'
                          : 'border-amber-200 bg-white hover:border-amber-400 hover:bg-amber-50/40'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-1">
                        <span className="text-[10px] font-black text-slate-800">{pack.name}</span>
                        <span className={`rounded px-1.5 py-0.5 text-[8px] font-black ${installed ? 'bg-emerald-100 text-emerald-700' : 'bg-amber-100 text-amber-800'}`}>
                          {installed ? '已安装' : `+${pack.items.length} 钮`}
                        </span>
                      </div>
                      <p className="mt-1 text-[9px] leading-snug text-slate-500">{pack.description}</p>
                    </button>
                  );
                })}
              </div>
            </div>
          </section>

          <section className="space-y-2.5">
            <div className="flex items-center justify-between px-1">
              <h4 className="text-xs font-black text-[#78350f]">快捷回复集 ({qrSets.length}/{MAX_QUICK_REPLY_SETS})</h4>
            </div>
            {qrSets.map((set) => (
              <article
                key={set.id}
                className={`rounded-2xl border p-3.5 ${set.enabled ? 'border-amber-200 bg-white' : 'border-slate-200 bg-slate-50 opacity-60'}`}
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex min-w-0 flex-1 items-center gap-1.5">
                    <Layers className="h-3.5 w-3.5 shrink-0 text-amber-500" />
                    <h5 className="min-w-0 truncate text-xs font-black text-[#78350f]">{set.name}</h5>
                    <span className="shrink-0 whitespace-nowrap rounded bg-amber-50 px-1.5 py-0.5 text-[8px] font-bold text-amber-700">{set.items.length} 个按钮</span>
                  </div>
                  <div className="flex shrink-0 items-center gap-1">
                    <button
                      type="button"
                      onClick={() => setBindingSetId(bindingSetId === set.id ? null : set.id)}
                      className="rounded-lg border border-amber-200 bg-amber-50/70 px-2 py-1 text-[9px] font-black text-amber-800"
                    >
                      {set.boundCardIds?.length ? `绑定 ${set.boundCardIds.length} 角色` : '全局生效'}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        const res = duplicateQuickReplySet(qrSets, set.id);
                        if (!res.duplicated) {
                          setNotice(res.reason === 'limit' ? `最多保留 ${MAX_QUICK_REPLY_SETS} 个快捷回复集` : '未找到目标集合');
                          return;
                        }
                        commitQrSets(res.sets, `已克隆快捷回复集「${res.duplicated.name}」`);
                      }}
                      title="克隆一份副本（方便按角色独立微调）"
                      aria-label={`克隆 ${set.name}`}
                      className="rounded-lg border border-amber-200 bg-white p-1.5 text-amber-700 hover:bg-amber-50"
                    >
                      <Copy className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleExportQuickReplySet(set)}
                      title="导出为 SillyTavern Quick Replies JSON"
                      aria-label={`导出 ${set.name}`}
                      className="rounded-lg border border-amber-200 bg-white p-1.5 text-amber-700 hover:bg-amber-50"
                    >
                      <Download className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        commitQrSets(
                          qrSets.map((item) => (item.id === set.id ? { ...item, enabled: !item.enabled } : item)),
                          `${set.name} 已${set.enabled ? '停用' : '启用'}`,
                        )
                      }
                      aria-label={`${set.enabled ? '停用' : '启用'} ${set.name}`}
                      className={`rounded-lg border p-1.5 ${set.enabled ? 'border-emerald-200 bg-emerald-50 text-emerald-600' : 'border-slate-200 bg-white text-slate-400'}`}
                    >
                      <Check className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        if (!window.confirm(`确定删除快捷回复集「${set.name}」吗？`)) return;
                        if (commitQrSets(qrSets.filter((item) => item.id !== set.id), '快捷回复集已删除')) {
                          setEditingQrDraft((prev) => (prev?.setId === set.id ? null : prev));
                          setBindingSetId((prev) => (prev === set.id ? null : prev));
                        }
                      }}
                      aria-label={`删除 ${set.name}`}
                      className="rounded-lg border border-rose-100 bg-white p-1.5 text-rose-500"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
                <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 rounded-xl bg-amber-50/50 px-2.5 py-1.5 text-[9.5px] font-bold text-amber-900">
                  <label className="flex cursor-pointer items-center gap-1" title="ST QuickReplySet disableSend：点击该集合任意按钮时仅填入输入框，不自动发送">
                    <input
                      type="checkbox"
                      checked={Boolean(set.disableSend)}
                      onChange={(e) =>
                        commitQrSets(
                          qrSets.map((item) => (item.id === set.id ? { ...item, disableSend: e.target.checked || undefined, updatedAt: Date.now() } : item)),
                        )
                      }
                      className="accent-amber-600"
                    />
                    仅填入不发送
                  </label>
                  <label className="flex cursor-pointer items-center gap-1" title="ST QuickReplySet injectInput：点击按钮时将输入框已有草稿与快捷回复文本自动合并">
                    <input
                      type="checkbox"
                      checked={Boolean(set.injectInput)}
                      onChange={(e) =>
                        commitQrSets(
                          qrSets.map((item) => (item.id === set.id ? { ...item, injectInput: e.target.checked || undefined, updatedAt: Date.now() } : item)),
                        )
                      }
                      className="accent-amber-600"
                    />
                    合并输入草稿
                  </label>
                  <label className="flex cursor-pointer items-center gap-1" title="ST QuickReplySet placeBeforeInput：与合并草稿/仅填入配合，将快捷文本放在草稿前面">
                    <input
                      type="checkbox"
                      checked={Boolean(set.placeBeforeInput)}
                      onChange={(e) =>
                        commitQrSets(
                          qrSets.map((item) => (item.id === set.id ? { ...item, placeBeforeInput: e.target.checked || undefined, updatedAt: Date.now() } : item)),
                        )
                      }
                      className="accent-amber-600"
                    />
                    快捷文本前置
                  </label>
                </div>
                {bindingSetId === set.id && (
                  <div className="mt-2 rounded-xl border border-amber-100 bg-amber-50/40 p-2.5">
                    <div className="text-[9px] font-bold text-amber-900">选择限定生效的角色（都不勾 = 全部角色通用）：</div>
                    <div className="mt-1.5 flex flex-wrap gap-1.5">
                      {availableCards.map((card) => {
                        const checked = Boolean(set.boundCardIds?.includes(card.id));
                        return (
                          <button
                            key={card.id}
                            type="button"
                            onClick={() => handleToggleQrSetCardBinding(set.id, card.id)}
                            className={`rounded-lg border px-2 py-0.5 text-[9px] font-bold transition ${
                              checked
                                ? 'border-amber-500 bg-amber-500 text-white'
                                : 'border-amber-200 bg-white text-amber-800 hover:bg-amber-50'
                            }`}
                          >
                            {card.name}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}
                <div className="mt-2.5 flex flex-wrap gap-1.5">
                  {set.items.map((item, itemIdx) => {
                    const isEditing = editingQrDraft?.setId === set.id && editingQrDraft.item.id === item.id;
                    const hasHooks = Boolean(item.executeOnStartup || item.executeOnUser || item.executeOnAi || item.executeBeforeGeneration || item.executeOnChatChange || item.executeOnNewChat || item.automationId);
                    return (
                      <span
                        key={item.id}
                        title={item.title ? `${item.title}\n${item.message}` : item.message}
                        className={`inline-flex items-center gap-1 rounded-full border pl-2.5 pr-1.5 py-1 text-[9px] font-bold transition ${
                          isEditing
                            ? 'border-amber-500 bg-amber-100 text-amber-950'
                            : item.isHidden
                            ? 'border-dashed border-slate-300 bg-slate-50 text-slate-600'
                            : 'border-amber-100 bg-amber-50/70 text-[#78350f]'
                        }`}
                      >
                        <button
                          type="button"
                          onClick={() => setEditingQrDraft(isEditing ? null : { setId: set.id, item: { ...item } })}
                          className="inline-flex items-center gap-1 text-left hover:underline"
                          title="点击编辑此快捷回复按钮与生命周期触发器"
                        >
                          <span>{item.label}</span>
                          {item.preventAutoExecute && <span className="text-[8px] text-amber-600">（预填）</span>}
                          {item.isHidden && <span className="text-[8px] text-slate-400">（隐形）</span>}
                          {hasHooks && <span className="text-[8px] text-emerald-600">⚡</span>}
                        </button>
                        {set.items.length > 1 && (
                          <>
                            <button
                              type="button"
                              disabled={itemIdx === 0}
                              onClick={() => {
                                const res = moveQuickReplyItem(qrSets, set.id, item.id, 'up');
                                if (res.moved) commitQrSets(res.sets);
                              }}
                              title="前移按钮顺序"
                              aria-label={`前移快捷按钮 ${item.label}`}
                              className="rounded-full px-1 text-[9px] font-black text-amber-600 hover:bg-amber-200/70 disabled:opacity-30"
                            >
                              ‹
                            </button>
                            <button
                              type="button"
                              disabled={itemIdx === set.items.length - 1}
                              onClick={() => {
                                const res = moveQuickReplyItem(qrSets, set.id, item.id, 'down');
                                if (res.moved) commitQrSets(res.sets);
                              }}
                              title="后移按钮顺序"
                              aria-label={`后移快捷按钮 ${item.label}`}
                              className="rounded-full px-1 text-[9px] font-black text-amber-600 hover:bg-amber-200/70 disabled:opacity-30"
                            >
                              ›
                            </button>
                          </>
                        )}
                        <button
                          type="button"
                          onClick={() => setEditingQrDraft(isEditing ? null : {
                            setId: set.id,
                            item: {
                              ...item,
                              children: item.children ? item.children.map((c) => ({ ...c })) : undefined,
                            },
                          })}
                          aria-label={`编辑快捷按钮 ${item.label}`}
                          className="rounded-full p-0.5 text-amber-600 hover:bg-amber-200/70"
                        >
                          <Pencil className="h-2.5 w-2.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            if (isEditing) setEditingQrDraft(null);
                            handleRemoveQuickReplyItem(set.id, item.id);
                          }}
                          aria-label={`删除快捷按钮 ${item.label}`}
                          className="rounded-full p-0.5 text-amber-500 hover:bg-rose-100 hover:text-rose-600"
                        >
                          <X className="h-2.5 w-2.5" />
                        </button>
                      </span>
                    );
                  })}
                </div>
                {editingQrDraft && editingQrDraft.setId === set.id && (
                  <div className="mt-2.5 space-y-2 rounded-2xl border border-amber-300 bg-amber-50/50 p-3">
                    <div className="flex items-center justify-between">
                      <span className="text-[10px] font-black text-amber-900">编辑快捷按钮 · {editingQrDraft.item.label || '未命名'}</span>
                      <button
                        type="button"
                        onClick={() => setEditingQrDraft(null)}
                        className="rounded-lg p-1 text-amber-700 hover:bg-amber-100"
                      >
                        <X className="h-3.5 w-3.5" />
                      </button>
                    </div>
                    <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
                      <input
                        value={editingQrDraft.item.label}
                        onChange={(e) => setEditingQrDraft((prev) => prev ? { ...prev, item: { ...prev.item, label: e.target.value } } : null)}
                        placeholder="按钮显示名称"
                        maxLength={40}
                        className="rounded-xl border border-amber-200 bg-white px-2.5 py-1.5 text-[10.5px] text-slate-800 outline-none"
                      />
                      <input
                        value={editingQrDraft.item.automationId || ''}
                        onChange={(e) => setEditingQrDraft((prev) => prev ? { ...prev, item: { ...prev.item, automationId: e.target.value } } : null)}
                        placeholder="世界书联动 Automation ID（可选）"
                        maxLength={80}
                        className="rounded-xl border border-amber-200 bg-white px-2.5 py-1.5 text-[10.5px] text-slate-800 outline-none"
                      />
                    </div>
                    <textarea
                      rows={3}
                      value={editingQrDraft.item.message}
                      onChange={(e) => setEditingQrDraft((prev) => prev ? { ...prev, item: { ...prev.item, message: e.target.value } } : null)}
                      placeholder="点击或触发时执行的文本 / STscript 管道脚本"
                      maxLength={4000}
                      className="w-full resize-y rounded-xl border border-amber-200 bg-white p-2 font-mono text-[10px] text-slate-800 outline-none"
                    />
                    <div className="flex flex-wrap gap-x-3 gap-y-1 text-[9.5px] font-bold text-amber-900">
                      <label className="flex items-center gap-1 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={Boolean(editingQrDraft.item.preventAutoExecute)}
                          onChange={(e) => setEditingQrDraft((prev) => prev ? { ...prev, item: { ...prev.item, preventAutoExecute: e.target.checked || undefined } } : null)}
                          className="accent-amber-600"
                        />
                        仅预填不发送
                      </label>
                      <label className="flex items-center gap-1 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={Boolean(editingQrDraft.item.isHidden)}
                          onChange={(e) => setEditingQrDraft((prev) => prev ? { ...prev, item: { ...prev.item, isHidden: e.target.checked || undefined } } : null)}
                          className="accent-amber-600"
                        />
                        隐形后台脚本
                      </label>
                      <label className="flex items-center gap-1 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={Boolean(editingQrDraft.item.executeOnStartup)}
                          onChange={(e) => setEditingQrDraft((prev) => prev ? { ...prev, item: { ...prev.item, executeOnStartup: e.target.checked || undefined } } : null)}
                          className="accent-emerald-600"
                        />
                        开局自动执行
                      </label>
                      <label className="flex items-center gap-1 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={Boolean(editingQrDraft.item.executeOnUser)}
                          onChange={(e) => setEditingQrDraft((prev) => prev ? { ...prev, item: { ...prev.item, executeOnUser: e.target.checked || undefined } } : null)}
                          className="accent-emerald-600"
                        />
                        玩家发送后执行
                      </label>
                      <label className="flex items-center gap-1 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={Boolean(editingQrDraft.item.executeOnAi)}
                          onChange={(e) => setEditingQrDraft((prev) => prev ? { ...prev, item: { ...prev.item, executeOnAi: e.target.checked || undefined } } : null)}
                          className="accent-emerald-600"
                        />
                        AI 回复后执行
                      </label>
                      <label className="flex items-center gap-1 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={Boolean(editingQrDraft.item.executeOnChatChange)}
                          onChange={(e) => setEditingQrDraft((prev) => prev ? { ...prev, item: { ...prev.item, executeOnChatChange: e.target.checked || undefined } } : null)}
                          className="accent-emerald-600"
                        />
                        切换对话时执行
                      </label>
                      <label className="flex items-center gap-1 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={Boolean(editingQrDraft.item.executeOnNewChat)}
                          onChange={(e) => setEditingQrDraft((prev) => prev ? { ...prev, item: { ...prev.item, executeOnNewChat: e.target.checked || undefined } } : null)}
                          className="accent-emerald-600"
                        />
                        重开新对话时执行
                      </label>
                      <label className="flex items-center gap-1 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={Boolean(editingQrDraft.item.executeBeforeGeneration)}
                          onChange={(e) => setEditingQrDraft((prev) => prev ? { ...prev, item: { ...prev.item, executeBeforeGeneration: e.target.checked || undefined } } : null)}
                          className="accent-emerald-600"
                        />
                        生成前自动执行
                      </label>
                      <label className="flex items-center gap-1 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={Boolean(editingQrDraft.item.executeOnGroupMemberDraft)}
                          onChange={(e) => setEditingQrDraft((prev) => prev ? { ...prev, item: { ...prev.item, executeOnGroupMemberDraft: e.target.checked || undefined } } : null)}
                          className="accent-emerald-600"
                        />
                        群聊成员草拟时执行
                      </label>
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5 text-[9.5px] font-bold text-slate-600">
                      <span>按钮配色：</span>
                      {(['amber', 'pink', 'violet', 'sky', 'emerald', 'rose'] as const).map((c) => (
                        <button
                          key={c}
                          type="button"
                          onClick={() => setEditingQrDraft((prev) => prev ? { ...prev, item: { ...prev.item, color: c } } : null)}
                          className={`rounded-full border px-2 py-0.5 text-[9px] font-bold transition ${
                            (editingQrDraft.item.color || 'amber') === c
                              ? 'border-slate-700 bg-slate-800 text-white'
                              : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                          }`}
                        >
                          {c}
                        </button>
                      ))}
                    </div>
                    <div className="space-y-1.5 rounded-xl border border-amber-200/80 bg-white/85 p-2">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[9.5px] font-black text-amber-900">
                          二级嵌套子菜单（ST contextList · {editingQrDraft.item.children?.length || 0}/16）
                        </span>
                        <button
                          type="button"
                          onClick={() => setEditingQrDraft((prev) => {
                            if (!prev) return null;
                            const cur = prev.item.children || [];
                            if (cur.length >= 16) return prev;
                            return {
                              ...prev,
                              item: {
                                ...prev.item,
                                children: [...cur, { id: `qrsub_${Date.now().toString(36)}_${cur.length}`, label: '', message: '' }],
                              },
                            };
                          })}
                          className="shrink-0 whitespace-nowrap rounded-lg border border-amber-200 bg-amber-50 px-2 py-0.5 text-[9px] font-bold text-amber-800 hover:bg-amber-100"
                        >
                          + 添加子项
                        </button>
                      </div>
                      {(editingQrDraft.item.children || []).map((child, cIdx) => (
                        <div key={child.id || cIdx} className="flex items-center gap-1">
                          <input
                            value={child.label}
                            onChange={(e) => setEditingQrDraft((prev) => {
                              if (!prev) return null;
                              const nextChildren = (prev.item.children || []).map((c, i) => (i === cIdx ? { ...c, label: e.target.value.slice(0, 40) } : c));
                              return { ...prev, item: { ...prev.item, children: nextChildren } };
                            })}
                            placeholder="子按钮名"
                            className="w-24 rounded-lg border border-amber-200 bg-white px-2 py-1 text-[9.5px]"
                          />
                          <input
                            value={child.message}
                            onChange={(e) => setEditingQrDraft((prev) => {
                              if (!prev) return null;
                              const nextChildren = (prev.item.children || []).map((c, i) => (i === cIdx ? { ...c, message: e.target.value.slice(0, 4000) } : c));
                              return { ...prev, item: { ...prev.item, children: nextChildren } };
                            })}
                            placeholder="发送内容或 /命令"
                            className="min-w-0 flex-1 rounded-lg border border-amber-200 bg-white px-2 py-1 font-mono text-[9.5px]"
                          />
                          <button
                            type="button"
                            onClick={() => setEditingQrDraft((prev) => {
                              if (!prev) return null;
                              const nextChildren = (prev.item.children || []).filter((_, i) => i !== cIdx);
                              return { ...prev, item: { ...prev.item, children: nextChildren.length > 0 ? nextChildren : undefined } };
                            })}
                            aria-label="删除子项"
                            className="shrink-0 rounded p-1 text-rose-500 hover:bg-rose-50"
                          >
                            <X className="h-3 w-3" />
                          </button>
                        </div>
                      ))}
                    </div>
                    <div className="flex justify-end gap-1.5">
                      <button
                        type="button"
                        onClick={() => setEditingQrDraft(null)}
                        className="whitespace-nowrap rounded-xl border border-amber-200 bg-white px-3 py-1.5 text-[10px] font-bold text-slate-600"
                      >
                        取消
                      </button>
                      <button
                        type="button"
                        onClick={handleSaveQrItemDraft}
                        className="inline-flex items-center gap-1 whitespace-nowrap rounded-xl bg-[#78350f] px-3 py-1.5 text-[10px] font-black text-white"
                      >
                        <Save className="h-3 w-3" />
                        保存按钮
                      </button>
                    </div>
                  </div>
                )}
              </article>
            ))}
            {qrSets.length === 0 && (
              <div className="rounded-2xl border border-dashed border-amber-200 bg-white p-7 text-center text-[10px] text-slate-500">
                还没有快捷回复按钮。可直接在上方新建，或导入 SillyTavern 的 Quick Replies JSON 文件。
              </div>
            )}
          </section>
        </>
      )}

      {section === 'vector' && (
        <section className="rounded-[26px] border border-emerald-200 bg-gradient-to-br from-[#f2fdf7] via-white to-[#effaf9] p-4 shadow-[0_12px_30px_rgba(16,120,90,0.08)]">
          <div className="flex items-start justify-between gap-3">
            <div>
              <h3 className="flex items-center gap-1.5 text-sm font-black text-[#185947]">
                <Brain className="h-4 w-4 text-emerald-600" />
                向量语义记忆 (Embedding RAG)
              </h3>
              <p className="mt-1 text-[10px] leading-relaxed text-[#4c7568]">
                使用 OpenAI 兼容 <code>/embeddings</code> 接口（如硅基流动 <code>BAAI/bge-m3</code>、OpenAI <code>text-embedding-3-small</code> 或本地 Ollama），配合 IndexedDB 本地缓存，自动从长对话历史中召回语义最相关的旧剧情片段。
              </p>
            </div>
            <label className="flex shrink-0 items-center gap-1.5 rounded-xl border border-emerald-200 bg-white px-2.5 py-1.5 text-[10px] font-black text-[#185947]">
              <input
                type="checkbox"
                checked={vectorConfig.enabled}
                onChange={(e) => setVectorConfig((prev) => ({ ...prev, enabled: e.target.checked }))}
                className="accent-emerald-600"
              />
              启用
            </label>
          </div>

          <div className="mt-3.5 space-y-2.5">
            <label className="block text-[10px] font-bold text-[#3f675b]">
              Embedding API Base URL
              <input
                value={vectorConfig.baseUrl}
                onChange={(e) => setVectorConfig((prev) => {
                  const next = { ...prev, baseUrl: e.target.value };
                  return getVectorCredentialScope(prev.baseUrl) === getVectorCredentialScope(next.baseUrl)
                    ? next
                    : { ...next, apiKey: '', rememberApiKey: false };
                })}
                placeholder="https://api.siliconflow.cn/v1"
                className="mt-1 w-full rounded-xl border border-emerald-100 bg-white px-3 py-2 font-mono text-xs"
              />
            </label>

            <label className="block text-[10px] font-bold text-[#3f675b]">
              Embedding 模型名
              <input
                value={vectorConfig.model}
                onChange={(e) => setVectorConfig((prev) => ({ ...prev, model: e.target.value }))}
                placeholder="BAAI/bge-m3"
                className="mt-1 w-full rounded-xl border border-emerald-100 bg-white px-3 py-2 font-mono text-xs"
              />
            </label>

            <label className="block text-[10px] font-bold text-[#3f675b]">
              API Key（本地 Ollama 可留空）
              <div className="mt-1 flex items-center gap-1.5">
                <input
                  type={showVectorKey ? 'text' : 'password'}
                  value={vectorConfig.apiKey}
                  onChange={(e) => setVectorConfig((prev) => ({ ...prev, apiKey: e.target.value }))}
                  placeholder="sk-..."
                  className="min-w-0 flex-1 rounded-xl border border-emerald-100 bg-white px-3 py-2 font-mono text-xs"
                />
                <button
                  type="button"
                  onClick={() => setShowVectorKey((v) => !v)}
                  aria-label={showVectorKey ? '隐藏 API Key' : '显示 API Key'}
                  className="rounded-xl border border-emerald-100 bg-white p-2 text-emerald-700"
                >
                  {showVectorKey ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
            </label>

            <label className="flex items-center gap-1.5 text-[10px] font-bold text-[#3f675b]">
              <input
                type="checkbox"
                checked={vectorConfig.rememberApiKey}
                onChange={(e) => setVectorConfig((prev) => ({ ...prev, rememberApiKey: e.target.checked }))}
                className="accent-emerald-600"
              />
              持久化记住 Embedding API Key（否则仅本次会话有效）
            </label>

            <div className="grid grid-cols-2 gap-2.5">
              <label className="block text-[10px] font-bold text-[#3f675b]">
                召回条数 (Top-K: {vectorConfig.topK})
                <input
                  type="number"
                  min={1}
                  max={8}
                  value={vectorConfig.topK}
                  onChange={(e) => setVectorConfig((prev) => ({ ...prev, topK: Number(e.target.value) || 3 }))}
                  className="mt-1 w-full rounded-xl border border-emerald-100 bg-white px-3 py-2 text-xs"
                />
              </label>
              <label className="block text-[10px] font-bold text-[#3f675b]">
                最低相似度阈值 ({vectorConfig.minScore})
                <input
                  type="number"
                  min={0.05}
                  max={0.95}
                  step={0.05}
                  value={vectorConfig.minScore}
                  onChange={(e) => setVectorConfig((prev) => ({ ...prev, minScore: Number(e.target.value) || 0.35 }))}
                  className="mt-1 w-full rounded-xl border border-emerald-100 bg-white px-3 py-2 text-xs"
                />
              </label>
            </div>

            <div className="grid grid-cols-3 gap-2">
              <label className="block text-[9.5px] font-bold text-[#3f675b]">
                分块大小 (0=整条)
                <input
                  type="number"
                  min={0}
                  max={2000}
                  step={50}
                  value={vectorConfig.chunkSize}
                  onChange={(e) => setVectorConfig((prev) => ({ ...prev, chunkSize: Number(e.target.value) || 0 }))}
                  className="mt-1 w-full rounded-xl border border-emerald-100 bg-white px-2.5 py-1.5 text-xs"
                />
              </label>
              <label className="block text-[9.5px] font-bold text-[#3f675b]">
                跳过最近 N 条
                <input
                  type="number"
                  min={0}
                  max={30}
                  step={1}
                  value={vectorConfig.protectRecent}
                  onChange={(e) => setVectorConfig((prev) => ({ ...prev, protectRecent: Math.max(0, Number(e.target.value) || 0) }))}
                  className="mt-1 w-full rounded-xl border border-emerald-100 bg-white px-2.5 py-1.5 text-xs"
                />
              </label>
              <label className="block text-[9.5px] font-bold text-[#3f675b]">
                查询拼接条数
                <input
                  type="number"
                  min={1}
                  max={6}
                  step={1}
                  value={vectorConfig.queryMessages}
                  onChange={(e) => setVectorConfig((prev) => ({ ...prev, queryMessages: Math.max(1, Math.min(6, Number(e.target.value) || 2)) }))}
                  className="mt-1 w-full rounded-xl border border-emerald-100 bg-white px-2.5 py-1.5 text-xs"
                />
              </label>
            </div>
            <label className="flex items-center gap-2 text-[10px] font-bold text-[#3f675b] cursor-pointer">
              <input
                type="checkbox"
                checked={vectorConfig.includeWorldInfo === true}
                onChange={(e) => setVectorConfig((prev) => ({ ...prev, includeWorldInfo: e.target.checked }))}
                className="h-3.5 w-3.5 accent-emerald-600"
              />
              召回的语义片段也参与世界书关键词触发（ST include_wi）
            </label>

            {/* Wave 48: ST extensions/vectors 混合权重、注入位置与缓存管理 */}
            <div className="space-y-2 rounded-2xl border border-teal-200/80 bg-teal-50/40 p-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-[10px] font-black text-teal-900">🎛️ 混合检索权重、注入位置与向量缓存</span>
                <button
                  type="button"
                  onClick={async () => {
                    const stats = await getTavernVectorCacheStatsAsync();
                    if (!window.confirm(`当前向量缓存共 ${stats.indexedDbEntries} 条（内存热缓存 ${stats.memoryEntries} 条），确定一键清空？`)) return;
                    const ok = await clearAllTavernVectorCacheAsync();
                    flashNotice(ok ? '🧹 已清空全部向量缓存，下次对话将按最新配置重新计算嵌入' : '清空向量缓存失败');
                  }}
                  className="rounded-lg border border-rose-200 bg-white px-2 py-0.5 text-[9px] font-bold text-rose-600 hover:bg-rose-50"
                >
                  🧹 清空向量缓存
                </button>
              </div>
              <label className="block text-[9.5px] font-bold text-teal-900">
                <div className="flex items-center justify-between">
                  <span>BM25 词法权重（专有名词精确度 vs 纯语义）</span>
                  <span className="font-mono text-teal-700">{Math.round((vectorConfig.hybridBm25Weight ?? 0.2) * 100)}%</span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={0.8}
                  step={0.05}
                  value={vectorConfig.hybridBm25Weight ?? 0.2}
                  onChange={(e) => setVectorConfig((prev) => ({ ...prev, hybridBm25Weight: Number(e.target.value) }))}
                  className="mt-1 w-full accent-teal-600"
                />
              </label>
              <div className="grid grid-cols-2 gap-2">
                <label className="text-[9.5px] font-bold text-teal-900">
                  召回片段注入位置
                  <select
                    value={vectorConfig.insertPosition || 'system_top'}
                    onChange={(e) => setVectorConfig((prev) => ({
                      ...prev,
                      insertPosition: e.target.value === 'in_chat' ? 'in_chat' : 'system_top',
                    }))}
                    className="mt-1 w-full rounded-xl border border-teal-200 bg-white px-2 py-1 text-[10px] text-slate-800"
                  >
                    <option value="system_top">顶部记忆区（默认）</option>
                    <option value="in_chat">对话流内深度注入 (@D)</option>
                  </select>
                </label>
                {vectorConfig.insertPosition === 'in_chat' && (
                  <label className="text-[9.5px] font-bold text-teal-900">
                    注入深度 (@D0–20)
                    <input
                      type="number"
                      min={0}
                      max={20}
                      value={vectorConfig.insertDepth ?? 2}
                      onChange={(e) => setVectorConfig((prev) => ({
                        ...prev,
                        insertDepth: Math.min(20, Math.max(0, Math.round(Number(e.target.value) || 0))),
                      }))}
                      className="mt-1 w-full rounded-xl border border-teal-200 bg-white px-2 py-1 font-mono text-[10px] text-slate-800"
                    />
                  </label>
                )}
              </div>
            </div>

            {/* ST 1.19 世界书向量语义触发（Vectorized World Info） */}
            <div className="space-y-2 rounded-2xl border border-violet-200/80 bg-violet-50/45 p-3">
              <label className="flex items-center justify-between gap-2 text-[10.5px] font-black text-violet-900 cursor-pointer">
                <span>🧠 启用世界书向量语义触发（ST Vectorized World Info）</span>
                <input
                  type="checkbox"
                  checked={vectorConfig.worldInfoEnabled === true}
                  onChange={(e) => setVectorConfig((prev) => ({ ...prev, worldInfoEnabled: e.target.checked }))}
                  className="h-3.5 w-3.5 accent-violet-600"
                />
              </label>
              <p className="text-[9px] text-violet-800/85">
                未命中字面关键词时，通过稠密向量余弦相似度 + BM25（可选 Rerank）自动唤起语义相关的世界书条目，自动复用上方 Embedding 通道与 IndexedDB 缓存。
              </p>
              {vectorConfig.worldInfoEnabled && (
                <div className="space-y-2 pt-1">
                  <label className="flex items-center gap-2 text-[9.5px] font-bold text-violet-900 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={vectorConfig.worldInfoForAll === true}
                      onChange={(e) => setVectorConfig((prev) => ({ ...prev, worldInfoForAll: e.target.checked }))}
                      className="h-3.5 w-3.5 accent-violet-600"
                    />
                    对全部已启用世界书条目生效（全局语义兜底，不限于单独勾选「向量语义」的条目 · ST enabled_for_all）
                  </label>
                  <div className="grid grid-cols-2 gap-2">
                    <label className="block text-[9.5px] font-bold text-violet-800">
                      单轮最多激活条数 (1-15)
                      <input
                        type="number"
                        min={1}
                        max={15}
                        value={vectorConfig.worldInfoMaxEntries ?? 5}
                        onChange={(e) => setVectorConfig((prev) => ({ ...prev, worldInfoMaxEntries: Math.min(15, Math.max(1, Number(e.target.value) || 5)) }))}
                        className="mt-1 w-full rounded-xl border border-violet-100 bg-white px-2.5 py-1.5 font-mono text-[10px]"
                      />
                    </label>
                    <label className="block text-[9.5px] font-bold text-violet-800">
                      语义相似度阈值 (0.05-0.95)
                      <input
                        type="number"
                        step={0.05}
                        min={0.05}
                        max={0.95}
                        value={vectorConfig.worldInfoMinScore ?? 0.3}
                        onChange={(e) => setVectorConfig((prev) => ({ ...prev, worldInfoMinScore: Math.min(0.95, Math.max(0.05, Number(e.target.value) || 0.3)) }))}
                        className="mt-1 w-full rounded-xl border border-violet-100 bg-white px-2.5 py-1.5 font-mono text-[10px]"
                      />
                    </label>
                  </div>
                </div>
              )}
            </div>

            {/* 混合检索 BM25 + Embedding + Rerank 二次精排 */}
            <div className="space-y-2 rounded-2xl border border-emerald-200/80 bg-emerald-50/45 p-3">
              <label className="flex items-center justify-between gap-2 text-[10.5px] font-black text-emerald-900 cursor-pointer">
                <span>🎯 启用 Rerank 二次精排（BM25 + 向量混合后重排）</span>
                <input
                  type="checkbox"
                  checked={vectorConfig.rerankEnabled === true}
                  onChange={(e) => setVectorConfig((prev) => ({ ...prev, rerankEnabled: e.target.checked }))}
                  className="h-3.5 w-3.5 accent-emerald-600"
                />
              </label>
              <p className="text-[9px] text-emerald-800/80">兼容硅基流动 `/v1/rerank`、Cohere、Jina 与本地 BGE-Reranker。同源域名时留空 Key 会自动复用上方 Embedding Key。</p>
              {vectorConfig.rerankEnabled && (
                <div className="space-y-2 pt-1">
                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                    <label className="block text-[9.5px] font-bold text-[#3f675b]">
                      Rerank 接口地址
                      <input
                        type="text"
                        value={vectorConfig.rerankBaseUrl ?? ''}
                        onChange={(e) => {
                          const nextUrl = e.target.value;
                          setVectorConfig((prev) => {
                            const sameScope = getVectorCredentialScope(prev.rerankBaseUrl || '') === getVectorCredentialScope(nextUrl);
                            return sameScope
                              ? { ...prev, rerankBaseUrl: nextUrl }
                              : { ...prev, rerankBaseUrl: nextUrl, rerankApiKey: '', rerankRememberApiKey: false };
                          });
                        }}
                        placeholder="https://api.siliconflow.cn/v1"
                        className="mt-1 w-full rounded-xl border border-emerald-100 bg-white px-2.5 py-1.5 font-mono text-[10px]"
                      />
                    </label>
                    <label className="block text-[9.5px] font-bold text-[#3f675b]">
                      Rerank 模型 ID
                      <input
                        type="text"
                        value={vectorConfig.rerankModel ?? ''}
                        onChange={(e) => setVectorConfig((prev) => ({ ...prev, rerankModel: e.target.value }))}
                        placeholder="BAAI/bge-reranker-v2-m3"
                        className="mt-1 w-full rounded-xl border border-emerald-100 bg-white px-2.5 py-1.5 font-mono text-[10px]"
                      />
                    </label>
                  </div>
                  <label className="block text-[9.5px] font-bold text-[#3f675b]">
                    独立 Rerank API Key（同域名可留空复用）
                    <input
                      type="password"
                      value={vectorConfig.rerankApiKey || ''}
                      onChange={(e) => setVectorConfig((prev) => ({ ...prev, rerankApiKey: e.target.value }))}
                      placeholder="留空则同域名复用上方 Key"
                      className="mt-1 w-full rounded-xl border border-emerald-100 bg-white px-2.5 py-1.5 font-mono text-[10px]"
                    />
                  </label>
                  <label className="flex items-center gap-2 text-[9.5px] font-bold text-[#3f675b] cursor-pointer">
                    <input
                      type="checkbox"
                      checked={vectorConfig.rerankRememberApiKey === true}
                      onChange={(e) => setVectorConfig((prev) => ({ ...prev, rerankRememberApiKey: e.target.checked }))}
                      className="h-3.5 w-3.5 accent-emerald-600"
                    />
                    在此设备记住独立 Rerank Key
                  </label>
                </div>
              )}
            </div>

            <div className="rounded-2xl border border-teal-200/80 bg-teal-50/50 p-3 space-y-2">
              <label className="flex items-center justify-between gap-2 text-[10.5px] font-black text-[#145547]">
                <span>🧠 入库前先提炼事实摘要（ST vectors.summarize）</span>
                <input
                  type="checkbox"
                  checked={vectorConfig.summarizeBeforeEmbed === true}
                  onChange={(e) => setVectorConfig((prev) => ({ ...prev, summarizeBeforeEmbed: e.target.checked }))}
                  className="h-3.5 w-3.5 accent-teal-600"
                />
              </label>
              <p className="text-[9px] text-teal-800/80">
                超过阈值的长对话在批量向量化入库前，先由当前聊天模型浓缩为客观事实摘要再做 Embedding，可显著减少长篇修辞噪音、提升语义召回精准度。
              </p>
              {vectorConfig.summarizeBeforeEmbed && (
                <div className="space-y-2 pt-1">
                  <label className="block text-[9.5px] font-bold text-[#3f675b]">
                    摘要触发字数阈值（80..2000 字）
                    <input
                      type="number"
                      min={80}
                      max={2000}
                      step={20}
                      value={vectorConfig.summarizeThreshold ?? 240}
                      onChange={(e) => setVectorConfig((prev) => ({
                        ...prev,
                        summarizeThreshold: Math.min(2000, Math.max(80, Number(e.target.value) || 240)),
                      }))}
                      className="mt-1 w-full rounded-xl border border-teal-200 bg-white px-3 py-1.5 font-mono text-xs text-slate-800"
                    />
                  </label>
                  <label className="block text-[9.5px] font-bold text-[#3f675b]">
                    摘要提示词
                    <textarea
                      rows={2}
                      value={vectorConfig.summarizePrompt ?? DEFAULT_VECTOR_SUMMARY_PROMPT}
                      onChange={(e) => setVectorConfig((prev) => ({ ...prev, summarizePrompt: e.target.value }))}
                      className="mt-1 w-full rounded-xl border border-teal-200 bg-white px-3 py-1.5 text-[10.5px] text-slate-800"
                    />
                  </label>
                </div>
              )}
            </div>

            <button
              type="button"
              onClick={handleSaveVectorConfig}
              className="flex w-full items-center justify-center gap-1.5 rounded-xl bg-emerald-600 py-2.5 text-[11px] font-black text-white shadow-sm"
            >
              <Save className="h-3.5 w-3.5" />
              保存向量语义记忆配置
            </button>

            <div className="rounded-2xl border border-emerald-200/80 bg-white/90 p-3 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <div className="text-[10.5px] font-black text-[#145547]">📦 向量索引运维（Vectorize All & 缓存管理）</div>
                  <div className="text-[9.5px] text-slate-500">
                    {vectorStats
                      ? `全局已索引 ${vectorStats.totalEntries} 块 · 当前角色 ${vectorStats.cardEntries} 块 · 约 ${Math.max(1, Math.round(vectorStats.approxBytes / 1024))} KB`
                      : '正在统计 IndexedDB 向量缓存…'}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => void refreshVectorStats()}
                  className="rounded-lg border border-emerald-200 bg-emerald-50 px-2 py-1 text-[9.5px] font-bold text-emerald-700 hover:bg-emerald-100"
                >
                  刷新统计
                </button>
              </div>

              {vectorProgress && vectorProgress.total > 0 && (
                <div className="space-y-1">
                  <div className="flex justify-between text-[9.5px] font-bold text-emerald-800">
                    <span>
                      {vectorProgress.stage === 'summarizing'
                        ? '正在提炼摘要'
                        : vectorProgress.stage === 'scanning'
                          ? '正在校验缓存'
                          : '向量化进度'}
                      ：{vectorProgress.done} / {vectorProgress.total}
                    </span>
                    <span>
                      新增 {vectorProgress.newlyEmbedded} 块
                      {vectorProgress.summarized ? ` · 摘要 ${vectorProgress.summarized} 条` : ''}
                    </span>
                  </div>
                  <div className="h-2 w-full overflow-hidden rounded-full bg-emerald-100">
                    <div
                      className="h-full rounded-full bg-emerald-500 transition-all"
                      style={{ width: `${Math.min(100, Math.round((vectorProgress.done / Math.max(1, vectorProgress.total)) * 100))}%` }}
                    />
                  </div>
                </div>
              )}

              <div className="flex flex-wrap items-center gap-1.5">
                {vectorizing ? (
                  <button
                    type="button"
                    onClick={() => vectorizeControllerRef.current?.abort()}
                    className="rounded-xl bg-rose-500 px-3 py-1.5 text-[10px] font-black text-white shadow-xs"
                  >
                    取消全量向量化
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={async () => {
                      if (vectorizing) return;
                      const store = TavernStore.getInstance();
                      const activeCard = store.getActiveCard();
                      if (!activeCard) return flashNotice('未找到当前角色卡');
                      const saved = saveTavernVectorConfig(vectorConfig);
                      setVectorConfig(saved);
                      vectorizeControllerRef.current?.abort();
                      const controller = new AbortController();
                      vectorizeControllerRef.current = controller;
                      setVectorizing(true);
                      try {
                        const history = (await store.getSessionAsync(activeCard.id)) || [];
                        if (!isMountedRef.current || controller.signal.aborted) return;
                        setVectorProgress({ done: 0, total: history.length, newlyEmbedded: 0 });
                        const llmSysCfg = useAppStore.getState().llmConfig;
                        const tavernModelCfg = store.getTavernModelConfig();
                        const useCustomSum = tavernModelCfg.provider === 'custom';
                        const summarizeFn = saved.summarizeBeforeEmbed
                          ? async (rawText: string, sig?: AbortSignal) => {
                              const promptPack = buildVectorSummaryPrompt(rawText, saved.summarizePrompt);
                              const client = new LLMClient(
                                {
                                  ...llmSysCfg,
                                  apiKey: useCustomSum ? tavernModelCfg.apiKey : llmSysCfg.apiKey,
                                  baseUrl: useCustomSum ? tavernModelCfg.baseUrl : llmSysCfg.baseUrl,
                                  model: useCustomSum ? tavernModelCfg.model : llmSysCfg.model,
                                  temperature: 0.2,
                                  selectedPersonaId: 'custom',
                                },
                                {
                                  hardwareToolsEnabled: false,
                                  generation: {
                                    topP: 0.7,
                                    maxTokens: 220,
                                    historyMessages: 2,
                                    protocol: useCustomSum ? tavernModelCfg.protocol : undefined,
                                    customHeaders: useCustomSum ? tavernModelCfg.customHeaders : undefined,
                                    excludeBodyParams: useCustomSum ? tavernModelCfg.excludeBodyParams : undefined,
                                  },
                                },
                              );
                              const reply = await client.sendMessage(
                                [
                                  { id: 'vec_sum_sys', role: 'system', content: promptPack.systemPrompt, timestamp: Date.now() },
                                  { id: 'vec_sum_usr', role: 'user', content: promptPack.userPrompt, timestamp: Date.now() },
                                ],
                                undefined,
                                undefined,
                                sig,
                              );
                              return String(reply?.reply || '').trim();
                            }
                          : undefined;
                        const res = await vectorizeChatMessagesBatch(
                          activeCard.id,
                          history,
                          saved,
                          (p) => { if (isMountedRef.current) setVectorProgress(p); },
                          controller.signal,
                          summarizeFn ? { summarizeFn } : undefined,
                        );
                        if (!isMountedRef.current) return;
                        flashNotice(`🚀 向量化完成：共 ${res.totalChunks} 块（新增 ${res.newlyEmbedded}，命中缓存 ${res.alreadyCached}${res.summarizedCount > 0 ? `，摘要提炼 ${res.summarizedCount} 条` : ''}）`);
                        await refreshVectorStats();
                      } catch (err) {
                        if (isMountedRef.current && !(err instanceof DOMException && err.name === 'AbortError')) {
                          flashNotice(err instanceof Error ? err.message : '批量向量化失败');
                        }
                      } finally {
                        if (vectorizeControllerRef.current === controller) vectorizeControllerRef.current = null;
                        if (isMountedRef.current) setVectorizing(false);
                      }
                    }}
                    className="rounded-xl bg-gradient-to-r from-emerald-500 to-teal-600 px-3 py-1.5 text-[10px] font-black text-white shadow-xs active:scale-95"
                  >
                    🚀 一键全量向量化当前角色历史
                  </button>
                )}
                {!vectorizing && (
                  <button
                    type="button"
                    onClick={async () => {
                      if (vectorizing) return;
                      const store = TavernStore.getInstance();
                      const activeCard = store.getActiveCard();
                      const saved = saveTavernVectorConfig(vectorConfig);
                      setVectorConfig(saved);
                      const candidates = collectWorldbookVectorCandidates(
                        activeCard,
                        loadTavernWorldbooks(),
                        {
                          chatBoundWorldbookIds: activeCard ? loadChatWorldbookIds(activeCard.id) : [],
                          includeAllEntries: saved.worldInfoForAll === true,
                        },
                      );
                      if (candidates.length === 0) {
                        return flashNotice(saved.worldInfoForAll
                          ? '当前暂无已启用的非蓝灯世界书条目可索引'
                          : '当前没有勾选「向量语义激活」的词条（可勾选上方「对全部世界书条目生效」或先在世界书里标记词条）');
                      }
                      vectorizeControllerRef.current?.abort();
                      const controller = new AbortController();
                      vectorizeControllerRef.current = controller;
                      setVectorizing(true);
                      try {
                        setVectorProgress({ done: 0, total: candidates.length, newlyEmbedded: 0 });
                        const res = await vectorizeWorldbookEntriesBatch(
                          candidates,
                          saved,
                          (p) => { if (isMountedRef.current) setVectorProgress(p); },
                          controller.signal,
                        );
                        if (!isMountedRef.current) return;
                        flashNotice(`🧠 世界书向量预索引完成：共 ${res.totalEntries} 条（新增 ${res.newlyEmbedded}，命中缓存 ${res.alreadyCached}）`);
                        await refreshVectorStats();
                      } catch (err) {
                        if (isMountedRef.current && !(err instanceof DOMException && err.name === 'AbortError')) {
                          flashNotice(err instanceof Error ? err.message : '世界书向量预索引失败');
                        }
                      } finally {
                        if (vectorizeControllerRef.current === controller) vectorizeControllerRef.current = null;
                        if (isMountedRef.current) setVectorizing(false);
                      }
                    }}
                    className="rounded-xl border border-violet-300 bg-violet-50 px-3 py-1.5 text-[10px] font-black text-violet-800 hover:bg-violet-100 active:scale-95"
                  >
                    🧠 一键预索引当前世界书向量
                  </button>
                )}
                <button
                  type="button"
                  disabled={vectorizing}
                  onClick={async () => {
                    const activeCard = TavernStore.getInstance().getActiveCard();
                    if (!activeCard) return;
                    const removed = await clearTavernVectorIndex(activeCard.id);
                    setVectorProgress(null);
                    flashNotice(`已清空「${activeCard.name}」的 ${removed} 条向量索引`);
                    await refreshVectorStats();
                  }}
                  className="rounded-xl border border-amber-200 bg-amber-50 px-2.5 py-1.5 text-[10px] font-bold text-amber-800 hover:bg-amber-100 disabled:opacity-40"
                >
                  清空当前角色索引
                </button>
                <button
                  type="button"
                  disabled={vectorizing}
                  onClick={async () => {
                    const removed = await clearTavernVectorIndex();
                    setVectorProgress(null);
                    flashNotice(`已清空全部 ${removed} 条向量索引缓存`);
                    await refreshVectorStats();
                  }}
                  className="rounded-xl border border-rose-200 bg-rose-50 px-2.5 py-1.5 text-[10px] font-bold text-rose-700 hover:bg-rose-100 disabled:opacity-40"
                >
                  清空全部缓存
                </button>
              </div>
            </div>
          </div>
        </section>
      )}

      {section === 'translation' && (
        <section className="rounded-[26px] border border-sky-200 bg-gradient-to-br from-[#f2f9ff] via-white to-[#f6f4ff] p-4 shadow-[0_12px_30px_rgba(2,132,199,0.08)]">
          <div className="flex items-start justify-between gap-3">
            <div>
              <h3 className="flex items-center gap-1.5 text-sm font-black text-[#124b6e]">
                <Languages className="h-4 w-4 text-sky-600" />
                内置双语翻译管线
              </h3>
              <p className="mt-1 text-[10px] leading-relaxed text-[#4f7289]">
                适合玩英文/日文角色卡，或用英文提示词获得更高 Claude/Gemini 文笔与破甲稳定性。翻译复用当前酒馆模型通道，不污染原文上下文。
              </p>
            </div>
            <label className="flex shrink-0 items-center gap-1.5 rounded-xl border border-sky-200 bg-white px-2.5 py-1.5 text-[10px] font-black text-[#124b6e]">
              <input
                type="checkbox"
                checked={translationConfig.enabled}
                onChange={(e) => setTranslationConfig((prev) => ({ ...prev, enabled: e.target.checked }))}
                className="accent-sky-600"
              />
              启用自动翻译
            </label>
          </div>

          <div className="mt-3.5 space-y-3">
            <div className="space-y-1">
              <div className="text-[10px] font-bold text-[#355c74]">快捷方向预设</div>
              <div className="grid grid-cols-4 gap-1.5">
                {(
                  [
                    { id: 'off', label: '关闭' },
                    { id: 'incoming', label: '仅译 AI' },
                    { id: 'outgoing', label: '仅译我' },
                    { id: 'both', label: '双向互译' },
                  ] as Array<{ id: TavernTranslationQuickMode; label: string }>
                ).map((preset) => {
                  const activeMode = getTranslationQuickMode(translationConfig);
                  const active = activeMode === preset.id;
                  return (
                    <button
                      key={preset.id}
                      type="button"
                      onClick={() => setTranslationConfig((prev) => applyTranslationQuickMode(prev, preset.id))}
                      className={`rounded-xl border py-1.5 text-[10px] font-black transition ${
                        active
                          ? 'border-sky-500 bg-sky-600 text-white shadow-xs'
                          : 'border-sky-100 bg-white text-[#355c74] hover:bg-sky-50'
                      }`}
                    >
                      {preset.label}
                    </button>
                  );
                })}
              </div>
            </div>

            <label className="block text-[10px] font-bold text-[#355c74]">
              自动翻译玩家输入（发给 AI 前）
              <select
                value={translationConfig.translateInputTo}
                onChange={(e) => setTranslationConfig((prev) => ({ ...prev, translateInputTo: e.target.value as TavernTranslationConfig['translateInputTo'] }))}
                className="mt-1 w-full rounded-xl border border-sky-100 bg-white px-3 py-2 text-xs text-slate-800"
              >
                <option value="off">关闭（原文发送）</option>
                <option value="en">自动译为英文发送 (English)</option>
                <option value="ja">自动译为日文发送 (日本語)</option>
                <option value="ko">自动译为韩文发送 (한국어)</option>
              </select>
            </label>

            <label className="block text-[10px] font-bold text-[#355c74]">
              自动翻译 AI 回复（展示给玩家）
              <select
                value={translationConfig.translateOutputTo}
                onChange={(e) => setTranslationConfig((prev) => ({ ...prev, translateOutputTo: e.target.value as TavernTranslationConfig['translateOutputTo'] }))}
                className="mt-1 w-full rounded-xl border border-sky-100 bg-white px-3 py-2 text-xs text-slate-800"
              >
                <option value="zh-CN">自动译为简体中文</option>
                <option value="off">关闭（仅手点消息下方“译”按需翻译）</option>
              </select>
            </label>

            <label className="block text-[10px] font-bold text-[#355c74]">
              译文显示方式
              <select
                value={translationConfig.displayMode}
                onChange={(e) => setTranslationConfig((prev) => ({ ...prev, displayMode: e.target.value as TavernTranslationConfig['displayMode'] }))}
                className="mt-1 w-full rounded-xl border border-sky-100 bg-white px-3 py-2 text-xs text-slate-800"
              >
                <option value="bilingual">双语对照（原文 + 译文同屏）</option>
                <option value="translated_only">优先显示译文（可随时点击切换原文）</option>
              </select>
            </label>

            <label className="flex items-center justify-between rounded-xl border border-sky-100 bg-sky-50/40 px-3 py-2 text-[10.5px] font-bold text-[#2b4d63] cursor-pointer">
              <span>同步翻译 AI 思维链（CoT / Reasoning）</span>
              <input
                type="checkbox"
                checked={translationConfig.translateReasoning === true}
                onChange={(e) => setTranslationConfig((prev) => ({ ...prev, translateReasoning: e.target.checked }))}
                className="h-3.5 w-3.5 accent-sky-600"
              />
            </label>

            <label className="flex items-center justify-between rounded-xl border border-sky-100 bg-sky-50/40 px-3 py-2 text-[10.5px] font-bold text-[#2b4d63] cursor-pointer">
              <span>自动跳过同语种消息（防中文翻中文浪费 Token）</span>
              <input
                type="checkbox"
                checked={translationConfig.autoSkipSameLanguage !== false}
                onChange={(e) => setTranslationConfig((prev) => ({ ...prev, autoSkipSameLanguage: e.target.checked }))}
                className="h-3.5 w-3.5 accent-sky-600"
              />
            </label>

            <label className="flex items-center justify-between rounded-xl border border-sky-100 bg-sky-50/40 px-3 py-2 text-[10.5px] font-bold text-[#2b4d63] cursor-pointer">
              <span>优先复用「辅助轻量模型」执行翻译</span>
              <input
                type="checkbox"
                checked={translationConfig.useUtilityModel !== false}
                onChange={(e) => setTranslationConfig((prev) => ({ ...prev, useUtilityModel: e.target.checked }))}
                className="h-3.5 w-3.5 accent-sky-600"
              />
            </label>

            <button
              type="button"
              onClick={() => {
                const saved = saveTavernTranslationConfig(translationConfig);
                setTranslationConfig(saved);
                flashNotice(saved.enabled ? '双语翻译已启用并保存' : '双语翻译设置已保存（仍可在任意消息下点“译”手动翻译）');
              }}
              className="flex w-full items-center justify-center gap-1.5 rounded-xl bg-sky-600 py-2.5 text-[11px] font-black text-white shadow-sm"
            >
              <Save className="h-3.5 w-3.5" />
              保存双语翻译设置
            </button>
          </div>

          {/* ST 1.19 `extensions/caption` AI 识图自定义提示词与上下文模板 */}
          <div className="mt-4 space-y-2.5 border-t border-sky-100 pt-4">
            <div className="text-[11px] font-black text-slate-800">🖼️ AI 识图提示词与模板（ST extensions/caption）</div>
            <p className="text-[10px] text-slate-500">发送图片给角色时自动生成画面文字记忆，便于纯文本模型或长对话回溯。</p>
            <label className="block text-[10px] font-bold text-[#355c74]">
              识图风格预设
              <select
                value={captionConfig.preset}
                onChange={(e) => {
                  const preset = e.target.value as TavernCaptionPresetId;
                  setCaptionConfig((prev) => ({
                    ...prev,
                    preset,
                    prompt: preset === 'custom' ? prev.prompt : TAVERN_CAPTION_PRESETS[preset].prompt,
                  }));
                }}
                className="mt-1 w-full rounded-xl border border-sky-100 bg-white px-3 py-2 text-xs text-slate-800"
              >
                <option value="objective">客观详述（默认）</option>
                <option value="literary">二次元 / 轻小说氛围描写</option>
                <option value="ocr">截图文字 / OCR 提取优先</option>
                <option value="custom">自定义识图 Prompt</option>
              </select>
            </label>
            <label className="block text-[10px] font-bold text-[#355c74]">
              识图指令 Prompt
              <textarea
                rows={2}
                value={captionConfig.prompt}
                onChange={(e) => setCaptionConfig((prev) => ({ ...prev, preset: 'custom', prompt: e.target.value }))}
                className="mt-1 w-full rounded-xl border border-sky-100 bg-white px-3 py-2 text-[11px] text-slate-800"
              />
            </label>
            <label className="block text-[10px] font-bold text-[#355c74]">
              上下文注入模板（必须含 {'{{caption}}'}，可选 {'{{user}}'} / {'{{char}}'}）
              <input
                type="text"
                value={captionConfig.template}
                onChange={(e) => setCaptionConfig((prev) => ({ ...prev, template: e.target.value }))}
                placeholder="[{{user}} 给 {{char}} 发了一张图片：{{caption}}]"
                className="mt-1 w-full rounded-xl border border-sky-100 bg-white px-3 py-2 font-mono text-[10.5px] text-slate-800"
              />
            </label>
            <label className="flex items-start gap-2 rounded-xl border border-sky-100 bg-sky-50/50 px-3 py-2 text-[10.5px] text-slate-700">
              <input
                type="checkbox"
                checked={Boolean(captionConfig.refineMode)}
                onChange={(e) => {
                  const next = { ...captionConfig, refineMode: e.target.checked };
                  setCaptionConfig(next);
                  saveTavernImageCaptionConfig(next);
                }}
                className="mt-0.5 h-3.5 w-3.5 rounded accent-indigo-600"
              />
              <span>
                <span className="font-black text-slate-800">开启识图精修模式（refine_mode）</span>
                <span className="mt-0.5 block text-[9.5px] text-slate-500">
                  发图或对历史旧图补配描述后，先弹出可编辑确认框微调画面细节，确认后再写入聊天与模型上下文。
                </span>
              </span>
            </label>
            <button
              type="button"
              onClick={() => {
                const saved = saveTavernImageCaptionConfig(captionConfig);
                setCaptionConfig(saved);
                flashNotice('AI 识图提示词与模板已保存');
              }}
              className="flex w-full items-center justify-center gap-1.5 rounded-xl bg-indigo-600 py-2 text-[11px] font-black text-white shadow-sm"
            >
              <Save className="h-3.5 w-3.5" />
              保存识图模板设置
            </button>
          </div>
        </section>
      )}

      {section === 'custom_tts' && (
        <section className="rounded-[26px] border border-purple-200 bg-gradient-to-br from-[#faf5ff] via-white to-[#fff1f8] p-4 shadow-[0_12px_30px_rgba(147,51,234,0.08)]">
          <div className="flex items-start justify-between gap-3">
            <div>
              <h3 className="flex items-center gap-1.5 text-sm font-black text-[#4c1d95]">
                <Volume2 className="h-4 w-4 text-purple-600" />
                自定义 TTS 与流式分句播报
              </h3>
              <p className="mt-1 text-[10px] leading-relaxed text-[#6b4d8b]">
                支持接入 GPT-SoVITS、Fish Audio、OpenAI 兼容 TTS、ElevenLabs 等外部音色，并支持在 AI 流式打字时按自然句边生成边播放语音。
              </p>
            </div>
          </div>

          <div className="mt-3.5 space-y-3">
            <label className="flex items-start gap-2 rounded-2xl border border-purple-200 bg-purple-50/70 p-2.5 text-[10.5px] text-[#4c1d95] cursor-pointer">
              <input
                type="checkbox"
                checked={customTtsConfig.streamingSpeech}
                onChange={(e) => setCustomTtsConfig((prev) => ({ ...prev, streamingSpeech: e.target.checked }))}
                className="mt-0.5 h-3.5 w-3.5 accent-purple-600"
              />
              <span>
                <strong>启用流式分句边生成边播</strong>：开启语音自动播放后，无需等待整段回复生成完毕，每写完一句台词即刻加入语音队列朗读（自动跳过思维链、状态栏与代码）。
              </span>
            </label>

            <label className="block text-[10px] font-bold text-[#58337a]">
              语音合成引擎通道
              <select
                value={customTtsConfig.provider}
                onChange={(e) => {
                  const nextProvider = e.target.value as TavernCustomTtsProvider;
                  const meta = TAVERN_CUSTOM_TTS_PROVIDER_META[nextProvider];
                  setCustomTtsConfig((prev) => {
                    const nextDraft = {
                      ...prev,
                      provider: nextProvider,
                      baseUrl: meta.defaultUrl,
                      model: meta.defaultModel,
                      voiceId: meta.defaultVoice,
                    };
                    return getCustomTtsCredentialScope(prev) === getCustomTtsCredentialScope(nextDraft)
                      ? nextDraft
                      : { ...nextDraft, apiKey: '', rememberApiKey: false };
                  });
                }}
                className="mt-1 w-full rounded-xl border border-purple-100 bg-white px-3 py-2 text-xs text-slate-800"
              >
                {(Object.keys(TAVERN_CUSTOM_TTS_PROVIDER_META) as TavernCustomTtsProvider[]).map((prov) => (
                  <option key={prov} value={prov}>
                    {TAVERN_CUSTOM_TTS_PROVIDER_META[prov].label}
                  </option>
                ))}
              </select>
              <span className="mt-1 block text-[9.5px] font-normal text-[#735494]">
                {TAVERN_CUSTOM_TTS_PROVIDER_META[customTtsConfig.provider].hint}
              </span>
            </label>

            {customTtsConfig.provider !== 'off' && (
              <>
                <label className="block text-[10px] font-bold text-[#58337a]">
                  接口地址 (Base URL)
                  <input
                    value={customTtsConfig.baseUrl}
                    onChange={(e) => setCustomTtsConfig((prev) => {
                      const next = { ...prev, baseUrl: e.target.value };
                      return getCustomTtsCredentialScope(prev) === getCustomTtsCredentialScope(next)
                        ? next
                        : { ...next, apiKey: '', rememberApiKey: false };
                    })}
                    placeholder={TAVERN_CUSTOM_TTS_PROVIDER_META[customTtsConfig.provider].defaultUrl}
                    className="mt-1 w-full rounded-xl border border-purple-100 bg-white px-3 py-2 font-mono text-xs text-slate-800"
                  />
                </label>

                <label className="block text-[10px] font-bold text-[#58337a]">
                  API Key（本地 GPT-SoVITS 可留空）
                  <div className="mt-1 flex items-center gap-1.5">
                    <input
                      type={showTtsKey ? 'text' : 'password'}
                      value={customTtsConfig.apiKey}
                      onChange={(e) => setCustomTtsConfig((prev) => ({ ...prev, apiKey: e.target.value }))}
                      placeholder="sk-... / xi-api-key"
                      className="flex-1 rounded-xl border border-purple-100 bg-white px-3 py-2 font-mono text-xs text-slate-800"
                    />
                    <button
                      type="button"
                      onClick={() => setShowTtsKey((v) => !v)}
                      aria-label={showTtsKey ? '隐藏 API Key' : '显示 API Key'}
                      className="rounded-xl border border-purple-100 bg-white p-2 text-purple-700"
                    >
                      {showTtsKey ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                    </button>
                  </div>
                </label>

                <label className="flex items-center gap-1.5 text-[10px] font-bold text-[#58337a]">
                  <input
                    type="checkbox"
                    checked={customTtsConfig.rememberApiKey}
                    onChange={(e) => setCustomTtsConfig((prev) => ({ ...prev, rememberApiKey: e.target.checked }))}
                    className="accent-purple-600"
                  />
                  在此设备记住 TTS API Key
                </label>

                <div className="grid grid-cols-3 gap-2">
                  <label className="block text-[10px] font-bold text-[#58337a]">
                    模型 ID
                    <input
                      value={customTtsConfig.model}
                      onChange={(e) => setCustomTtsConfig((prev) => ({ ...prev, model: e.target.value }))}
                      placeholder="tts-1"
                      className="mt-1 w-full rounded-xl border border-purple-100 bg-white px-2.5 py-1.5 font-mono text-xs text-slate-800"
                    />
                  </label>
                  <label className="block text-[10px] font-bold text-[#58337a]">
                    {customTtsConfig.provider === 'fish_audio' ? 'Reference ID' : '音色 Voice ID'}
                    <input
                      value={customTtsConfig.voiceId}
                      onChange={(e) => setCustomTtsConfig((prev) => ({ ...prev, voiceId: e.target.value }))}
                      placeholder="alloy / reference_id"
                      className="mt-1 w-full rounded-xl border border-purple-100 bg-white px-2.5 py-1.5 font-mono text-xs text-slate-800"
                    />
                  </label>
                  <label className="block text-[10px] font-bold text-[#58337a]">
                    语速 ({customTtsConfig.speed}x)
                    <input
                      type="number"
                      min={0.5}
                      max={2}
                      step={0.1}
                      value={customTtsConfig.speed}
                      onChange={(e) => setCustomTtsConfig((prev) => ({ ...prev, speed: Number(e.target.value) || 1.0 }))}
                      className="mt-1 w-full rounded-xl border border-purple-100 bg-white px-2.5 py-1.5 font-mono text-xs text-slate-800"
                    />
                  </label>
                </div>

                {customTtsConfig.provider === 'minimax' && (
                  <label className="block text-[10px] font-bold text-[#58337a]">
                    MiniMax Group ID（可选，按账号要求填写）
                    <input
                      value={customTtsConfig.groupId || ''}
                      onChange={(e) => setCustomTtsConfig((prev) => ({ ...prev, groupId: e.target.value }))}
                      placeholder="例如：1801234567890"
                      className="mt-1 w-full rounded-xl border border-purple-100 bg-white px-2.5 py-1.5 font-mono text-xs text-slate-800"
                    />
                  </label>
                )}

                {(customTtsConfig.provider === 'gpt_sovits' || customTtsConfig.provider === 'cosyvoice') && (
                  <div className="space-y-2 rounded-2xl border border-purple-100 bg-white/80 p-2.5">
                    <div className="grid grid-cols-[1fr_auto] gap-2">
                      <label className="block text-[10px] font-bold text-[#58337a]">
                        参考音频路径 (ref_audio_path)
                        <input
                          value={customTtsConfig.refAudioPath || ''}
                          onChange={(e) => setCustomTtsConfig((prev) => ({ ...prev, refAudioPath: e.target.value }))}
                          placeholder="例如：ref/char_happy.wav"
                          className="mt-1 w-full rounded-xl border border-purple-100 bg-white px-2.5 py-1.5 font-mono text-xs text-slate-800"
                        />
                      </label>
                      <label className="block text-[10px] font-bold text-[#58337a]">
                        语种
                        <select
                          value={customTtsConfig.textLang || 'zh'}
                          onChange={(e) => setCustomTtsConfig((prev) => ({ ...prev, textLang: e.target.value as TavernCustomTtsConfig['textLang'] }))}
                          className="mt-1 w-full rounded-xl border border-purple-100 bg-white px-2.5 py-1.5 text-xs text-slate-800"
                        >
                          <option value="zh">中文 (zh)</option>
                          <option value="ja">日语 (ja)</option>
                          <option value="en">英语 (en)</option>
                          <option value="auto">自动 (auto)</option>
                        </select>
                      </label>
                    </div>
                    <label className="block text-[10px] font-bold text-[#58337a]">
                      参考音频对应文本 (prompt_text)
                      <input
                        value={customTtsConfig.promptText || ''}
                        onChange={(e) => setCustomTtsConfig((prev) => ({ ...prev, promptText: e.target.value }))}
                        placeholder="填写参考音频里说的那句话"
                        className="mt-1 w-full rounded-xl border border-purple-100 bg-white px-2.5 py-1.5 text-xs text-slate-800"
                      />
                    </label>
                  </div>
                )}

                {availableCards.length > 0 && (
                  <div className="space-y-2 rounded-2xl border border-purple-100 bg-white/85 p-3">
                    <div className="flex items-center justify-between">
                      <span className="text-[10.5px] font-black text-[#4c2479]">🎭 群聊角色声线映射表 (Voice Map)</span>
                      <span className="text-[9px] text-slate-400">留空则沿用上方默认音色</span>
                    </div>
                    <div className="max-h-40 space-y-1.5 overflow-y-auto pr-1">
                      {availableCards.slice(0, 24).map((card) => {
                        const mappedVoice = customTtsConfig.voiceMap?.[card.id] || '';
                        return (
                          <div key={card.id} className="grid grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)] items-center gap-2">
                            <span className="truncate text-[10px] font-bold text-slate-700" title={card.name}>
                              {card.name}
                            </span>
                            <input
                              value={mappedVoice}
                              onChange={(e) => {
                                const val = e.target.value;
                                setCustomTtsConfig((prev) => {
                                  const nextMap = { ...(prev.voiceMap || {}) };
                                  if (val.trim()) nextMap[card.id] = val;
                                  else delete nextMap[card.id];
                                  return { ...prev, voiceMap: nextMap };
                                });
                              }}
                              placeholder={customTtsConfig.voiceId || '专属 Voice ID / 音色名'}
                              className="rounded-lg border border-purple-100 bg-slate-50/70 px-2 py-1 font-mono text-[10px] text-slate-700 outline-none focus:border-purple-400 focus:bg-white"
                            />
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}
              </>
            )}

            <div className="grid grid-cols-[auto_1fr] gap-2">
              {customTtsConfig.provider !== 'off' && (
                <button
                  type="button"
                  disabled={ttsTesting}
                  onClick={async () => {
                    setTtsTesting(true);
                    try {
                      const saved = saveTavernCustomTtsConfig(customTtsConfig);
                      if (isMountedRef.current) setCustomTtsConfig(saved);
                      await speakWithCustomTts('你好呀，这是一段自定义角色语音通道连通性测试。', saved);
                      flashNotice('自定义 TTS 试听播放完成');
                    } catch (err) {
                      flashNotice(err instanceof Error ? err.message : '自定义 TTS 试听失败');
                    } finally {
                      if (isMountedRef.current) setTtsTesting(false);
                    }
                  }}
                  className="flex items-center justify-center gap-1 rounded-xl border border-purple-200 bg-white px-3 py-2.5 text-[11px] font-black text-purple-700 hover:bg-purple-50 disabled:opacity-50"
                >
                  <Volume2 className="h-3.5 w-3.5" />
                  {ttsTesting ? '合成中…' : '试听测试'}
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  const saved = saveTavernCustomTtsConfig(customTtsConfig);
                  setCustomTtsConfig(saved);
                  flashNotice(
                    saved.provider !== 'off'
                      ? `已启用 ${TAVERN_CUSTOM_TTS_PROVIDER_META[saved.provider].label}${saved.streamingSpeech ? '（含流式分句播报）' : ''}`
                      : `已保存语音配置${saved.streamingSpeech ? '（已启用流式分句边生成边播）' : ''}`,
                  );
                }}
                className="flex w-full items-center justify-center gap-1.5 rounded-xl bg-purple-600 py-2.5 text-[11px] font-black text-white shadow-sm"
              >
                <Save className="h-3.5 w-3.5" />
                保存 TTS 与流式播报设置
              </button>
            </div>

            {/* Galgame 风格打字机 Blip 轻音效 */}
            <div className="mt-3 space-y-2.5 rounded-2xl border border-pink-200/80 bg-pink-50/45 p-3">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <h5 className="text-[11px] font-black text-[#6a214b]">🎹 Galgame 打字机轻音效 (Text Blip)</h5>
                  <p className="text-[9px] text-slate-500">纯 Web Audio 零素材合成，流式吐字时发出柔和轻音，不同角色自动微调专属音高。</p>
                </div>
                <label className="flex shrink-0 items-center gap-1.5 text-[10px] font-black text-pink-700">
                  <input
                    type="checkbox"
                    checked={blipConfig.enabled}
                    onChange={(e) => {
                      const next = saveTavernTextBlipConfig({ enabled: e.target.checked });
                      setBlipConfig(next);
                      if (next.enabled) playTavernTextBlip({ force: true, configOverride: next });
                    }}
                    className="accent-pink-600"
                  />
                  {blipConfig.enabled ? '已开启' : '默认关闭'}
                </label>
              </div>
              <div className="grid grid-cols-3 gap-2">
                <label className="block text-[9.5px] font-bold text-slate-600">
                  音色波形
                  <select
                    value={blipConfig.waveform}
                    onChange={(e) => {
                      const next = saveTavernTextBlipConfig({ waveform: e.target.value as TavernBlipWaveform });
                      setBlipConfig(next);
                      playTavernTextBlip({ force: true, configOverride: next });
                    }}
                    className="mt-1 w-full rounded-xl border border-pink-200 bg-white px-2 py-1 text-[10.5px] text-slate-700"
                  >
                    <option value="sine">柔和正弦</option>
                    <option value="triangle">清脆三角</option>
                    <option value="square">复古方波</option>
                  </select>
                </label>
                <label className="block text-[9.5px] font-bold text-slate-600">
                  基准音高 ({blipConfig.basePitchHz}Hz)
                  <input
                    type="range"
                    min={180}
                    max={920}
                    step={20}
                    value={blipConfig.basePitchHz}
                    onChange={(e) => {
                      const next = saveTavernTextBlipConfig({ basePitchHz: Number(e.target.value) });
                      setBlipConfig(next);
                    }}
                    className="mt-2 w-full accent-pink-500"
                  />
                </label>
                <label className="block text-[9.5px] font-bold text-slate-600">
                  音量 ({Math.round(blipConfig.volume * 100)}%)
                  <input
                    type="range"
                    min={0.02}
                    max={0.3}
                    step={0.02}
                    value={blipConfig.volume}
                    onChange={(e) => {
                      const next = saveTavernTextBlipConfig({ volume: Number(e.target.value) });
                      setBlipConfig(next);
                    }}
                    className="mt-2 w-full accent-pink-500"
                  />
                </label>
              </div>
              <button
                type="button"
                onClick={() => playTavernTextBlip({ force: true, configOverride: blipConfig })}
                className="rounded-xl border border-pink-200 bg-white px-3 py-1 text-[10px] font-bold text-pink-700 hover:bg-pink-50 active:scale-95"
              >
                🔊 试听打字轻音
              </button>
            </div>
          </div>
        </section>
      )}
    </div>
  );
};
