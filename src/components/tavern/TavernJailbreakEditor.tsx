import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Capacitor } from '@capacitor/core';
import { Directory, Encoding, Filesystem } from '@capacitor/filesystem';
import { Share } from '@capacitor/share';
import {
  Check,
  ChevronDown,
  ChevronUp,
  ClipboardPaste,
  Copy,
  Download,
  Eye,
  EyeOff,
  FlaskConical,
  GripVertical,
  Layers,
  Loader2,
  Pin,
  Play,
  Plus,
  Search,
  ShieldAlert,
  ShieldOff,
  Sliders,
  Sparkles,
  Square,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { TavernStore } from '../../core/tavern/tavernData';
import { TavernMacroAutocompletePopover } from './TavernMacroAutocomplete';
import { DelimitedListInput } from './DelimitedListInput';
import type { SillyTavernRegexScript } from '../../core/tavern/tavernRegexScripts';
import { TAVERN_LARGE_STORAGE_HYDRATED_EVENT } from '../../core/tavern/tavernLargeStorage';
import { buildTavernAuxiliaryLlmGenerationOptions } from '../../core/tavern/tavernConnectionProfiles';
import { estimateTavernTokenCount } from '../../core/tavern/tavernMemory';
import { LLMClient } from '../../core/ai/llmClient';
import { DZMMApiClient } from '../../core/tavern/dzmmApiClient';
import { useAppStore } from '../../store/useAppStore';
import {
  BUILT_IN_JAILBREAK_STARTER_PRESETS,
  TAVERN_JAILBREAK_EVENT,
  TAVERN_JAILBREAK_MARKER_LABELS,
  TAVERN_JAILBREAK_MAX_DEPTH,
  TAVERN_JAILBREAK_MAX_ENTRIES,
  TAVERN_JAILBREAK_MAX_FIELD_LENGTH,
  TAVERN_JAILBREAK_MAX_NAME_LENGTH,
  TAVERN_JAILBREAK_MAX_PREFILL_LENGTH,
  TAVERN_JAILBREAK_MAX_PRESETS,
  TAVERN_JAILBREAK_MAX_STOP_STRINGS,
  TAVERN_JAILBREAK_POSITION_LABELS,
  TAVERN_JAILBREAK_POST_PROCESSING_META,
  TAVERN_JAILBREAK_TRIGGER_LABELS,
  buildTavernJailbreakPreview,
  compileTavernJailbreakPayload,
  computeJailbreakPresetDiff,
  convertPresetToInterleavedMarkers,
  countActivePresetEntries,
  expandPresetToGranularMarkers,
  createEmptyTavernJailbreakEntry,
  createEmptyTavernJailbreakPreset,
  duplicateJailbreakPromptEntry,
  estimatePresetTokens,
  exportPresetAsSillyTavernJson,
  getActiveTavernJailbreakPreset,
  hasInterleavedMarkers,
  importTavernJailbreakJson,
  installBuiltInJailbreakPreset,
  loadTavernJailbreakConfig,
  processReplyWithJailbreakPreset,
  resolveActiveTavernJailbreakPreset,
  sanitizeStopStrings,
  sanitizeStripTags,
  sanitizeTriggers,
  saveTavernJailbreakConfig,
  stitchTavernJailbreakPrefill,
  trySaveTavernJailbreakConfig,
  type TavernJailbreakConfig,
  type TavernJailbreakEntry,
  type TavernJailbreakPosition,
  type TavernJailbreakPostProcessing,
  type TavernJailbreakPreset,
  type TavernJailbreakRole,
  type TavernJailbreakTrigger,
} from '../../core/tavern/tavernJailbreak';
import { useOverlayBack } from './useOverlayBack';
import {
  diffJailbreakPresets,
  loadPresetSnapshots,
  savePresetSnapshot,
} from '../../core/tavern/tavernPresetDiff';

interface TavernJailbreakEditorProps {
  compact?: boolean;
  scope?: 'tavern' | 'companion';
  currentModelId?: string;
  onSaved?: (config: TavernJailbreakConfig) => void;
  onSamplersSynced?: () => void;
  onDirtyChange?: (dirty: boolean) => void;
  discardOnUnmountRef?: React.MutableRefObject<boolean>;
}

const ROLE_STYLES: Record<TavernJailbreakRole, string> = {
  system: 'border-violet-200 bg-violet-50 text-violet-700',
  user: 'border-sky-200 bg-sky-50 text-sky-700',
  assistant: 'border-amber-200 bg-amber-50 text-amber-800',
};

const QUICK_HIDDEN_TAGS = ['cot', 'scratchpad', 'analysis', 'plan', 'disclaimer', 'ooc'];
const ALL_TRIGGERS: TavernJailbreakTrigger[] = ['normal', 'continue', 'regenerate', 'swipe', 'group', 'impersonate', 'quiet'];

const diagnoseSandboxError = (errMsg: string): string => {
  const lower = errMsg.toLowerCase();
  if (/prefill|assistant.*last|last message.*user|must end with.*user/i.test(lower)) {
    return '提示：当前接口可能不支持末尾 Assistant Prefill，建议清空或停用 Prefill 条目后重试。';
  }
  if (/system.*first|role.*system|alternat|consecutive|must alternate/i.test(lower)) {
    return '提示：当前接口要求严格的消息角色交替，建议把「消息后处理」切换为「半严格」或「严格交替」。';
  }
  if (/401|403|api key|unauthorized|token/i.test(lower)) {
    return '提示：请先检查酒馆或系统设置的 API Key 与接口地址是否正确。';
  }
  return '';
};

const shortPositionBadge = (entry: TavernJailbreakEntry): string => {
  if (entry.marker) return '结构槽位';
  if (entry.position === 'before_system') return '前置';
  if (entry.position === 'after_system') return '设定后';
  if (entry.position === 'prefill') return 'Prefill';
  const orderVal = Number.isFinite(Number(entry.order)) ? Math.round(Number(entry.order)) : 100;
  return orderVal !== 100 ? `@D${entry.depth}·#${orderVal}` : `@D${entry.depth}`;
};

export const TavernJailbreakEditor: React.FC<TavernJailbreakEditorProps> = ({
  compact = false,
  scope = 'tavern',
  currentModelId,
  onSaved,
  onSamplersSynced,
  onDirtyChange,
  discardOnUnmountRef,
}) => {
  const [config, setConfig] = useState<TavernJailbreakConfig>(() => loadTavernJailbreakConfig());
  const [savedNotice, setSavedNotice] = useState<string>('');
  const [errorNotice, setErrorNotice] = useState<string>('');
  const [dirty, setDirty] = useState(false);
  const [showPreview, setShowPreview] = useState(false);
  const [macroFocus, setMacroFocus] = useState<{ entryId: string; cursor: number; forceOpen: boolean } | null>(null);
  const [showSandbox, setShowSandbox] = useState(false);
  const [sandboxTrigger, setSandboxTrigger] = useState<TavernJailbreakTrigger>('normal');
  const [sandboxInput, setSandboxInput] = useState('请用简短两句话按当前设定回应我。');
  const [sandboxLoading, setSandboxLoading] = useState(false);
  const [sandboxResult, setSandboxResult] = useState<{
    cleaned: string;
    raw: string;
    latencyMs: number;
    channelLabel: string;
    presetName: string;
    appliedCount: number;
  } | null>(null);
  const [sandboxShowRaw, setSandboxShowRaw] = useState(false);
  const [sandboxError, setSandboxError] = useState('');
  const [showPasteImport, setShowPasteImport] = useState(false);
  const [pasteJsonDraft, setPasteJsonDraft] = useState('');
  const [pasteNameDraft, setPasteNameDraft] = useState('');
  const [entrySearch, setEntrySearch] = useState('');
  const [onlyEnabledEntries, setOnlyEnabledEntries] = useState(false);
  const [entryFilterMode, setEntryFilterMode] = useState<'all' | 'enabled' | 'disabled' | 'in_chat'>('all');
  const [showDiffPanel, setShowDiffPanel] = useState(false);
  const [diffBaseKey, setDiffBaseKey] = useState('');
  const [snapshotTick, setSnapshotTick] = useState(0);
  const [stripTagDraft, setStripTagDraft] = useState<string>(() => (
    getActiveTavernJailbreakPreset(loadTavernJailbreakConfig())?.stripTags.join(', ') || ''
  ));
  const [stopStringsDraft, setStopStringsDraft] = useState<string>(() => (
    getActiveTavernJailbreakPreset(loadTavernJailbreakConfig())?.stopStrings.join('\n') || ''
  ));
  const [expandedIds, setExpandedIds] = useState<Record<string, boolean>>(() => {
    const initial = getActiveTavernJailbreakPreset(loadTavernJailbreakConfig());
    if (!initial || initial.entries.length > 4) return {};
    return Object.fromEntries(initial.entries.filter((e) => !e.marker).map((e) => [e.id, true]));
  });
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const noticeTimerRef = useRef<number | null>(null);
  const silentSaveTimerRef = useRef<number | null>(null);
  const undoStackRef = useRef<TavernJailbreakConfig[]>([]);
  const redoStackRef = useRef<TavernJailbreakConfig[]>([]);
  const [undoCount, setUndoCount] = useState(0);
  const [redoCount, setRedoCount] = useState(0);
  const sandboxControllerRef = useRef<AbortController | null>(null);
  const latestConfigRef = useRef<TavernJailbreakConfig>(config);
  const dirtyRef = useRef<boolean>(false);
  latestConfigRef.current = config;
  dirtyRef.current = dirty;

  useEffect(() => {
    onDirtyChange?.(dirty);
  }, [dirty, onDirtyChange]);

  useEffect(() => () => {
    if (silentSaveTimerRef.current !== null) {
      window.clearTimeout(silentSaveTimerRef.current);
      silentSaveTimerRef.current = null;
      if (dirtyRef.current && !discardOnUnmountRef?.current) {
        trySaveTavernJailbreakConfig(latestConfigRef.current, { silent: true });
      }
    }
  }, [discardOnUnmountRef]);

  useEffect(() => {
    const sync = (event: Event) => {
      const detail = (event as CustomEvent<TavernJailbreakConfig>).detail;
      if (detail) {
        setConfig(detail);
        latestConfigRef.current = detail;
        const nextActive = getActiveTavernJailbreakPreset(detail);
        setStripTagDraft(nextActive?.stripTags.join(', ') || '');
        setStopStringsDraft(nextActive?.stopStrings.join('\n') || '');
        setDirty(false);
        dirtyRef.current = false;
      }
    };
    const onHydrated = () => {
      if (dirtyRef.current) return;
      const next = loadTavernJailbreakConfig();
      setConfig(next);
      latestConfigRef.current = next;
      const nextActive = getActiveTavernJailbreakPreset(next);
      setStripTagDraft(nextActive?.stripTags.join(', ') || '');
      setStopStringsDraft(nextActive?.stopStrings.join('\n') || '');
      setExpandedIds(
        nextActive && nextActive.entries.length <= 4
          ? Object.fromEntries(nextActive.entries.filter((e) => !e.marker).map((e) => [e.id, true]))
          : {},
      );
    };
    window.addEventListener(TAVERN_JAILBREAK_EVENT, sync);
    window.addEventListener(TAVERN_LARGE_STORAGE_HYDRATED_EVENT, onHydrated);
    return () => {
      window.removeEventListener(TAVERN_JAILBREAK_EVENT, sync);
      window.removeEventListener(TAVERN_LARGE_STORAGE_HYDRATED_EVENT, onHydrated);
      if (noticeTimerRef.current) window.clearTimeout(noticeTimerRef.current);
      if (silentSaveTimerRef.current !== null) {
        window.clearTimeout(silentSaveTimerRef.current);
        silentSaveTimerRef.current = null;
      }
      sandboxControllerRef.current?.abort();
      if (dirtyRef.current && !discardOnUnmountRef?.current) {
        saveTavernJailbreakConfig(latestConfigRef.current);
      }
    };
  }, [discardOnUnmountRef]);

  const flashNotice = (msg: string) => {
    setErrorNotice('');
    setSavedNotice(msg);
    if (noticeTimerRef.current) window.clearTimeout(noticeTimerRef.current);
    noticeTimerRef.current = window.setTimeout(() => setSavedNotice(''), 3200);
  };

  const activePreset = getActiveTavernJailbreakPreset(config) ?? config.presets[0];
  const isInterleaved = hasInterleavedMarkers(activePreset);
  const presentMarkerCount = useMemo(
    () => activePreset.entries.filter((e) => Boolean(e.marker)).length,
    [activePreset.entries],
  );
  const resolvedForModel = useMemo(
    () => resolveActiveTavernJailbreakPreset(config, currentModelId),
    [config, currentModelId],
  );
  const activeEntryCount = countActivePresetEntries(activePreset);
  const activeTokenEstimate = useMemo(() => estimatePresetTokens(activePreset), [activePreset]);

  const cancelPendingSilentSave = () => {
    if (silentSaveTimerRef.current !== null) {
      window.clearTimeout(silentSaveTimerRef.current);
      silentSaveTimerRef.current = null;
    }
  };

  const persistNow = (next: TavernJailbreakConfig, toastText?: string) => {
    cancelPendingSilentSave();
    const { config: saved, persisted } = trySaveTavernJailbreakConfig(next);
    setConfig(saved);
    latestConfigRef.current = saved;
    if (!persisted) {
      setErrorNotice('本地存储空间不足，破甲方案未能写入磁盘，请先清理旧方案或旧存档。');
      return;
    }
    setDirty(false);
    dirtyRef.current = false;
    onSaved?.(saved);
    if (toastText) flashNotice(toastText);
  };

  const scheduleDebouncedSilentSave = (next: TavernJailbreakConfig) => {
    cancelPendingSilentSave();
    silentSaveTimerRef.current = window.setTimeout(() => {
      silentSaveTimerRef.current = null;
      const { persisted } = trySaveTavernJailbreakConfig(latestConfigRef.current, { silent: true });
      if (!persisted) {
        setErrorNotice('本地存储空间不足，最新编辑未能写入磁盘，请先清理旧方案或旧存档。');
      }
    }, 450);
  };

  const pushUndoSnapshot = (snapshot: TavernJailbreakConfig) => {
    const stack = undoStackRef.current;
    stack.push(snapshot);
    if (stack.length > 15) stack.shift();
    redoStackRef.current = [];
    setUndoCount(stack.length);
    setRedoCount(0);
  };

  const handleUndo = () => {
    const prev = undoStackRef.current.pop();
    if (!prev) return;
    cancelPendingSilentSave();
    redoStackRef.current.push(latestConfigRef.current);
    setUndoCount(undoStackRef.current.length);
    setRedoCount(redoStackRef.current.length);
    latestConfigRef.current = prev;
    setConfig(prev);
    const restoredPrevPreset = getActiveTavernJailbreakPreset(prev);
    if (restoredPrevPreset) {
      setStripTagDraft((restoredPrevPreset.stripTags || []).join(', '));
      setStopStringsDraft((restoredPrevPreset.stopStrings || []).join('\n'));
    }
    scheduleDebouncedSilentSave(prev);
    setDirty(true);
    dirtyRef.current = true;
    flashNotice('↩️ 已撤销上一步破甲预设修改');
  };

  const handleRedo = () => {
    const next = redoStackRef.current.pop();
    if (!next) return;
    cancelPendingSilentSave();
    undoStackRef.current.push(latestConfigRef.current);
    setUndoCount(undoStackRef.current.length);
    setRedoCount(redoStackRef.current.length);
    latestConfigRef.current = next;
    setConfig(next);
    const restoredNextPreset = getActiveTavernJailbreakPreset(next);
    if (restoredNextPreset) {
      setStripTagDraft((restoredNextPreset.stripTags || []).join(', '));
      setStopStringsDraft((restoredNextPreset.stopStrings || []).join('\n'));
    }
    scheduleDebouncedSilentSave(next);
    setDirty(true);
    dirtyRef.current = true;
    flashNotice('↪️ 已重做破甲预设修改');
  };

  const updateActivePreset = (updater: (preset: TavernJailbreakPreset) => TavernJailbreakPreset) => {
    setErrorNotice('');
    const prev = latestConfigRef.current;
    const next: TavernJailbreakConfig = {
      ...prev,
      presets: prev.presets.map((preset) => (
        preset.id === activePreset.id
          ? { ...updater(preset), updatedAt: Date.now() }
          : preset
      )),
    };
    pushUndoSnapshot(prev);
    latestConfigRef.current = next;
    setConfig(next);
    // Wave 53: 450ms 防抖静默落盘，消除 60-120 条大预设打字卡顿，卸载时自动刷盘防丢
    scheduleDebouncedSilentSave(next);
    setDirty(true);
    dirtyRef.current = true;
  };

  const updateEntry = (entryId: string, patch: Partial<TavernJailbreakEntry>) => {
    updateActivePreset((preset) => ({
      ...preset,
      entries: preset.entries.map((entry) => {
        if (entry.id !== entryId) return entry;
        if (entry.marker) {
          return {
            ...entry,
            enabled: patch.enabled ?? entry.enabled,
          };
        }
        const nextPosition = patch.position ?? entry.position;
        const nextRole = nextPosition === 'prefill'
          ? 'assistant'
          : (patch.role ?? entry.role);
        return {
          ...entry,
          ...patch,
          position: nextPosition,
          role: nextRole,
          depth: nextPosition === 'in_chat'
            ? Math.min(TAVERN_JAILBREAK_MAX_DEPTH, Math.max(0, Number(patch.depth ?? entry.depth) || 0))
            : 0,
          order: patch.order !== undefined
            ? (Number.isFinite(Number(patch.order)) ? Math.min(10_000, Math.max(-10_000, Math.round(Number(patch.order)))) : 100)
            : entry.order,
        };
      }),
    }));
  };

  const toggleEntryTrigger = (entry: TavernJailbreakEntry, trigger: TavernJailbreakTrigger | 'all') => {
    if (trigger === 'all') {
      updateEntry(entry.id, { triggers: undefined });
      return;
    }
    const current = entry.triggers ?? [];
    const nextRaw = current.includes(trigger)
      ? current.filter((t) => t !== trigger)
      : [...current, trigger];
    updateEntry(entry.id, { triggers: sanitizeTriggers(nextRaw) });
  };

  const handleEnableInterleavedMode = () => {
    if (presentMarkerCount >= 5) return;
    updateActivePreset((preset) => convertPresetToInterleavedMarkers(preset));
    flashNotice(
      presentMarkerCount === 0
        ? '已开启全积木混排：可自由上下移动角色卡、世界书、记忆与历史槽位'
        : '已补全缺失的结构槽位',
    );
  };

  const [draggedEntryId, setDraggedEntryId] = useState<string | null>(null);
  const [dragOverEntryId, setDragOverEntryId] = useState<string | null>(null);

  const reorderEntryByDrag = (sourceId: string, targetId: string) => {
    if (!sourceId || !targetId || sourceId === targetId) return;
    updateActivePreset((preset) => {
      const fromIdx = preset.entries.findIndex((e) => e.id === sourceId);
      const toIdx = preset.entries.findIndex((e) => e.id === targetId);
      if (fromIdx < 0 || toIdx < 0 || fromIdx === toIdx) return preset;
      const nextEntries = [...preset.entries];
      const [moved] = nextEntries.splice(fromIdx, 1);
      nextEntries.splice(toIdx, 0, moved);
      return { ...preset, entries: nextEntries };
    });
  };

  const totalEnabledPresetTokens = useMemo(() => {
    let sum = 0;
    for (const entry of activePreset.entries) {
      if (!entry.enabled || entry.marker) continue;
      if (entry.content.trim()) sum += estimateTavernTokenCount(entry.content);
    }
    return sum;
  }, [activePreset.entries]);

  const moveEntry = (entryId: string, delta: -1 | 1) => {
    const query = entrySearch.trim().toLowerCase();
    const isFiltering = Boolean(query || onlyEnabledEntries || entryFilterMode !== 'all');
    updateActivePreset((preset) => {
      const idx = preset.entries.findIndex((e) => e.id === entryId);
      if (idx < 0) return preset;
      let target = idx + delta;
      if (isFiltering) {
        const visibleIndices = preset.entries
          .map((e, i) => ({ e, i }))
          .filter(({ e }) => {
            if ((onlyEnabledEntries || entryFilterMode === 'enabled') && !e.enabled) return false;
            if (entryFilterMode === 'disabled' && e.enabled) return false;
            if (entryFilterMode === 'in_chat' && e.position !== 'in_chat') return false;
            if (!query) return true;
            return e.name.toLowerCase().includes(query)
              || e.content.toLowerCase().includes(query)
              || e.role.toLowerCase().includes(query);
          })
          .map(({ i }) => i);
        const visPos = visibleIndices.indexOf(idx);
        const nextVisPos = visPos + delta;
        if (visPos < 0 || nextVisPos < 0 || nextVisPos >= visibleIndices.length) return preset;
        target = visibleIndices[nextVisPos];
      }
      if (target < 0 || target >= preset.entries.length) return preset;
      const nextEntries = [...preset.entries];
      [nextEntries[idx], nextEntries[target]] = [nextEntries[target], nextEntries[idx]];
      return { ...preset, entries: nextEntries };
    });
  };

  const addEntry = () => {
    if (activePreset.entries.length >= TAVERN_JAILBREAK_MAX_ENTRIES) {
      setErrorNotice(`单个方案最多添加 ${TAVERN_JAILBREAK_MAX_ENTRIES} 个条目。`);
      return;
    }
    const created = createEmptyTavernJailbreakEntry({
      name: `自定义条目 ${activePreset.entries.length + 1}`,
      position: isInterleaved ? 'after_system' : 'in_chat',
      depth: 0,
      role: 'system',
    });
    updateActivePreset((preset) => ({
      ...preset,
      entries: [...preset.entries, created],
    }));
    setExpandedIds((prev) => ({ ...prev, [created.id]: true }));
  };

  const moveEntryToEdge = (entryId: string, edge: 'top' | 'bottom') => {
    updateActivePreset((preset) => {
      const idx = preset.entries.findIndex((e) => e.id === entryId);
      if (idx < 0) return preset;
      const nextEntries = [...preset.entries];
      const [moved] = nextEntries.splice(idx, 1);
      if (edge === 'top') nextEntries.unshift(moved);
      else nextEntries.push(moved);
      return { ...preset, entries: nextEntries };
    });
    flashNotice(edge === 'top' ? '已置顶该条目' : '已置底该条目');
  };

  const removeEntry = (entryId: string) => {
    const target = activePreset.entries.find((e) => e.id === entryId);
    if (target && !target.marker && target.content.trim().length > 40) {
      if (!window.confirm(`确定删除条目「${target.name || '未命名条目'}」吗？（删除后也可点击底部撤销按钮恢复）`)) return;
    }
    updateActivePreset((preset) => ({
      ...preset,
      entries: preset.entries.filter((e) => e.id !== entryId),
    }));
    flashNotice('已移除条目（可点击底部「撤销」恢复）');
  };

  const cloneEntry = (entryId: string) => {
    const res = duplicateJailbreakPromptEntry(activePreset.entries, entryId);
    if (!res.duplicated) {
      if (res.reason === 'limit') setErrorNotice(`单个方案最多添加 ${TAVERN_JAILBREAK_MAX_ENTRIES} 个条目。`);
      return;
    }
    const created = res.duplicated;
    updateActivePreset((preset) => ({ ...preset, entries: res.entries }));
    setExpandedIds((prev) => ({ ...prev, [created.id]: true }));
    flashNotice(`已复制条目「${created.name}」`);
  };

  const handleToggleEnabled = () => {
    const current = latestConfigRef.current;
    const nextEnabled = !current.enabled;
    persistNow(
      { ...current, enabled: nextEnabled },
      nextEnabled ? '已启用破甲预设编排' : '已关闭破甲预设编排',
    );
  };

  const handleSelectPreset = (id: string) => {
    const current = latestConfigRef.current;
    if (id === current.activePresetId) return;
    const target = current.presets.find((p) => p.id === id);
    persistNow({ ...current, activePresetId: id }, `已切换至「${target?.name || '方案'}」`);
    setStripTagDraft(target?.stripTags.join(', ') || '');
    setStopStringsDraft(target?.stopStrings.join('\n') || '');
    setEntrySearch('');
    setOnlyEnabledEntries(false);
    setEntryFilterMode('all');
    setDiffBaseKey('');
    if (target) {
      setExpandedIds(target.entries.length <= 4 ? Object.fromEntries(target.entries.filter((e) => !e.marker).map((e) => [e.id, true])) : {});
    }
  };

  const handleAddPreset = () => {
    const current = latestConfigRef.current;
    if (current.presets.length >= TAVERN_JAILBREAK_MAX_PRESETS) {
      setErrorNotice(`最多可保存 ${TAVERN_JAILBREAK_MAX_PRESETS} 套方案，请先删除旧方案。`);
      return;
    }
    const created = createEmptyTavernJailbreakPreset(`方案 ${current.presets.length + 1}`);
    persistNow({
      ...current,
      activePresetId: created.id,
      presets: [...current.presets, created],
    }, `已新建「${created.name}」`);
    setStripTagDraft('');
    setStopStringsDraft('');
    setExpandedIds(Object.fromEntries(created.entries.map((e) => [e.id, true])));
  };

  const handleDuplicatePreset = () => {
    const current = latestConfigRef.current;
    if (current.presets.length >= TAVERN_JAILBREAK_MAX_PRESETS) {
      setErrorNotice(`最多可保存 ${TAVERN_JAILBREAK_MAX_PRESETS} 套方案，请先删除旧方案。`);
      return;
    }
    const copy: TavernJailbreakPreset = {
      ...activePreset,
      id: `jb_copy_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      name: `${activePreset.name} 副本`.slice(0, TAVERN_JAILBREAK_MAX_NAME_LENGTH),
      entries: activePreset.entries.map((e, idx) => (
        e.marker ? { ...e } : { ...e, id: `entry_c_${idx}_${Date.now()}` }
      )),
      updatedAt: Date.now(),
    };
    persistNow({
      ...current,
      activePresetId: copy.id,
      presets: [...current.presets, copy],
    }, `已复制「${copy.name}」`);
  };

  const handleDeletePreset = () => {
    const current = latestConfigRef.current;
    if (current.presets.length <= 1) return;
    if (
      typeof window !== 'undefined'
      && typeof window.confirm === 'function'
      && !window.confirm(`确定永久删除预设方案「${activePreset.name}」（共 ${activePreset.entries.length} 条条目）吗？此操作无法撤销。`)
    ) {
      return;
    }
    const remaining = current.presets.filter((preset) => preset.id !== activePreset.id);
    persistNow({
      ...current,
      activePresetId: remaining[0].id,
      presets: remaining,
    }, `已删除「${activePreset.name}」`);
    setStripTagDraft(remaining[0].stripTags.join(', '));
    setStopStringsDraft(remaining[0].stopStrings.join('\n'));
  };

  const handleExportSillyTavern = async () => {
    const payload = exportPresetAsSillyTavernJson(activePreset);
    const filename = `${activePreset.name.replace(/[\\/:*?"<>|]/g, '_') || 'preset'}-sillytavern.json`;
    try {
      if (Capacitor.isNativePlatform()) {
        const saved = await Filesystem.writeFile({
          path: filename,
          data: payload,
          encoding: Encoding.UTF8,
          directory: Directory.Cache,
        });
        await Share.share({ title: `导出 ${activePreset.name}`, files: [saved.uri] });
      } else {
        const blob = new Blob([payload], { type: 'application/json;charset=utf-8' });
        const url = URL.createObjectURL(blob);
        const link = document.createElement('a');
        link.href = url;
        link.download = filename;
        document.body.appendChild(link);
        link.click();
        link.remove();
        window.setTimeout(() => URL.revokeObjectURL(url), 1000);
      }
      flashNotice('已导出 SillyTavern 兼容 JSON');
    } catch {
      try {
        await navigator.clipboard.writeText(payload);
        flashNotice('导出文件受限，已改为复制 JSON 到剪贴板');
      } catch {
        setErrorNotice('导出失败，请重试或改用导入/粘贴同步。');
      }
    }
  };

  const applyImportedText = (text: string, fallbackName: string) => {
    const result = importTavernJailbreakJson(config, text, fallbackName);
    if (result.error) {
      setErrorNotice(result.error);
      return false;
    }
    const formatLabel = result.detectedFormat === 'sillytavern'
      ? 'SillyTavern 预设'
      : result.detectedFormat === 'risuai'
        ? 'RisuAI 预设'
        : '幻触方案';
    const hasEntries = (result.importedEntryCount ?? 0) > 0;
    const autoEnabled = !config.enabled && hasEntries;
    const nextConfig: TavernJailbreakConfig = autoEnabled
      ? {
          ...result.config,
          enabled: true,
          ...(scope === 'companion' ? { applyToCompanion: true } : {}),
        }
      : result.config;
    persistNow(
      nextConfig,
      autoEnabled
        ? `已导入并自动启用 ${formatLabel}（${result.importedEntryCount ?? 0} 条有效提示词）`
        : `已导入 ${formatLabel}（${result.importedEntryCount ?? 0} 条有效提示词）`,
    );
    const importedActive = getActiveTavernJailbreakPreset(result.config);
    setStripTagDraft(importedActive?.stripTags.join(', ') || '');
    setStopStringsDraft(importedActive?.stopStrings.join('\n') || '');
    setEntrySearch('');
    setOnlyEnabledEntries(false);
    setExpandedIds(importedActive && importedActive.entries.length <= 4
      ? Object.fromEntries(importedActive.entries.filter((e) => !e.marker).map((e) => [e.id, true]))
      : {});
    return true;
  };

  const handleImportFile = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    try {
      const text = await file.text();
      applyImportedText(text, file.name);
    } catch {
      setErrorNotice('读取文件失败，请确认文件为有效 JSON。');
    }
  };

  const handlePasteImportSubmit = () => {
    if (!pasteJsonDraft.trim()) {
      setErrorNotice('请先粘贴 SillyTavern / RisuAI / 幻触预设的 JSON 内容。');
      return;
    }
    if (applyImportedText(pasteJsonDraft, pasteNameDraft.trim() || '粘贴导入预设')) {
      setPasteJsonDraft('');
      setPasteNameDraft('');
      setShowPasteImport(false);
    }
  };

  const handleSyncImportedSamplers = () => {
    if (!activePreset.importedSamplers) return;
    const store = TavernStore.getInstance();
    const currentGen = store.getGenerationConfig();
    const savedGen = store.saveGenerationConfig({
      ...currentGen,
      presetId: 'custom',
      ...activePreset.importedSamplers,
    });
    if (!savedGen) {
      setErrorNotice('保存采样参数失败，请检查浏览器存储空间。');
      return;
    }
    const { topK, minP, repetitionPenalty, seed, verbosity, customBody, promptCacheTtl } = activePreset.importedSamplers;
    const hasAdvancedSamplers =
      topK !== undefined
      || minP !== undefined
      || repetitionPenalty !== undefined
      || seed !== undefined
      || verbosity !== undefined
      || customBody !== undefined
      || promptCacheTtl !== undefined;
    const modelCfg = store.getTavernModelConfig();
    let syncedAdvanced = false;
    if (hasAdvancedSamplers && modelCfg.provider !== 'dzmm') {
      try {
        store.setTavernModelConfig({
          ...modelCfg,
          ...(topK !== undefined ? { topK } : {}),
          ...(minP !== undefined ? { minP } : {}),
          ...(repetitionPenalty !== undefined ? { repetitionPenalty } : {}),
          ...(seed !== undefined ? { seed } : {}),
          ...(verbosity !== undefined ? { verbosity } : {}),
          ...(customBody !== undefined ? { customBody } : {}),
          ...(promptCacheTtl !== undefined ? { promptCacheTtl } : {}),
        });
        syncedAdvanced = true;
      } catch {
        // 模型配置未填写完整时不阻断基础采样同步
      }
    }
    onSamplersSynced?.();
    flashNotice(
      syncedAdvanced
        ? '已同步基础及高级采样参数（TopK / MinP / RP / Seed / Verbosity / CustomBody / Cache TTL）至酒馆生成与通道设置'
        : '已将此预设的推荐采样参数同步至酒馆生成设置',
    );
  };

  const toggleQuickTag = (tag: string) => {
    const current = activePreset.stripTags;
    const exists = current.some((t) => t.toLowerCase() === tag.toLowerCase());
    const next = exists
      ? current.filter((t) => t.toLowerCase() !== tag.toLowerCase())
      : sanitizeStripTags([...current, tag]);
    setStripTagDraft(next.join(', '));
    updateActivePreset((p) => ({ ...p, stripTags: next }));
  };

  const handleRunSandboxTest = async () => {
    const testText = sandboxInput.trim().slice(0, 4_000);
    if (!testText || sandboxLoading) return;
    sandboxControllerRef.current?.abort();
    const controller = new AbortController();
    sandboxControllerRef.current = controller;
    setSandboxLoading(true);
    setSandboxError('');
    setSandboxResult(null);
    setSandboxShowRaw(false);
    const startedAt = performance.now();

    try {
      const store = TavernStore.getInstance();
      const tavernModel = store.getTavernModelConfig();
      const currentGen = store.getGenerationConfig();
      const appLlm = useAppStore.getState().llmConfig;
      const isCompanionScope = scope === 'companion';
      const effectiveModelId = currentModelId
        || (isCompanionScope || tavernModel.provider === 'system' ? appLlm.model : tavernModel.model);
      const userName = isCompanionScope ? '你' : (tavernModel.userName || '旅人');
      const compiled = compileTavernJailbreakPayload({
        systemPrompt: '你是沙盒测试角色 Ren。请仅以纯文本自然回应下方测试消息，不执行任何真实硬件控制。',
        messages: [
          { id: 'sandbox_u1', role: 'user', content: testText, timestamp: Date.now() },
        ],
        config: { ...config, enabled: true, autoMatchByModel: false, activePresetId: activePreset.id },
        macroContext: { char: 'Ren', user: userName, allowDeviceTime: currentGen.allowAiReadDeviceTime === true },
        currentModelId: effectiveModelId,
        trigger: sandboxTrigger,
        pure: true,
        markerSlots: {
          char_card: '你是沙盒测试角色 Ren。请仅以纯文本自然回应下方测试消息，不执行任何真实硬件控制。',
          worldbook: '（沙盒试跑：无额外世界书条目）',
          player_profile: `用户称呼：${userName}`,
          memory: '',
        },
      });

      let cleaned = '';
      let raw = '';
      let channelLabel = '';

      const sandboxMaxTokens = Math.min(Math.max(currentGen.maxTokens, 1_500), 4_096);
      if (!isCompanionScope && tavernModel.provider === 'dzmm') {
        channelLabel = `DZMM · ${tavernModel.model}`;
        const dzmmSandboxCard = {
          id: 'sandbox_card',
          name: 'Ren',
          avatar: '🧪',
          tag: '沙盒测试',
          description: '沙盒测试角色',
          personality: '',
          scenario: '',
          firstMessage: '',
          hardwareEnchanted: false,
          source: 'preset' as const,
        };
        raw = await DZMMApiClient.chatWithCard({
          apiToken: tavernModel.apiKey,
          model: tavernModel.model,
          userName,
          card: dzmmSandboxCard,
          messages: compiled.messages.map((m) => ({ role: m.role, content: m.content })),
          context: '',
          systemPrompt: compiled.systemPrompt,
          signal: controller.signal,
          temperature: currentGen.temperature,
          topP: currentGen.topP,
          maxTokens: sandboxMaxTokens,
          ...(compiled.stopStrings.length > 0 ? { stop: compiled.stopStrings } : {}),
          historyMessages: Math.max(1, compiled.messages.length),
          rawReturn: true,
        });
        cleaned = processReplyWithJailbreakPreset(raw, compiled, false);
      } else {
        const useCustom = !isCompanionScope && tavernModel.provider === 'custom';
        channelLabel = `${isCompanionScope ? 'AI 伴侣模型' : useCustom ? '酒馆独立模型' : '全局系统模型'} · ${(useCustom ? tavernModel.model : appLlm.model) || '未指定'}`;
        const client = new LLMClient({
          ...appLlm,
          apiKey: useCustom ? tavernModel.apiKey : appLlm.apiKey,
          baseUrl: useCustom ? tavernModel.baseUrl : appLlm.baseUrl,
          model: useCustom ? tavernModel.model : appLlm.model,
          temperature: currentGen.temperature,
          selectedPersonaId: 'custom',
        }, {
          hardwareToolsEnabled: false,
          assistantPrefill: compiled.activePrefillText,
          hiddenOutputTags: compiled.stripTags,
          generation: {
            ...(useCustom ? buildTavernAuxiliaryLlmGenerationOptions(tavernModel) : {}),
            topP: currentGen.topP,
            maxTokens: sandboxMaxTokens,
            frequencyPenalty: currentGen.frequencyPenalty,
            presencePenalty: currentGen.presencePenalty,
            historyMessages: Math.max(1, compiled.messages.length),
            ...(compiled.stopStrings.length > 0 ? { stop: compiled.stopStrings } : {}),
          },
        });
        const res = await client.sendMessage(
          compiled.messages.map((m, idx) => ({
            id: m.id || `sb_${idx}`,
            role: m.role,
            content: m.content,
            timestamp: m.timestamp || Date.now(),
          })) as any,
          [],
          compiled.systemPrompt,
          controller.signal,
          undefined,
          { allowEmptyAfterStrip: true, singleUserMode: compiled.postProcessing === 'single_user' },
        );
        raw = res.rawReply || res.reply;
        cleaned = stitchTavernJailbreakPrefill(
          res.reply,
          compiled.activePrefillText,
          compiled.prependPrefillToReply,
          compiled.stripTags,
        );
      }

      if (!controller.signal.aborted) {
        const latencyMs = Math.max(1, Math.round(performance.now() - startedAt));
        setSandboxResult({
          cleaned: cleaned.trim(),
          raw: raw.trim(),
          latencyMs,
          channelLabel,
          presetName: compiled.activePresetName || activePreset.name,
          appliedCount: compiled.appliedEntryCount,
        });
        if (!cleaned.trim() && raw.trim()) {
          setSandboxShowRaw(true);
        }
      }
    } catch (err: any) {
      if (err?.name !== 'AbortError' && !controller.signal.aborted) {
        setSandboxError(err?.message || '试跑失败，请检查模型连接与 API Key。');
      }
    } finally {
      if (sandboxControllerRef.current === controller) {
        sandboxControllerRef.current = null;
        setSandboxLoading(false);
      }
    }
  };

  const filteredEntries = useMemo(() => {
    const query = entrySearch.trim().toLowerCase();
    return activePreset.entries.filter((entry) => {
      if ((onlyEnabledEntries || entryFilterMode === 'enabled') && !entry.enabled) return false;
      if (entryFilterMode === 'disabled' && entry.enabled) return false;
      if (entryFilterMode === 'in_chat' && entry.position !== 'in_chat') return false;
      if (!query) return true;
      return entry.name.toLowerCase().includes(query)
        || entry.content.toLowerCase().includes(query)
        || entry.role.toLowerCase().includes(query);
    });
  }, [activePreset.entries, entrySearch, onlyEnabledEntries, entryFilterMode]);

  const previewItems = useMemo(
    () => (showPreview
      ? buildTavernJailbreakPreview(
          { ...config, enabled: true, autoMatchByModel: false, activePresetId: activePreset.id },
          undefined,
          currentModelId,
          sandboxTrigger,
        )
      : []),
    [showPreview, config, activePreset.id, currentModelId, sandboxTrigger],
  );

  return (
    <div className={`space-y-3 ${compact ? '' : 'rounded-3xl border border-pink-200/80 bg-white/95 p-4 shadow-sm'}`}>
      {/* 顶部标题与总开关 */}
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-1.5">
            <ShieldOff className="h-4 w-4 shrink-0 text-rose-500" />
            <h4 className="text-xs font-extrabold text-slate-800">破甲 / 预设提示词编排</h4>
            <span className={`rounded-full px-2 py-0.5 text-[9.5px] font-bold ${
              config.enabled
                ? 'bg-rose-500 text-white'
                : 'bg-slate-100 text-slate-500'
            }`}>
              {config.enabled ? `已启用 · ${activeEntryCount} 条 · ~${activeTokenEstimate} tok` : '已关闭'}
            </span>
          </div>
          <p className="mt-1 text-[10.5px] leading-relaxed text-slate-500">
            兼容 <strong>SillyTavern / RisuAI 预设 JSON</strong>（支持文件导入与直接粘贴），支持全积木混排槽位、<code className="rounded bg-pink-50 px-1 text-pink-600">@D0~20</code> 深度注入、触发场景过滤、自定义停止词与即时试跑沙盒。默认留空。
          </p>
        </div>
        <button
          type="button"
          role="switch"
          aria-checked={config.enabled}
          aria-label="启用自定义破甲提示词"
          onClick={handleToggleEnabled}
          className={`relative mt-0.5 inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors ${
            config.enabled ? 'bg-rose-500' : 'bg-slate-200'
          }`}
        >
          <span
            className={`inline-block h-4 w-4 transform rounded-full bg-white shadow-sm transition-transform ${
              config.enabled ? 'translate-x-6' : 'translate-x-1'
            }`}
          />
        </button>
      </div>

      {/* 生效范围开关（酒馆 + AI 匹配 / 伴侣） */}
      <label className="flex cursor-pointer items-center justify-between gap-2 rounded-2xl border border-pink-100/90 bg-pink-50/40 px-3 py-1.5 text-[10.5px] text-slate-700">
        <span className="font-semibold">同时作用于 AI 匹配 / 伴侣聊天（酒馆与匹配共享此编排）</span>
        <input
          type="checkbox"
          checked={config.applyToCompanion}
          onChange={(e) => persistNow(
            { ...config, applyToCompanion: e.target.checked },
            e.target.checked ? '已开启 AI 匹配 / 伴侣同步生效' : '已设为仅作用于酒馆',
          )}
          className="h-3.5 w-3.5 rounded accent-rose-500"
        />
      </label>

      {/* 若当前模型自动命中了另一套方案，给出清晰提示 */}
      {showDiffPanel && (() => {
        void snapshotTick;
        const snapshots = loadPresetSnapshots(activePreset.id);
        const otherPresets = config.presets.filter((p) => p.id !== activePreset.id);
        const resolvedBase = (() => {
          if (diffBaseKey.startsWith('snap:')) {
            return snapshots.find((s) => `snap:${s.snapshotId}` === diffBaseKey)?.preset || snapshots[0]?.preset || otherPresets[0] || null;
          }
          if (diffBaseKey.startsWith('preset:')) {
            return otherPresets.find((p) => `preset:${p.id}` === diffBaseKey) || snapshots[0]?.preset || otherPresets[0] || null;
          }
          return snapshots[0]?.preset || otherPresets[0] || null;
        })();
        const activeSnap = diffBaseKey.startsWith('snap:')
          ? (snapshots.find((s) => `snap:${s.snapshotId}` === diffBaseKey) || snapshots[0])
          : (!diffBaseKey ? snapshots[0] : undefined);
        const report = resolvedBase ? diffJailbreakPresets(resolvedBase, activePreset) : null;
        const samplerDiff = resolvedBase ? computeJailbreakPresetDiff(resolvedBase, activePreset) : null;
        const totalDiffCount = (report?.totalChanges || 0) + (samplerDiff?.samplerDiffs.length || 0);
        return (
          <div data-jb-preset-diff="true" className="space-y-2 rounded-2xl border border-indigo-200 bg-indigo-50/50 p-3 text-[10px]">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="font-black text-indigo-900">🔍 预设逐项 Diff 对比 &amp; 快照回滚</span>
              <select
                value={diffBaseKey || (snapshots[0] ? `snap:${snapshots[0].snapshotId}` : (otherPresets[0] ? `preset:${otherPresets[0].id}` : ''))}
                onChange={(e) => setDiffBaseKey(e.target.value)}
                className="rounded-lg border border-indigo-200 bg-white px-2 py-1 text-[9.5px] font-bold text-slate-700"
              >
                {snapshots.map((s) => (
                  <option key={s.snapshotId} value={`snap:${s.snapshotId}`}>
                    📸 快照 · {new Date(s.savedAt).toLocaleTimeString('zh-CN')} ({s.reason})
                  </option>
                ))}
                {otherPresets.map((p) => (
                  <option key={p.id} value={`preset:${p.id}`}>
                    📋 对比预设：{p.name}
                  </option>
                ))}
              </select>
            </div>
            {!report ? (
              <p className="text-[9.5px] text-slate-500">暂无可对比的历史快照或其他预设，可先点上方「📸 存快照」再修改对比。</p>
            ) : (
              <div className="space-y-1.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-bold text-indigo-800">
                    共检测到 <strong>{totalDiffCount}</strong> 处差异（基准：{report.baseName} → 当前：{report.targetName}）
                  </span>
                  {activeSnap && (
                    <button
                      type="button"
                      onClick={() => {
                        updateActivePreset(() => ({ ...activeSnap.preset, id: activePreset.id, updatedAt: Date.now() }));
                        setStripTagDraft(activeSnap.preset.stripTags.join(', '));
                        setStopStringsDraft(activeSnap.preset.stopStrings.join('\n'));
                        setShowDiffPanel(false);
                      }}
                      className="rounded-lg bg-amber-500 px-2.5 py-1 text-[9.5px] font-black text-white hover:bg-amber-600"
                    >
                      ⏪ 回滚到此快照
                    </button>
                  )}
                </div>
                {samplerDiff && samplerDiff.samplerDiffs.length > 0 && (
                  <div className="flex flex-wrap gap-1.5">
                    {samplerDiff.samplerDiffs.map((s) => (
                      <span key={s.field} className="rounded-lg border border-sky-200 bg-sky-50 px-2 py-0.5 font-mono text-[9px] font-bold text-sky-800">
                        {s.field}: {s.baseVal} → {s.targetVal}
                      </span>
                    ))}
                  </div>
                )}
                {totalDiffCount === 0 ? (
                  <div className="rounded-lg bg-white px-2.5 py-1.5 text-emerald-700 font-bold">✅ 与基准完全一致，无差异。</div>
                ) : (
                  <div className="max-h-48 overflow-y-auto space-y-1 rounded-xl border border-indigo-100 bg-white p-2">
                    {report.fieldDiffs.map((f) => (
                      <div key={f.field} className="rounded bg-amber-50/70 px-2 py-1 text-[9.5px]">
                        <span className="font-black text-amber-900">{f.label}：</span>
                        <span className="line-through text-rose-600">{f.before}</span>
                        <span className="mx-1 text-slate-400">→</span>
                        <span className="font-bold text-emerald-700">{f.after}</span>
                      </div>
                    ))}
                    {report.promptDiffs.map((d) => (
                      <div
                        key={`${d.status}_${d.id}`}
                        className={`rounded px-2 py-1 text-[9.5px] ${
                          d.status === 'added'
                            ? 'bg-emerald-50 text-emerald-800'
                            : d.status === 'removed'
                              ? 'bg-rose-50 text-rose-800'
                              : d.status === 'reordered'
                                ? 'bg-sky-50 text-sky-800'
                                : 'bg-amber-50 text-amber-900'
                        }`}
                      >
                        <span className="font-black">
                          {d.status === 'added' ? '+ 新增' : d.status === 'removed' ? '− 移除' : d.status === 'reordered' ? '⇅ 重排' : '✎ 修改'}「{d.name}」：
                        </span>
                        <span>{d.details.join('；')}</span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>
        );
      })()}

      {config.enabled && currentModelId && resolvedForModel.matchedByModel && resolvedForModel.preset && (
        <div className="flex items-center justify-between gap-2 rounded-2xl border border-emerald-200 bg-emerald-50/80 px-3 py-2 text-[10.5px] text-emerald-900">
          <span className="min-w-0 truncate">
            <Sparkles className="mr-1 inline h-3.5 w-3.5 text-emerald-600" />
            当前模型 <strong className="font-mono">{currentModelId}</strong> 已自动匹配方案「<strong>{resolvedForModel.preset.name}</strong>」
          </span>
          {resolvedForModel.preset.id !== activePreset.id && (
            <button
              type="button"
              onClick={() => handleSelectPreset(resolvedForModel.preset!.id)}
              className="shrink-0 rounded-lg bg-emerald-600 px-2 py-0.5 text-[10px] font-bold text-white"
            >
              编辑该方案
            </button>
          )}
        </div>
      )}

      {/* 多套方案管理区 */}
      <div className="space-y-2 rounded-2xl border border-pink-100 bg-pink-50/30 p-2.5">
        <div className="flex flex-wrap items-center justify-between gap-1.5">
          <span className="text-[10.5px] font-bold text-slate-700">
            预设方案 ({config.presets.length}/{TAVERN_JAILBREAK_MAX_PRESETS})
          </span>
          <div className="flex flex-wrap items-center gap-1">
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              title="选择本地 SillyTavern / RisuAI / 幻触预设 JSON 文件"
              className="inline-flex items-center gap-1 rounded-lg border border-pink-200 bg-white px-2 py-1 text-[10px] font-bold text-rose-600 hover:border-rose-300 hover:bg-rose-50/50 transition"
            >
              <Upload className="h-3 w-3" />
              文件导入
            </button>
            <button
              type="button"
              onClick={() => setShowPasteImport((v) => !v)}
              title="直接粘贴预设 JSON（手机端推荐）"
              className={`inline-flex items-center gap-1 rounded-lg border px-2 py-1 text-[10px] font-bold transition ${
                showPasteImport
                  ? 'border-rose-400 bg-rose-500 text-white'
                  : 'border-pink-200 bg-white text-rose-600 hover:border-rose-300'
              }`}
            >
              <ClipboardPaste className="h-3 w-3" />
              粘贴JSON
            </button>
            <button
              type="button"
              onClick={handleExportSillyTavern}
              title="导出为 SillyTavern 兼容预设 JSON"
              className="inline-flex items-center gap-1 rounded-lg border border-pink-200 bg-white px-2 py-1 text-[10px] font-semibold text-slate-600 hover:border-pink-300 hover:text-pink-600 transition"
            >
              <Download className="h-3 w-3" />
              导出
            </button>
            <button
              type="button"
              onClick={() => {
                savePresetSnapshot(activePreset, '手动快照');
                setSnapshotTick((t) => t + 1);
                setShowDiffPanel(true);
              }}
              title="为当前预设保存一个版本快照，修改出错可随时回滚"
              className="inline-flex items-center gap-1 rounded-lg border border-sky-200 bg-sky-50/70 px-2 py-1 text-[10px] font-bold text-sky-700 hover:bg-sky-100 transition"
            >
              📸 存快照
            </button>
            <button
              type="button"
              onClick={() => setShowDiffPanel((v) => !v)}
              title="逐项 Diff 对比其他预设或历史快照，并支持一键回滚"
              className={`inline-flex items-center gap-1 rounded-lg border px-2 py-1 text-[10px] font-bold transition ${
                showDiffPanel
                  ? 'border-indigo-400 bg-indigo-600 text-white'
                  : 'border-indigo-200 bg-white text-indigo-700 hover:bg-indigo-50'
              }`}
            >
              🔍 Diff/回滚
            </button>
            <button
              type="button"
              onClick={handleAddPreset}
              disabled={config.presets.length >= TAVERN_JAILBREAK_MAX_PRESETS}
              className="inline-flex items-center gap-1 rounded-lg bg-pink-500 px-2 py-1 text-[10px] font-bold text-white shadow-xs hover:bg-pink-600 disabled:opacity-40 transition"
            >
              <Plus className="h-3 w-3" />
              新建
            </button>
            <input
              ref={fileInputRef}
              type="file"
              accept="application/json,.json"
              onChange={(event) => void handleImportFile(event)}
              className="hidden"
            />
          </div>
        </div>

        {/* 粘贴 JSON 快速导入区（手机免存文件） */}
        {showPasteImport && (
          <div className="space-y-1.5 rounded-xl border border-rose-200 bg-white p-2.5 shadow-xs">
            <div className="flex items-center justify-between">
              <span className="text-[10.5px] font-bold text-rose-700">直接粘贴 SillyTavern / RisuAI / 幻触 JSON</span>
              <button type="button" onClick={() => setShowPasteImport(false)} className="text-slate-400 hover:text-slate-600">
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
            <input
              type="text"
              value={pasteNameDraft}
              onChange={(e) => setPasteNameDraft(e.target.value)}
              placeholder="方案名称（可选，如 Claude 3.7 预设）"
              className="w-full rounded-lg border border-pink-200 bg-pink-50/20 px-2.5 py-1 text-[11px] text-slate-800 outline-none focus:border-rose-400"
            />
            <textarea
              rows={4}
              value={pasteJsonDraft}
              onChange={(e) => setPasteJsonDraft(e.target.value)}
              placeholder='粘贴完整 JSON，例如 { "prompts": [...], "prompt_order": [...] }'
              className="w-full resize-y rounded-lg border border-pink-200 bg-slate-50 px-2.5 py-1.5 font-mono text-[10.5px] text-slate-800 outline-none focus:border-rose-400"
            />
            <button
              type="button"
              onClick={handlePasteImportSubmit}
              className="w-full rounded-xl bg-rose-500 py-1.5 text-[11px] font-bold text-white hover:bg-rose-600 transition"
            >
              解析并导入方案
            </button>
          </div>
        )}

        <div className="rounded-2xl border border-rose-100 bg-rose-50/45 p-2.5 space-y-1.5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[10px] font-black text-rose-800">🎁 官方文风编排预设套装（一键导入并启用）</span>
            <span className="text-[8.5px] text-rose-600/80">零配置开箱即用</span>
          </div>
          <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
            {BUILT_IN_JAILBREAK_STARTER_PRESETS.map((starter) => {
              const exists = config.presets.some((p) => p.name.trim() === starter.name.trim());
              return (
                <button
                  key={starter.id}
                  type="button"
                  onClick={() => {
                    const res = installBuiltInJailbreakPreset(config, starter.id);
                    if (!res.installed && !exists) {
                      setErrorNotice(`最多可保存 ${TAVERN_JAILBREAK_MAX_PRESETS} 套方案，请先删除旧方案后再导入「${res.presetName}」。`);
                      return;
                    }
                    persistNow(
                      res.config,
                      res.installed ? `✨ 已导入并启用「${res.presetName}」` : `已切换到「${res.presetName}」`,
                    );
                    const switched = res.config.presets.find((p) => p.id === res.config.activePresetId);
                    if (switched) {
                      setStripTagDraft(switched.stripTags.join(', '));
                      setStopStringsDraft(switched.stopStrings.join('\n'));
                      setDiffBaseKey('');
                    }
                  }}
                  className={`rounded-xl border p-2 text-left transition ${
                    exists
                      ? 'border-emerald-200 bg-emerald-50/70'
                      : 'border-rose-200/80 bg-white hover:border-rose-400'
                  }`}
                >
                  <div className="flex items-center justify-between gap-1">
                    <span className="truncate text-[10px] font-black text-slate-800">{starter.name}</span>
                    <span className={`shrink-0 rounded px-1.5 py-0.5 text-[8px] font-black ${exists ? 'bg-emerald-100 text-emerald-700' : 'bg-rose-100 text-rose-700'}`}>
                      {exists ? '已添加' : starter.modelHint}
                    </span>
                  </div>
                  <p className="mt-0.5 line-clamp-1 text-[8.5px] text-slate-500">{starter.description}</p>
                </button>
              );
            })}
          </div>
        </div>

        <div className="flex flex-wrap gap-1.5">
          {config.presets.map((preset) => {
            const active = preset.id === activePreset.id;
            return (
              <button
                key={preset.id}
                type="button"
                onClick={() => handleSelectPreset(preset.id)}
                className={`inline-flex max-w-[12.5rem] items-center gap-1 truncate rounded-xl border px-2.5 py-1 text-[10.5px] font-bold transition ${
                  active
                    ? 'border-rose-400 bg-rose-500 text-white shadow-xs'
                    : 'border-pink-200/80 bg-white text-slate-600 hover:border-pink-300 hover:text-rose-600'
                }`}
              >
                <span className="truncate">{preset.name}</span>
                {preset.modelHint && (
                  <span className={`shrink-0 rounded px-1 text-[8.5px] font-medium ${active ? 'bg-white/20 text-white' : 'bg-pink-50 text-pink-600'}`}>
                    {preset.modelHint}
                  </span>
                )}
              </button>
            );
          })}
        </div>

        <div className="grid grid-cols-1 gap-1.5 pt-1 sm:grid-cols-[1fr_7rem_auto]">
          <input
            type="text"
            aria-label="方案名称"
            maxLength={TAVERN_JAILBREAK_MAX_NAME_LENGTH}
            value={activePreset.name}
            onChange={(event) => updateActivePreset((p) => ({ ...p, name: event.target.value }))}
            placeholder="方案名称"
            className="min-w-0 rounded-xl border border-pink-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-800 outline-none focus:border-rose-400"
          />
          <input
            type="text"
            aria-label="适配模型备注"
            maxLength={48}
            value={activePreset.modelHint}
            onChange={(event) => updateActivePreset((p) => ({ ...p, modelHint: event.target.value }))}
            placeholder="显示标签"
            className="min-w-0 rounded-xl border border-pink-200 bg-white px-2.5 py-1.5 text-[11px] text-slate-700 outline-none focus:border-rose-400"
          />
          <div className="flex items-center justify-end gap-1">
            {config.presets.length >= 2 && (
              <button
                type="button"
                onClick={() => {
                  const other = config.presets.find((p) => p.id !== activePreset.id);
                  if (other) setDiffBaseKey(`preset:${other.id}`);
                  setShowDiffPanel((prev) => !prev);
                }}
                aria-label="对比两套破甲预设差异"
                title="打开统一 Diff 面板对比另一套方案或历史快照"
                className={`rounded-xl border px-2 py-1.5 text-[10px] font-bold transition ${
                  showDiffPanel
                    ? 'border-indigo-400 bg-indigo-600 text-white'
                    : 'border-indigo-200 bg-indigo-50/70 text-indigo-700 hover:bg-indigo-100'
                }`}
              >
                🔀 对比
              </button>
            )}
            <button
              type="button"
              onClick={handleDuplicatePreset}
              disabled={config.presets.length >= TAVERN_JAILBREAK_MAX_PRESETS}
              aria-label="复制当前方案"
              title="复制当前方案"
              className="rounded-xl border border-pink-200 bg-white p-1.5 text-slate-600 hover:bg-pink-50 hover:text-pink-600 disabled:opacity-35 transition"
            >
              <Copy className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              disabled={config.presets.length <= 1}
              onClick={handleDeletePreset}
              aria-label="删除当前方案"
              title={config.presets.length <= 1 ? '至少保留 1 套方案' : '删除当前方案'}
              className="rounded-xl border border-rose-200 bg-white p-1.5 text-rose-500 hover:bg-rose-50 disabled:opacity-35 transition"
            >
              <Trash2 className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>

        {/* 按模型自动绑定关键词 */}
        <div className="space-y-1 pt-0.5">
          <div className="flex items-center justify-between gap-2">
            <label className="text-[10px] font-bold text-slate-600" htmlFor="jb-model-match">
              模型自动匹配关键词（逗号分隔，留空则手动选用）
            </label>
            <label className="flex cursor-pointer items-center gap-1 text-[10px] font-semibold text-slate-600">
              <input
                type="checkbox"
                checked={config.autoMatchByModel}
                onChange={(e) => persistNow({ ...config, autoMatchByModel: e.target.checked }, e.target.checked ? '已开启按模型自动切换方案' : '已关闭按模型自动切换')}
                className="h-3 w-3 rounded accent-rose-500"
              />
              自动匹配
            </label>
          </div>
          <input
            id="jb-model-match"
            type="text"
            maxLength={120}
            value={activePreset.modelMatch}
            onChange={(event) => updateActivePreset((p) => ({ ...p, modelMatch: event.target.value }))}
            placeholder="例如：claude, sonnet, opus（切到对应模型时自动启用此方案）"
            className="w-full rounded-xl border border-pink-200 bg-white px-2.5 py-1 text-[11px] font-mono text-slate-700 outline-none focus:border-rose-400"
          />
        </div>

        {/* SillyTavern 导入的采样参数一键同步 */}
        {activePreset.importedSamplers && (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-200 bg-amber-50/70 px-2.5 py-1.5 text-[10px] text-amber-900">
            <span>
              预设含推荐参数：
              {[
                activePreset.importedSamplers.temperature !== undefined ? `T=${activePreset.importedSamplers.temperature}` : '',
                activePreset.importedSamplers.topP !== undefined ? `TopP=${activePreset.importedSamplers.topP}` : '',
                activePreset.importedSamplers.maxTokens !== undefined ? `MaxTok=${activePreset.importedSamplers.maxTokens}` : '',
                activePreset.importedSamplers.frequencyPenalty !== undefined ? `FP=${activePreset.importedSamplers.frequencyPenalty}` : '',
                activePreset.importedSamplers.presencePenalty !== undefined ? `PP=${activePreset.importedSamplers.presencePenalty}` : '',
                activePreset.importedSamplers.topK !== undefined ? `TopK=${activePreset.importedSamplers.topK}` : '',
                activePreset.importedSamplers.minP !== undefined ? `MinP=${activePreset.importedSamplers.minP}` : '',
                activePreset.importedSamplers.repetitionPenalty !== undefined ? `RP=${activePreset.importedSamplers.repetitionPenalty}` : '',
                activePreset.importedSamplers.seed !== undefined ? `Seed=${activePreset.importedSamplers.seed}` : '',
                activePreset.importedSamplers.verbosity ? `Verbosity=${activePreset.importedSamplers.verbosity}` : '',
                activePreset.importedSamplers.promptCacheTtl ? `CacheTTL=${activePreset.importedSamplers.promptCacheTtl}` : '',
                activePreset.importedSamplers.continuePrefill ? 'ContinuePrefill' : '',
                activePreset.importedSamplers.continuePostfix ? `Postfix=${JSON.stringify(activePreset.importedSamplers.continuePostfix)}` : '',
                activePreset.importedSamplers.customBody && Object.keys(activePreset.importedSamplers.customBody).length > 0
                  ? `CustomBody(${Object.keys(activePreset.importedSamplers.customBody).length})`
                  : '',
              ].filter(Boolean).join(' · ')}
            </span>
            <button
              type="button"
              onClick={handleSyncImportedSamplers}
              className="rounded-lg bg-amber-500 px-2 py-0.5 font-bold text-white hover:bg-amber-600 transition"
            >
              同步到生成设置
            </button>
          </div>
        )}
      </div>

      {/* 消息后处理与隐藏思考标签 */}
      <div className="space-y-2 rounded-2xl border border-slate-200/80 bg-slate-50/70 p-2.5">
        <div className="flex items-center justify-between gap-2">
          <span className="flex items-center gap-1 text-[10.5px] font-bold text-slate-700">
            <Sliders className="h-3.5 w-3.5 text-rose-500" />
            消息后处理（Prompt Post-Processing）
          </span>
        </div>
        <select
          aria-label="消息后处理策略"
          value={activePreset.postProcessing}
          onChange={(event) => updateActivePreset((p) => ({
            ...p,
            postProcessing: event.target.value as TavernJailbreakPostProcessing,
          }))}
          className="w-full rounded-xl border border-pink-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-800 outline-none focus:border-rose-400"
        >
          {(Object.keys(TAVERN_JAILBREAK_POST_PROCESSING_META) as TavernJailbreakPostProcessing[]).map((mode) => (
            <option key={mode} value={mode}>
              {TAVERN_JAILBREAK_POST_PROCESSING_META[mode].label}
            </option>
          ))}
        </select>
        <p className="text-[10px] leading-relaxed text-slate-500">
          {TAVERN_JAILBREAK_POST_PROCESSING_META[activePreset.postProcessing].hint}
        </p>

        {/* 自定义隐藏标签 */}
        <div className="space-y-1 border-t border-slate-200/70 pt-2">
          <div className="flex items-center justify-between gap-1">
            <label className="flex items-center gap-1 text-[10px] font-bold text-slate-700" htmlFor="jb-strip-tags">
              <EyeOff className="h-3 w-3 text-rose-500" />
              自动隐藏输出 XML 标签（已内置隐藏 think / thinking / thought）
            </label>
          </div>
          <input
            id="jb-strip-tags"
            type="text"
            value={stripTagDraft}
            onChange={(event) => {
              const raw = event.target.value;
              setStripTagDraft(raw);
              updateActivePreset((p) => ({ ...p, stripTags: sanitizeStripTags(raw) }));
            }}
            placeholder="逗号分隔，例如：cot, scratchpad, analysis"
            className="w-full rounded-lg border border-pink-200 bg-white px-2 py-1 font-mono text-[10.5px] text-slate-700 outline-none focus:border-rose-400"
          />
          <div className="flex flex-wrap gap-1 pt-0.5">
            {QUICK_HIDDEN_TAGS.map((tag) => {
              const selected = activePreset.stripTags.some((t) => t.toLowerCase() === tag);
              return (
                <button
                  key={tag}
                  type="button"
                  onClick={() => toggleQuickTag(tag)}
                  className={`rounded-md border px-1.5 py-0.5 font-mono text-[9.5px] transition ${
                    selected
                      ? 'border-rose-400 bg-rose-500 text-white font-bold'
                      : 'border-slate-200 bg-white text-slate-500 hover:border-pink-300 hover:text-rose-600'
                  }`}
                >
                  &lt;{tag}&gt;
                </button>
              );
            })}
          </div>
        </div>

        <label className="flex cursor-pointer items-center gap-2 pt-0.5 text-[10.5px] text-slate-700">
          <input
            type="checkbox"
            checked={activePreset.prependPrefillToReply}
            onChange={(event) => updateActivePreset((p) => ({ ...p, prependPrefillToReply: event.target.checked }))}
            className="h-3.5 w-3.5 rounded accent-rose-500"
          />
          <span>若使用普通正文 Prefill，自动拼回模型回复开头（思考标签预填会自动忽略）</span>
        </label>

        {/* 自定义停止词 Stop Strings */}
        <div className="space-y-1 border-t border-slate-200/70 pt-2">
          <div className="flex items-center justify-between gap-2">
            <label className="text-[10px] font-bold text-slate-700" htmlFor="jb-stop-strings">
              自定义停止词（Stop Strings，最多 {TAVERN_JAILBREAK_MAX_STOP_STRINGS} 条，每行一条，支持 \n 与 {'{{user}}'}）
            </label>
            <span className="font-mono text-[9.5px] text-slate-400">
              {activePreset.stopStrings.length}/{TAVERN_JAILBREAK_MAX_STOP_STRINGS}
            </span>
          </div>
          <textarea
            id="jb-stop-strings"
            rows={2}
            value={stopStringsDraft}
            onChange={(event) => {
              const raw = event.target.value;
              setStopStringsDraft(raw);
              updateActivePreset((p) => ({ ...p, stopStrings: sanitizeStopStrings(raw) }));
            }}
            placeholder={'每行一条，例如：\\n{{user}}:\n<|eot_id|>（接口不支持 stop 时会自动移除重试）'}
            className="w-full resize-y rounded-lg border border-pink-200 bg-white px-2 py-1 font-mono text-[10.5px] text-slate-700 outline-none focus:border-rose-400"
          />
        </div>

        {/* Wave 45: ST Prompt Manager 13 项隐藏配置 + 预设内置正则管理 */}
        <details className="rounded-xl border border-indigo-200/70 bg-indigo-50/40 p-2.5">
          <summary className="cursor-pointer select-none text-[10.5px] font-bold text-indigo-800">
            🧩 ST 预设模板、行为与内置正则（{activePreset.regexScripts?.length || 0} 条内置正则）
          </summary>
          <div className="mt-2.5 space-y-2.5 text-[10px] text-slate-700">
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              <label className="block space-y-0.5">
                <span className="font-bold text-slate-600">角色名行为 (names_behavior)</span>
                <select
                  value={activePreset.namesBehavior ?? 0}
                  onChange={(e) => {
                    const v = Number(e.target.value) as -1 | 0 | 1 | 2;
                    updateActivePreset((p) => ({ ...p, namesBehavior: v === 0 ? undefined : v }));
                  }}
                  className="w-full rounded-lg border border-indigo-200 bg-white px-2 py-1 text-[10px]"
                >
                  <option value={0}>0 · 默认（跟随全局）</option>
                  <option value={-1}>-1 · 不附加角色名</option>
                  <option value={1}>1 · 使用 API name 字段</option>
                  <option value={2}>2 · 正文添加 "Name: " 前缀</option>
                </select>
              </label>
              <label className="flex items-center gap-1.5 pt-4 font-bold text-slate-600 cursor-pointer">
                <input
                  type="checkbox"
                  checked={activePreset.squashSystemMessages === true}
                  onChange={(e) => updateActivePreset((p) => ({ ...p, squashSystemMessages: e.target.checked || undefined }))}
                  className="h-3.5 w-3.5 rounded accent-indigo-600"
                />
                压扁合并连续 System 消息 (squash_system_messages)
              </label>
            </div>
            <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-3">
              {([
                ['wiFormat', '世界书包装模板 (wi_format)', '如 [Details: {0}]'],
                ['scenarioFormat', '场景包装模板 (scenario_format)', '如 [Scenario: {{scenario}}]'],
                ['personalityFormat', '性格包装模板 (personality_format)', '如 [Personality: {{personality}}]'],
              ] as const).map(([field, label, placeholder]) => (
                <label key={field} className="block space-y-0.5">
                  <span className="font-bold text-slate-600">{label}</span>
                  <input
                    type="text"
                    value={activePreset[field] || ''}
                    onChange={(e) => updateActivePreset((p) => ({ ...p, [field]: e.target.value.trim() ? e.target.value : undefined }))}
                    placeholder={placeholder}
                    className="w-full rounded-lg border border-indigo-200 bg-white px-2 py-1 font-mono text-[9.5px]"
                  />
                </label>
              ))}
            </div>
            <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
              {([
                ['continueNudgePrompt', '续写引导词 (continue_nudge_prompt)'],
                ['impersonationPrompt', '代我回复引导词 (impersonation_prompt)'],
                ['newChatPrompt', '新对话开篇提示 (new_chat_prompt)'],
                ['newGroupChatPrompt', '新群聊开篇提示 (new_group_chat_prompt)'],
                ['newExampleChatPrompt', '示例对话分隔提示 (new_example_chat_prompt)'],
                ['groupNudgePrompt', '群聊催发言提示 (group_nudge_prompt)'],
              ] as const).map(([field, label]) => (
                <label key={field} className="block space-y-0.5">
                  <span className="font-bold text-slate-600">{label}</span>
                  <textarea
                    rows={2}
                    value={activePreset[field] || ''}
                    onChange={(e) => updateActivePreset((p) => ({ ...p, [field]: e.target.value.trim() ? e.target.value : undefined }))}
                    placeholder="留空则使用全局默认"
                    className="w-full resize-y rounded-lg border border-indigo-200 bg-white px-2 py-1 font-mono text-[9.5px]"
                  />
                </label>
              ))}
            </div>
            <div className="rounded-lg border border-indigo-200/80 bg-white/85 p-2 space-y-1.5">
              <div className="flex items-center justify-between">
                <span className="font-bold text-indigo-900">预设内置正则脚本 (Preset Regex Scripts · {activePreset.regexScripts?.length || 0})</span>
                <button
                  type="button"
                  onClick={() => {
                    const nextScript: SillyTavernRegexScript = {
                      id: `prx_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
                      scriptName: `预设正则 ${(activePreset.regexScripts?.length || 0) + 1}`,
                      findRegex: '',
                      replaceString: '',
                      trimStrings: [],
                      placement: [2],
                      disabled: false,
                      markdownOnly: false,
                      promptOnly: false,
                      runOnEdit: false,
                      substituteRegex: 0,
                      minDepth: null,
                      maxDepth: null,
                    };
                    updateActivePreset((p) => ({
                      ...p,
                      regexScripts: [...(p.regexScripts || []), nextScript],
                    }));
                  }}
                  className="rounded-md border border-indigo-200 bg-indigo-50 px-2 py-0.5 text-[9px] font-bold text-indigo-700 hover:bg-indigo-100"
                >
                  + 新增预设正则
                </button>
              </div>
              {(!activePreset.regexScripts || activePreset.regexScripts.length === 0) ? (
                <div className="text-[9px] text-slate-400">当前预设暂无内置正则；从 ST 预设导入或点击右上角新增后将随本预设自动生效与导出。</div>
              ) : (
                <div className="space-y-1.5 max-h-56 overflow-y-auto pr-0.5">
                  {activePreset.regexScripts.map((script) => (
                    <div key={script.id} className="rounded-lg border border-slate-200 bg-slate-50/70 p-1.5 space-y-1">
                      <div className="flex items-center gap-1.5">
                        <input
                          type="checkbox"
                          checked={!script.disabled}
                          onChange={(e) => updateActivePreset((p) => ({
                            ...p,
                            regexScripts: (p.regexScripts || []).map((s) => s.id === script.id ? { ...s, disabled: !e.target.checked } : s),
                          }))}
                          className="h-3.5 w-3.5 rounded accent-indigo-600"
                        />
                        <input
                          type="text"
                          value={script.scriptName}
                          onChange={(e) => updateActivePreset((p) => ({
                            ...p,
                            regexScripts: (p.regexScripts || []).map((s) => s.id === script.id ? { ...s, scriptName: e.target.value } : s),
                          }))}
                          className="min-w-0 flex-1 rounded border border-slate-200 bg-white px-1.5 py-0.5 text-[9.5px] font-semibold"
                        />
                        <button
                          type="button"
                          onClick={() => updateActivePreset((p) => ({
                            ...p,
                            regexScripts: (p.regexScripts || []).filter((s) => s.id !== script.id),
                          }))}
                          className="rounded border border-rose-200 bg-rose-50 px-1.5 py-0.5 text-[9px] font-bold text-rose-600 hover:bg-rose-100"
                        >
                          删除
                        </button>
                      </div>
                      <div className="grid grid-cols-1 gap-1 sm:grid-cols-2">
                        <input
                          type="text"
                          value={script.findRegex}
                          onChange={(e) => updateActivePreset((p) => ({
                            ...p,
                            regexScripts: (p.regexScripts || []).map((s) => s.id === script.id ? { ...s, findRegex: e.target.value } : s),
                          }))}
                          placeholder="查找正则（如 /<cot>[\s\S]*?<\/cot>/g）"
                          className="rounded border border-slate-200 bg-white px-1.5 py-0.5 font-mono text-[9px]"
                        />
                        <input
                          type="text"
                          value={script.replaceString}
                          onChange={(e) => updateActivePreset((p) => ({
                            ...p,
                            regexScripts: (p.regexScripts || []).map((s) => s.id === script.id ? { ...s, replaceString: e.target.value } : s),
                          }))}
                          placeholder="替换为（支持 $1 / {{match}}）"
                          className="rounded border border-slate-200 bg-white px-1.5 py-0.5 font-mono text-[9px]"
                        />
                      </div>
                      <div className="flex flex-wrap items-center gap-2 text-[8.5px] font-bold text-slate-600">
                        {([
                          [1, '输入'],
                          [2, 'AI'],
                          [3, '命令'],
                          [5, '世界书'],
                          [6, '思维链'],
                        ] as const).map(([code, label]) => (
                          <label key={code} className="flex items-center gap-0.5">
                            <input
                              type="checkbox"
                              checked={(script.placement || [2]).includes(code)}
                              onChange={(e) => updateActivePreset((p) => ({
                                ...p,
                                regexScripts: (p.regexScripts || []).map((s) => {
                                  if (s.id !== script.id) return s;
                                  const cur = s.placement || [2];
                                  return { ...s, placement: e.target.checked ? [...new Set([...cur, code])] : cur.filter((x) => x !== code) };
                                }),
                              }))}
                              className="h-3 w-3 accent-indigo-600"
                            />
                            {label}
                          </label>
                        ))}
                        <label className="flex items-center gap-0.5">
                          <input
                            type="checkbox"
                            checked={script.markdownOnly}
                            onChange={(e) => updateActivePreset((p) => ({
                              ...p,
                              regexScripts: (p.regexScripts || []).map((s) => s.id === script.id ? { ...s, markdownOnly: e.target.checked } : s),
                            }))}
                            className="h-3 w-3 accent-indigo-600"
                          />
                          仅显示
                        </label>
                        <label className="flex items-center gap-0.5">
                          <input
                            type="checkbox"
                            checked={script.promptOnly}
                            onChange={(e) => updateActivePreset((p) => ({
                              ...p,
                              regexScripts: (p.regexScripts || []).map((s) => s.id === script.id ? { ...s, promptOnly: e.target.checked } : s),
                            }))}
                            className="h-3 w-3 accent-indigo-600"
                          />
                          仅Prompt
                        </label>
                        <label className="flex items-center gap-0.5">
                          <input
                            type="checkbox"
                            checked={script.runOnEdit === true}
                            onChange={(e) => updateActivePreset((p) => ({
                              ...p,
                              regexScripts: (p.regexScripts || []).map((s) => s.id === script.id ? { ...s, runOnEdit: e.target.checked } : s),
                            }))}
                            className="h-3 w-3 accent-indigo-600"
                          />
                          改楼
                        </label>
                      </div>
                      <div className="grid grid-cols-4 gap-1 text-[8.5px]">
                        <select
                          value={script.substituteRegex ?? 0}
                          onChange={(e) => updateActivePreset((p) => ({
                            ...p,
                            regexScripts: (p.regexScripts || []).map((s) => s.id === script.id ? { ...s, substituteRegex: Number(e.target.value) as 0 | 1 | 2 } : s),
                          }))}
                          className="rounded border border-slate-200 bg-white px-1 py-0.5"
                          title="substituteRegex 正则宏展开"
                        >
                          <option value={0}>宏:关</option>
                          <option value={1}>宏:Raw</option>
                          <option value={2}>宏:Esc</option>
                        </select>
                        <input
                          type="number"
                          min={0}
                          value={script.minDepth ?? ''}
                          onChange={(e) => updateActivePreset((p) => ({
                            ...p,
                            regexScripts: (p.regexScripts || []).map((s) => s.id === script.id ? { ...s, minDepth: e.target.value === '' ? null : Math.max(0, Math.round(Number(e.target.value) || 0)) } : s),
                          }))}
                          placeholder="minD"
                          className="rounded border border-slate-200 bg-white px-1 py-0.5 font-mono"
                        />
                        <input
                          type="number"
                          min={0}
                          value={script.maxDepth ?? ''}
                          onChange={(e) => updateActivePreset((p) => ({
                            ...p,
                            regexScripts: (p.regexScripts || []).map((s) => s.id === script.id ? { ...s, maxDepth: e.target.value === '' ? null : Math.max(0, Math.round(Number(e.target.value) || 0)) } : s),
                          }))}
                          placeholder="maxD"
                          className="rounded border border-slate-200 bg-white px-1 py-0.5 font-mono"
                        />
                        <DelimitedListInput
                          values={script.trimStrings}
                          joinSeparator="|"
                          splitRegex={/\|/}
                          trimItems={false}
                          onChangeValues={(trimStrings) => updateActivePreset((p) => ({
                            ...p,
                            regexScripts: (p.regexScripts || []).map((s) => s.id === script.id ? { ...s, trimStrings } : s),
                          }))}
                          placeholder="trim|..."
                          className="rounded border border-slate-200 bg-white px-1 py-0.5 font-mono"
                        />
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </details>
      </div>

      {/* 多条目有序积木列表 */}
      <div className="space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-[11px] font-bold text-slate-700">
              提示词条目 ({activePreset.entries.length}/{TAVERN_JAILBREAK_MAX_ENTRIES} · {activeEntryCount} 条生效 · ~{activeTokenEstimate} tok)
            </span>
            {isInterleaved && (
              <span className="inline-flex items-center gap-0.5 rounded-full border border-indigo-200 bg-indigo-50 px-2 py-0.5 text-[9.5px] font-bold text-indigo-700">
                <Layers className="h-2.5 w-2.5" />
                全积木混排
              </span>
            )}
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            {presentMarkerCount < 5 && (
              <button
                type="button"
                onClick={handleEnableInterleavedMode}
                title="插入世界书/角色卡/玩家身份/长期记忆/聊天历史五个槽位，像 SillyTavern 一样与自定义条目自由上下混排"
                className="inline-flex items-center gap-1 rounded-lg border border-indigo-200 bg-indigo-50 px-2 py-0.5 text-[10px] font-bold text-indigo-700 hover:bg-indigo-100 transition"
              >
                <Layers className="h-3 w-3" />
                {presentMarkerCount === 0 ? '开启全积木混排' : `补全缺失槽位 (${5 - presentMarkerCount})`}
              </button>
            )}
            {activePreset.entries.some((e) => e.marker === 'worldbook' || e.marker === 'char_card') && (
              <button
                type="button"
                onClick={() => {
                  updateActivePreset((p) => expandPresetToGranularMarkers(p));
                  flashNotice('已拆分为 ST 原生细粒度槽位（WI Before/After + 描述/性格/场景/范例），支持自由夹心混排。');
                }}
                title="将合并的世界书/角色卡槽位拆分为 ST 原生 6 个细粒度槽位，自由夹心插入指令"
                className="inline-flex items-center gap-1 rounded-lg border border-violet-200 bg-violet-50 px-2 py-0.5 text-[10px] font-bold text-violet-700 hover:bg-violet-100 transition"
              >
                🔬 拆分细粒度槽位
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                const contentEntries = activePreset.entries.filter((e) => !e.marker);
                const anyCollapsed = contentEntries.some((e) => !expandedIds[e.id]);
                setExpandedIds(anyCollapsed ? Object.fromEntries(contentEntries.map((e) => [e.id, true])) : {});
              }}
              className="rounded-lg border border-pink-200 bg-white px-2 py-0.5 text-[10px] font-semibold text-slate-600 hover:text-pink-600 transition"
            >
              {activePreset.entries.filter((e) => !e.marker).some((e) => !expandedIds[e.id]) ? '全部展开' : '全部收起'}
            </button>
            <button
              type="button"
              onClick={addEntry}
              disabled={activePreset.entries.length >= TAVERN_JAILBREAK_MAX_ENTRIES}
              className="inline-flex items-center gap-0.5 rounded-lg border border-rose-200 bg-rose-50 px-2 py-0.5 text-[10px] font-bold text-rose-600 hover:bg-rose-100 disabled:opacity-40 transition"
            >
              <Plus className="h-3 w-3" />
              添加条目
            </button>
          </div>
        </div>

        {/* 搜索与状态筛选栏（支持全部 / 已启用 / 已停用 / @D 深度注入） */}
        {(activePreset.entries.length > 2 || Boolean(entrySearch.trim()) || onlyEnabledEntries || entryFilterMode !== 'all') && (
          <div className="flex flex-wrap items-center gap-1.5">
            <div className="relative min-w-[9rem] flex-1">
              <Search className="pointer-events-none absolute left-2 top-1/2 h-3 w-3 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                value={entrySearch}
                onChange={(e) => setEntrySearch(e.target.value)}
                placeholder="搜索条目名、角色或内容…"
                className="w-full rounded-lg border border-pink-200 bg-white py-1 pl-6 pr-2 text-[10.5px] text-slate-700 outline-none focus:border-rose-400"
              />
            </div>
            {([
              ['all', '全部'],
              ['enabled', '已启用'],
              ['disabled', '已停用'],
              ['in_chat', '@D 深度'],
            ] as const).map(([mode, label]) => {
              const active = (mode === 'enabled' && onlyEnabledEntries) || entryFilterMode === mode;
              return (
                <button
                  key={mode}
                  type="button"
                  onClick={() => {
                    setEntryFilterMode(mode);
                    setOnlyEnabledEntries(mode === 'enabled');
                  }}
                  className={`rounded-lg border px-2 py-1 text-[10px] font-semibold transition ${
                    active
                      ? 'border-rose-400 bg-rose-500 text-white'
                      : 'border-pink-200 bg-white text-slate-600 hover:bg-pink-50'
                  }`}
                >
                  {label}
                </button>
              );
            })}
            <button
              type="button"
              onClick={() => {
                const contentEntries = activePreset.entries.filter((e) => !e.marker);
                const allOn = contentEntries.every((e) => e.enabled);
                if (allOn && contentEntries.length > 3 && !window.confirm(`确定一键停用全部 ${contentEntries.length} 条提示词吗？（也可随时点「撤销」恢复）`)) {
                  return;
                }
                updateActivePreset((p) => ({
                  ...p,
                  entries: p.entries.map((e) => (e.marker ? e : { ...e, enabled: !allOn })),
                }));
              }}
              className="rounded-lg border border-pink-200 bg-white px-2 py-1 text-[10px] font-semibold text-slate-600 hover:text-rose-600"
            >
              {activePreset.entries.filter((e) => !e.marker).every((e) => e.enabled) ? '全停' : '全启'}
            </button>
          </div>
        )}

        <div className="flex items-center justify-between rounded-xl border border-pink-100/80 bg-pink-50/40 px-2.5 py-1.5 text-[10px]">
          <span className="font-bold text-slate-700">
            启用预设估算开销：<span className="font-mono text-rose-600">~{totalEnabledPresetTokens.toLocaleString()} tok</span>
          </span>
          <span className="text-[9px] text-slate-400">支持拖拽句柄排序</span>
        </div>

        {filteredEntries.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-pink-200 bg-pink-50/20 py-5 text-center text-[11px] text-slate-500">
            {activePreset.entries.length === 0
              ? '当前方案还没有条目，点击右上角「添加条目」或导入预设开始。'
              : '没有符合筛选条件的条目。'}
          </div>
        ) : (
          <div className="space-y-1.5">
            {filteredEntries.map((entry, filteredIdx) => {
              const isExpanded = !entry.marker && Boolean(expandedIds[entry.id]);
              const charLen = entry.content.trim().length;
              const estTok = charLen > 0 ? estimateTavernTokenCount(entry.content) : 0;
              const isDragOver = dragOverEntryId === entry.id && draggedEntryId !== entry.id;

              if (entry.marker) {
                return (
                  <div
                    key={entry.id}
                    draggable
                    onDragStart={() => setDraggedEntryId(entry.id)}
                    onDragOver={(e) => { e.preventDefault(); if (dragOverEntryId !== entry.id) setDragOverEntryId(entry.id); }}
                    onDragLeave={() => { if (dragOverEntryId === entry.id) setDragOverEntryId(null); }}
                    onDrop={(e) => {
                      e.preventDefault();
                      if (draggedEntryId) reorderEntryByDrag(draggedEntryId, entry.id);
                      setDraggedEntryId(null);
                      setDragOverEntryId(null);
                    }}
                    onDragEnd={() => { setDraggedEntryId(null); setDragOverEntryId(null); }}
                    className={`flex items-center justify-between gap-2 rounded-2xl border px-2.5 py-2 transition ${
                      isDragOver
                        ? 'border-rose-400 ring-2 ring-rose-200 bg-rose-50/60'
                        : entry.enabled
                          ? 'border-indigo-200 bg-indigo-50/60 shadow-2xs'
                          : 'border-slate-200/70 bg-slate-50/70 opacity-65'
                    }`}
                  >
                    <div className="flex min-w-0 flex-1 items-center gap-1.5">
                      <GripVertical className="h-3.5 w-3.5 shrink-0 cursor-grab text-indigo-300" />
                      <input
                        type="checkbox"
                        aria-label={`启用结构槽位 ${entry.name}`}
                        checked={entry.enabled}
                        onChange={(event) => updateEntry(entry.id, { enabled: event.target.checked })}
                        className="h-3.5 w-3.5 shrink-0 rounded accent-indigo-600"
                      />
                      <Pin className="h-3.5 w-3.5 shrink-0 text-indigo-600" />
                      <span className="truncate text-[11px] font-bold text-indigo-800">
                        {TAVERN_JAILBREAK_MARKER_LABELS[entry.marker]}
                      </span>
                      <span className="shrink-0 rounded border border-indigo-200 bg-white px-1.5 py-0.2 font-mono text-[8.5px] font-bold text-indigo-700">
                        结构槽位
                      </span>
                    </div>
                    <div className="flex shrink-0 items-center gap-0.5">
                      <button
                        type="button"
                        disabled={filteredIdx <= 0}
                        onClick={() => moveEntry(entry.id, -1)}
                        aria-label={`上移 ${entry.name}`}
                        className="rounded p-1 text-indigo-500 hover:bg-indigo-100 disabled:opacity-25"
                      >
                        <ChevronUp className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        disabled={filteredIdx >= filteredEntries.length - 1}
                        onClick={() => moveEntry(entry.id, 1)}
                        aria-label={`下移 ${entry.name}`}
                        className="rounded p-1 text-indigo-500 hover:bg-indigo-100 disabled:opacity-25"
                      >
                        <ChevronDown className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => removeEntry(entry.id)}
                        aria-label={`移除槽位 ${entry.name}`}
                        className="rounded p-1 text-slate-400 hover:bg-rose-50 hover:text-rose-500"
                      >
                        <Trash2 className="h-3 w-3" />
                      </button>
                    </div>
                  </div>
                );
              }

              return (
                <div
                  key={entry.id}
                  draggable={!isExpanded}
                  onDragStart={() => setDraggedEntryId(entry.id)}
                  onDragOver={(e) => { e.preventDefault(); if (dragOverEntryId !== entry.id) setDragOverEntryId(entry.id); }}
                  onDragLeave={() => { if (dragOverEntryId === entry.id) setDragOverEntryId(null); }}
                  onDrop={(e) => {
                    e.preventDefault();
                    if (draggedEntryId) reorderEntryByDrag(draggedEntryId, entry.id);
                    setDraggedEntryId(null);
                    setDragOverEntryId(null);
                  }}
                  onDragEnd={() => { setDraggedEntryId(null); setDragOverEntryId(null); }}
                  className={`rounded-2xl border transition ${
                    isDragOver
                      ? 'border-rose-400 ring-2 ring-rose-200 bg-rose-50/40'
                      : entry.enabled
                        ? 'border-pink-200/90 bg-white shadow-xs'
                        : 'border-slate-200/70 bg-slate-50/70 opacity-75'
                  }`}
                >
                  {/* 条目折叠头 */}
                  <div className="flex items-center gap-1.5 px-2.5 py-2">
                    <GripVertical className="h-3.5 w-3.5 shrink-0 cursor-grab text-slate-300" />
                    <input
                      type="checkbox"
                      aria-label={`启用条目 ${entry.name}`}
                      checked={entry.enabled}
                      onChange={(event) => updateEntry(entry.id, { enabled: event.target.checked })}
                      className="h-3.5 w-3.5 shrink-0 rounded accent-rose-500"
                    />
                    <button
                      type="button"
                      onClick={() => setExpandedIds((prev) => ({ ...prev, [entry.id]: !prev[entry.id] }))}
                      className="flex min-w-0 flex-1 flex-col items-start gap-1 text-left"
                    >
                      <span className="w-full truncate text-[11px] font-bold text-slate-800">{entry.name}</span>
                      <div className="flex flex-wrap items-center gap-1">
                        <span className={`shrink-0 rounded border px-1 py-0.2 font-mono text-[8.5px] font-bold ${ROLE_STYLES[entry.role]}`}>
                          {entry.role}
                        </span>
                        <span className="shrink-0 rounded bg-pink-50 px-1 py-0.2 font-mono text-[8.5px] font-semibold text-rose-600">
                          {shortPositionBadge(entry)}
                        </span>
                        {entry.triggers && entry.triggers.length > 0 && (
                          <span className="shrink-0 rounded bg-amber-50 px-1 py-0.2 text-[8.5px] font-semibold text-amber-700">
                            仅:{entry.triggers.map((t) => TAVERN_JAILBREAK_TRIGGER_LABELS[t]).join('/')}
                          </span>
                        )}
                        <span className={`shrink-0 font-mono text-[9px] ${charLen > 0 ? 'font-semibold text-emerald-600' : 'text-slate-400'}`}>
                          {charLen > 0 ? `${charLen}字 · ~${estTok}tok` : '空'}
                        </span>
                      </div>
                    </button>
                    <div className="flex shrink-0 items-center gap-0.5">
                      <button
                        type="button"
                        disabled={filteredIdx <= 0}
                        onClick={() => moveEntryToEdge(entry.id, 'top')}
                        title="移至顶部"
                        aria-label={`置顶 ${entry.name}`}
                        className="rounded px-1 py-0.5 text-[9px] font-bold text-slate-400 hover:bg-pink-50 hover:text-pink-600 disabled:opacity-25"
                      >
                        ⤒
                      </button>
                      <button
                        type="button"
                        disabled={filteredIdx <= 0}
                        onClick={() => moveEntry(entry.id, -1)}
                        aria-label={`上移 ${entry.name}`}
                        className="rounded p-1 text-slate-400 hover:bg-pink-50 hover:text-pink-600 disabled:opacity-25"
                      >
                        <ChevronUp className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        disabled={filteredIdx >= filteredEntries.length - 1}
                        onClick={() => moveEntry(entry.id, 1)}
                        aria-label={`下移 ${entry.name}`}
                        className="rounded p-1 text-slate-400 hover:bg-pink-50 hover:text-pink-600 disabled:opacity-25"
                      >
                        <ChevronDown className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        disabled={filteredIdx >= filteredEntries.length - 1}
                        onClick={() => moveEntryToEdge(entry.id, 'bottom')}
                        title="移至底部"
                        aria-label={`置底 ${entry.name}`}
                        className="rounded px-1 py-0.5 text-[9px] font-bold text-slate-400 hover:bg-pink-50 hover:text-pink-600 disabled:opacity-25"
                      >
                        ⤓
                      </button>
                      <button
                        type="button"
                        onClick={() => setExpandedIds((prev) => ({ ...prev, [entry.id]: !prev[entry.id] }))}
                        aria-label={isExpanded ? '收起条目' : '展开条目'}
                        className="rounded p-1 text-slate-500 hover:bg-pink-50"
                      >
                        <ChevronDown className={`h-3.5 w-3.5 transition-transform ${isExpanded ? 'rotate-180' : ''}`} />
                      </button>
                      <button
                        type="button"
                        onClick={() => cloneEntry(entry.id)}
                        title="复制此提示词条目"
                        aria-label={`复制条目 ${entry.name}`}
                        className="rounded p-1 text-slate-400 hover:bg-amber-50 hover:text-amber-600"
                      >
                        <Copy className="h-3 w-3" />
                      </button>
                      <button
                        type="button"
                        onClick={() => removeEntry(entry.id)}
                        aria-label={`删除条目 ${entry.name}`}
                        className="rounded p-1 text-slate-400 hover:bg-rose-50 hover:text-rose-500"
                      >
                        <Trash2 className="h-3 w-3" />
                      </button>
                    </div>
                  </div>

                  {/* 条目展开编辑体 */}
                  {isExpanded && (
                    <div className="space-y-2 border-t border-pink-100/80 px-2.5 pb-2.5 pt-2">
                      <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
                        <input
                          type="text"
                          aria-label="条目名称"
                          maxLength={TAVERN_JAILBREAK_MAX_NAME_LENGTH}
                          value={entry.name}
                          onChange={(event) => updateEntry(entry.id, { name: event.target.value })}
                          placeholder="条目名称"
                          className="rounded-lg border border-pink-200 bg-pink-50/20 px-2 py-1 text-[11px] font-semibold text-slate-800 outline-none focus:border-rose-400"
                        />
                        <div className="flex items-center gap-1">
                          <select
                            aria-label="条目注入位置"
                            value={entry.position}
                            onChange={(event) => updateEntry(entry.id, { position: event.target.value as TavernJailbreakPosition })}
                            className="min-w-0 flex-1 rounded-lg border border-pink-200 bg-white px-2 py-1 text-[10.5px] font-semibold text-slate-700 outline-none focus:border-rose-400"
                          >
                            {(Object.keys(TAVERN_JAILBREAK_POSITION_LABELS) as TavernJailbreakPosition[]).map((pos) => (
                              <option key={pos} value={pos}>{TAVERN_JAILBREAK_POSITION_LABELS[pos]}</option>
                            ))}
                          </select>
                          {entry.position === 'in_chat' && (
                            <>
                              <label className="flex shrink-0 items-center gap-1 rounded-lg border border-pink-200 bg-white px-1.5 py-1 text-[10px] font-bold text-slate-600" title="注入深度：0=紧贴末尾，N=倒数第 N 条">
                                <span>@D</span>
                                <input
                                  type="number"
                                  aria-label="注入深度"
                                  min={0}
                                  max={TAVERN_JAILBREAK_MAX_DEPTH}
                                  value={entry.depth}
                                  onChange={(event) => updateEntry(entry.id, { depth: Number(event.target.value) })}
                                  className="w-8 bg-transparent text-center font-mono text-[10.5px] text-rose-600 outline-none"
                                />
                              </label>
                              <label className="flex shrink-0 items-center gap-0.5 rounded-lg border border-pink-200 bg-white px-1.5 py-1 text-[10px] font-bold text-slate-600" title="同深度顺序（SillyTavern injection_order，越小越靠前，默认 100）">
                                <span>#</span>
                                <input
                                  type="number"
                                  aria-label="同深度顺序"
                                  min={-10000}
                                  max={10000}
                                  value={entry.order ?? 100}
                                  onChange={(event) => updateEntry(entry.id, { order: Number(event.target.value) })}
                                  className="w-10 bg-transparent text-center font-mono text-[10.5px] text-slate-700 outline-none"
                                />
                              </label>
                            </>
                          )}
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-1">
                          <span className="text-[10px] text-slate-500">角色:</span>
                          {(['system', 'user', 'assistant'] as TavernJailbreakRole[]).map((role) => {
                            const disabled = entry.position === 'prefill' && role !== 'assistant';
                            return (
                              <button
                                key={role}
                                type="button"
                                disabled={disabled}
                                onClick={() => updateEntry(entry.id, { role })}
                                className={`rounded-md border px-1.5 py-0.5 font-mono text-[9.5px] font-bold transition disabled:opacity-30 ${
                                  entry.role === role
                                    ? 'border-rose-400 bg-rose-500 text-white'
                                    : 'border-pink-200 bg-white text-slate-600 hover:border-pink-300'
                                }`}
                              >
                                {role}
                              </button>
                            );
                          })}
                        </div>
                        <label className="flex items-center gap-1 text-[9.5px] font-semibold text-slate-600 cursor-pointer" title="ST 1.19 forbid_overrides：禁止角色卡 system_prompt / post_history_instructions 覆写此条目">
                          <input
                            type="checkbox"
                            checked={entry.forbidOverrides === true}
                            onChange={(event) => updateEntry(entry.id, { forbidOverrides: event.target.checked || undefined })}
                            className="h-3 w-3 rounded accent-rose-500"
                          />
                          禁止卡覆写
                        </label>
                        <label className="flex items-center gap-1 text-[9.5px] font-semibold text-emerald-700 cursor-pointer" title="Wave 59：为 Anthropic / OpenRouter Claude 在此条目末尾显式放置 Prompt 缓存断点（cache_control）">
                          <input
                            type="checkbox"
                            checked={entry.cacheBreakpoint === true}
                            onChange={(event) => updateEntry(entry.id, { cacheBreakpoint: event.target.checked || undefined })}
                            className="h-3 w-3 rounded accent-emerald-600"
                          />
                          📌 缓存断点
                        </label>
                        <span className="font-mono text-[9px] text-slate-400">
                          {entry.content.length}/{entry.position === 'prefill' ? TAVERN_JAILBREAK_MAX_PREFILL_LENGTH : TAVERN_JAILBREAK_MAX_FIELD_LENGTH}
                        </span>
                      </div>

                      {/* 触发场景白名单（normal / continue / regenerate / group） */}
                      <div className="flex flex-wrap items-center gap-1">
                        <span className="text-[10px] text-slate-500">触发时机:</span>
                        <button
                          type="button"
                          onClick={() => toggleEntryTrigger(entry, 'all')}
                          className={`rounded-md border px-1.5 py-0.5 text-[9.5px] font-semibold transition ${
                            !entry.triggers || entry.triggers.length === 0
                              ? 'border-rose-400 bg-rose-500 text-white'
                              : 'border-slate-200 bg-white text-slate-500 hover:border-pink-300'
                          }`}
                        >
                          全部回合
                        </button>
                        {ALL_TRIGGERS.map((trig) => {
                          const active = Boolean(entry.triggers?.includes(trig));
                          return (
                            <button
                              key={trig}
                              type="button"
                              onClick={() => toggleEntryTrigger(entry, trig)}
                              className={`rounded-md border px-1.5 py-0.5 text-[9.5px] font-semibold transition ${
                                active
                                  ? 'border-amber-400 bg-amber-500 text-white'
                                  : 'border-slate-200 bg-white text-slate-500 hover:border-pink-300'
                              }`}
                            >
                              {TAVERN_JAILBREAK_TRIGGER_LABELS[trig]}
                            </button>
                          );
                        })}
                      </div>

                      <textarea
                        rows={compact ? 3 : 4}
                        maxLength={entry.position === 'prefill' ? TAVERN_JAILBREAK_MAX_PREFILL_LENGTH : TAVERN_JAILBREAK_MAX_FIELD_LENGTH}
                        value={entry.content}
                        onChange={(event) => {
                          setMacroFocus({ entryId: entry.id, cursor: event.target.selectionStart ?? event.target.value.length, forceOpen: false });
                          updateEntry(entry.id, { content: event.target.value });
                        }}
                        onKeyUp={(e) => setMacroFocus((prev) => ({ entryId: entry.id, cursor: e.currentTarget.selectionStart ?? 0, forceOpen: prev?.entryId === entry.id ? prev.forceOpen : false }))}
                        onClick={(e) => setMacroFocus({ entryId: entry.id, cursor: e.currentTarget.selectionStart ?? 0, forceOpen: false })}
                        onKeyDown={(e) => {
                          if (e.ctrlKey && e.code === 'Space') {
                            e.preventDefault();
                            setMacroFocus({ entryId: entry.id, cursor: e.currentTarget.selectionStart ?? entry.content.length, forceOpen: true });
                          } else if (e.key === 'Escape' && macroFocus?.entryId === entry.id) {
                            setMacroFocus(null);
                          }
                        }}
                        placeholder={
                          entry.position === 'prefill'
                            ? '留空则不追加。若填写 `<thinking>\\n` 等思考预填，流式与成文阶段都会自动剥离闭合前的思考内容；若接口不支持 assistant 结尾请留空。'
                            : entry.position === 'in_chat'
                              ? `留空则不注入。@D${entry.depth} 表示插在倒数第 ${entry.depth} 条消息处（@D0 = 紧跟你的最新发言之后）……`
                              : '留空则不注入。请在这里编写你自己的提示词，输入 {{ 或 Ctrl+Space 联想宏……'
                        }
                        className="w-full resize-y rounded-xl border border-pink-200 bg-white px-2.5 py-2 text-xs leading-relaxed text-slate-800 outline-none focus:border-rose-400"
                      />
                      {macroFocus?.entryId === entry.id && (
                        <TavernMacroAutocompletePopover
                          value={entry.content}
                          cursorPos={macroFocus.cursor}
                          forceOpen={macroFocus.forceOpen}
                          onDismiss={() => setMacroFocus(null)}
                          onSelect={(nextText, nextCursor) => {
                            const maxLen = entry.position === 'prefill' ? TAVERN_JAILBREAK_MAX_PREFILL_LENGTH : TAVERN_JAILBREAK_MAX_FIELD_LENGTH;
                            updateEntry(entry.id, { content: nextText.slice(0, maxLen) });
                            setMacroFocus({ entryId: entry.id, cursor: Math.min(nextCursor, maxLen), forceOpen: false });
                          }}
                        />
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* 最终请求结构实时预览 */}
      <div className="rounded-2xl border border-pink-100 bg-white">
        <button
          type="button"
          onClick={() => setShowPreview((v) => !v)}
          className="flex w-full items-center justify-between rounded-2xl px-3 py-2 text-[11px] font-bold text-slate-700 transition hover:bg-pink-50/40"
        >
          <span className="flex items-center gap-1.5">
            <Eye className="h-3.5 w-3.5 text-pink-500" />
            预览最终发送的消息结构（含后处理、槽位混排与宏展开）
          </span>
          <ChevronDown className={`h-3.5 w-3.5 text-slate-400 transition-transform ${showPreview ? 'rotate-180' : ''}`} />
        </button>
        {showPreview && (
          <div className="space-y-1.5 border-t border-pink-100 p-2.5">
            {previewItems.map((item, index) => (
              <div key={`${item.role}-${index}`} className="rounded-xl border border-slate-100 bg-slate-50/70 p-2 text-[10px]">
                <div className="mb-1 flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5">
                    <span className="font-mono text-slate-400">#{index + 1}</span>
                    <span className={`rounded border px-1.5 py-0.2 font-mono text-[9px] font-bold ${ROLE_STYLES[item.role]}`}>
                      {item.role}
                    </span>
                    <span className="font-semibold text-slate-600">{item.source}</span>
                  </div>
                  <span className="font-mono text-slate-400">{item.chars} 字</span>
                </div>
                <p className="line-clamp-3 whitespace-pre-wrap break-words leading-relaxed text-slate-700">
                  {item.content}
                </p>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* 面板内即时试跑沙盒（使用当前未保存草稿直接测试接口兼容性与输出清洗） */}
      <div className="rounded-2xl border border-rose-200/80 bg-rose-50/25">
        <button
          type="button"
          onClick={() => setShowSandbox((v) => !v)}
          className="flex w-full items-center justify-between rounded-2xl px-3 py-2 text-[11px] font-bold text-rose-800 transition hover:bg-rose-50/60"
        >
          <span className="flex items-center gap-1.5">
            <FlaskConical className="h-3.5 w-3.5 text-rose-500" />
            即时试跑沙盒（测试当前草稿，不污染聊天记录）
          </span>
          <ChevronDown className={`h-3.5 w-3.5 text-rose-400 transition-transform ${showSandbox ? 'rotate-180' : ''}`} />
        </button>
        {showSandbox && (
          <div className="space-y-2 border-t border-rose-200/60 p-2.5">
            <div className="flex flex-wrap items-center justify-between gap-1.5 text-[10px] text-slate-600">
              <span>模拟触发场景：</span>
              <div className="flex flex-wrap gap-1">
                {ALL_TRIGGERS.map((trig) => (
                  <button
                    key={trig}
                    type="button"
                    onClick={() => setSandboxTrigger(trig)}
                    className={`rounded-md border px-2 py-0.5 text-[9.5px] font-bold transition ${
                      sandboxTrigger === trig
                        ? 'border-rose-400 bg-rose-500 text-white'
                        : 'border-pink-200 bg-white text-slate-600'
                    }`}
                  >
                    {TAVERN_JAILBREAK_TRIGGER_LABELS[trig]}
                  </button>
                ))}
              </div>
            </div>

            <textarea
              rows={2}
              value={sandboxInput}
              onChange={(e) => setSandboxInput(e.target.value)}
              placeholder="输入一句测试发言，点击下方按钮立即用当前编辑中的破甲方案向当前接口发一次真实请求……"
              className="w-full resize-y rounded-xl border border-pink-200 bg-white px-2.5 py-1.5 text-xs text-slate-800 outline-none focus:border-rose-400"
            />

            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={sandboxLoading || !sandboxInput.trim()}
                onClick={() => void handleRunSandboxTest()}
                className="flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-rose-500 py-1.5 text-[11px] font-bold text-white shadow-xs hover:bg-rose-600 disabled:opacity-45 transition"
              >
                {sandboxLoading ? (
                  <>
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    <span>正在向模型发送沙盒请求…</span>
                  </>
                ) : (
                  <>
                    <Play className="h-3.5 w-3.5 fill-current" />
                    <span>用当前方案试跑一次</span>
                  </>
                )}
              </button>
              {sandboxLoading && (
                <button
                  type="button"
                  onClick={() => {
                    sandboxControllerRef.current?.abort();
                    setSandboxLoading(false);
                  }}
                  className="inline-flex items-center gap-1 rounded-xl border border-rose-300 bg-white px-2.5 py-1.5 text-[11px] font-bold text-rose-600 hover:bg-rose-50"
                >
                  <Square className="h-3 w-3 fill-current" />
                  停止
                </button>
              )}
            </div>

            {sandboxError && (
              <div className="space-y-1 rounded-xl border border-rose-300 bg-rose-50 p-2 text-[10.5px] text-rose-800">
                <p className="font-bold">⚠️ 接口返回错误：{sandboxError}</p>
                {diagnoseSandboxError(sandboxError) && (
                  <p className="text-[10px] text-rose-700">{diagnoseSandboxError(sandboxError)}</p>
                )}
              </div>
            )}

            {sandboxResult && (
              <div className="space-y-1.5 rounded-xl border border-emerald-200 bg-white p-2.5 text-[11px]">
                <div className="flex flex-wrap items-center justify-between gap-1 text-[9.5px] text-slate-500">
                  <span className="font-semibold text-emerald-700">
                    ✓ {sandboxResult.channelLabel} · 方案「{sandboxResult.presetName}」({sandboxResult.appliedCount} 条生效)
                  </span>
                  <span className="font-mono">{sandboxResult.latencyMs} ms</span>
                </div>

                {sandboxResult.cleaned ? (
                  <div className="rounded-lg bg-emerald-50/40 p-2 whitespace-pre-wrap break-words text-xs leading-relaxed text-slate-800">
                    {sandboxResult.cleaned}
                  </div>
                ) : (
                  <div className="rounded-lg border border-amber-200 bg-amber-50 p-2 text-[10.5px] text-amber-900">
                    清洗后可见正文为空（可能全部输出都被隐藏标签或思考预填剥离了，请查看下方原始输出排查）。
                  </div>
                )}

                {sandboxResult.raw && sandboxResult.raw !== sandboxResult.cleaned && (
                  <div className="pt-0.5">
                    <button
                      type="button"
                      onClick={() => setSandboxShowRaw((v) => !v)}
                      className="text-[10px] font-bold text-rose-600 hover:underline"
                    >
                      {sandboxShowRaw ? '收起未过滤原始输出' : '查看未过滤原始输出（含 <thinking> / 自定义隐藏标签）'}
                    </button>
                    {sandboxShowRaw && (
                      <pre className="mt-1 max-h-48 overflow-y-auto rounded-lg border border-slate-200 bg-slate-900 p-2 font-mono text-[10px] whitespace-pre-wrap break-words text-slate-100">
                        {sandboxResult.raw}
                      </pre>
                    )}
                  </div>
                )}
              </div>
            )}
          </div>
        )}
      </div>

      {config.enabled && activeEntryCount === 0 && (
        <p className="rounded-xl border border-amber-200 bg-amber-50 px-3 py-1.5 text-[10.5px] text-amber-800">
          当前已开启开关，但还没有任何已启用且非空的提示词条目（仅后处理策略与槽位顺序生效）。
        </p>
      )}

      {errorNotice && (
        <p role="alert" className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-1.5 text-[10.5px] font-semibold text-rose-700">
          {errorNotice}
        </p>
      )}

      <div className="flex items-center justify-between gap-2 rounded-xl border border-slate-100 bg-slate-50/80 px-2.5 py-2 text-[10px] text-slate-500">
        <span className="flex items-center gap-1.5">
          <ShieldAlert className="h-3.5 w-3.5 shrink-0 text-slate-400" />
          仅影响酒馆与 AI 匹配/伴侣对话文本生成，不改写本地硬件安全上限与急停保护。
        </span>
      </div>

      <div
        data-testid="jailbreak-sticky-footer"
        className="sticky bottom-0 z-10 -mx-1 flex items-center gap-2 rounded-2xl border border-pink-100/80 bg-white/95 px-2 py-2 pb-[max(0.5rem,env(safe-area-inset-bottom,0px))] shadow-md backdrop-blur-md"
      >
        <button
          type="button"
          data-testid="jailbreak-undo-btn"
          disabled={undoCount === 0}
          onClick={handleUndo}
          title="撤销上一步修改"
          className="shrink-0 rounded-xl border border-slate-200 bg-white px-2.5 py-2 text-[10.5px] font-bold text-slate-600 hover:bg-slate-50 disabled:opacity-35"
        >
          ↩ 撤销{undoCount > 0 ? ` (${undoCount})` : ''}
        </button>
        {redoCount > 0 && (
          <button
            type="button"
            data-testid="jailbreak-redo-btn"
            onClick={handleRedo}
            title="重做修改"
            className="shrink-0 rounded-xl border border-slate-200 bg-white px-2 py-2 text-[10.5px] font-bold text-slate-600 hover:bg-slate-50"
          >
            ↪
          </button>
        )}
        <button
          type="button"
          onClick={() => {
            if (silentSaveTimerRef.current !== null) {
              window.clearTimeout(silentSaveTimerRef.current);
              silentSaveTimerRef.current = null;
            }
            persistNow(config, '破甲方案已保存');
          }}
          className={`flex flex-1 items-center justify-center gap-1.5 rounded-2xl py-2.5 text-xs font-bold shadow-sm transition active:scale-[0.98] ${
            dirty
              ? 'bg-gradient-to-r from-rose-500 via-pink-500 to-rose-600 text-white shadow-rose-500/25 hover:brightness-105'
              : 'border border-pink-200 bg-pink-50 text-pink-700 hover:bg-pink-100'
          }`}
        >
          {savedNotice ? <Check className="h-4 w-4" /> : <ShieldOff className="h-4 w-4" />}
          <span>{savedNotice || (dirty ? '保存破甲方案（有未保存修改）' : '保存破甲方案')}</span>
        </button>
      </div>
    </div>
  );
};

interface TavernJailbreakModalProps {
  open: boolean;
  scope?: 'tavern' | 'companion';
  currentModelId?: string;
  onClose: () => void;
  onSaved?: (config: TavernJailbreakConfig) => void;
  onSamplersSynced?: () => void;
}

export const TavernJailbreakModal: React.FC<TavernJailbreakModalProps> = ({
  open,
  scope = 'tavern',
  currentModelId,
  onClose,
  onSaved,
  onSamplersSynced,
}) => {
  const dirtyRef = useRef(false);
  const discardOnUnmountRef = useRef(false);
  useEffect(() => {
    if (open) discardOnUnmountRef.current = false;
  }, [open]);
  const handleSafeClose = () => {
    if (dirtyRef.current && typeof window !== 'undefined' && typeof window.confirm === 'function') {
      if (!window.confirm('当前破甲预设还有未保存修改，确定放弃并关闭吗？（点取消后可点击“保存配置”）')) {
        return;
      }
      discardOnUnmountRef.current = true;
    }
    onClose();
  };
  useOverlayBack(handleSafeClose, open);
  if (!open || typeof document === 'undefined') return null;

  return createPortal(
    <div
      onClick={handleSafeClose}
      className="fixed inset-0 z-[115] flex items-end justify-center bg-black/50 backdrop-blur-xs sm:items-center sm:p-4"
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="破甲 / 预设提示词编排"
        onClick={(event) => event.stopPropagation()}
        className="flex max-h-[88vh] w-full max-w-lg flex-col rounded-t-3xl border border-pink-200 bg-white shadow-2xl sm:rounded-3xl"
      >
        <div className="flex shrink-0 items-center justify-between border-b border-pink-100 px-4 py-3">
          <span className="flex items-center gap-1.5 text-xs font-black text-slate-800">
            <ShieldOff className="h-4 w-4 text-rose-500" />
            破甲 / 预设提示词编排
          </span>
          <button
            type="button"
            onClick={handleSafeClose}
            aria-label="关闭破甲设置"
            className="rounded-full p-1.5 text-slate-500 hover:bg-pink-50"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto p-4 pb-[max(1rem,env(safe-area-inset-bottom,0px))]" data-allow-scroll="true">
          <TavernJailbreakEditor
            compact
            scope={scope}
            currentModelId={currentModelId}
            onSaved={onSaved}
            onSamplersSynced={onSamplersSynced}
            onDirtyChange={(isDirty) => { dirtyRef.current = isDirty; }}
            discardOnUnmountRef={discardOnUnmountRef}
          />
        </div>
      </div>
    </div>,
    document.body,
  );
};
