import React, { Suspense, lazy, useEffect, useMemo, useRef, useState } from 'react';
import { isNonComposingEnter } from '../../utils/ime';
import { DelimitedListInput } from './DelimitedListInput';
const DataManagementPanel = lazy(() =>
  import('../DataManagementPanel').then((m) => ({ default: m.DataManagementPanel })),
);
const TavernApiGenerationSection = lazy(() =>
  import('./TavernApiGenerationSection').then((m) => ({ default: m.TavernApiGenerationSection })),
);
const TavernApiImageSection = lazy(() =>
  import('./TavernApiImageSection').then((m) => ({ default: m.TavernApiImageSection })),
);
import { useAppStore } from '../../store/useAppStore';
import {
  getTavernCredentialScope,
  getTavernImageCredentialScope,
  TavernStore,
  VOLCENGINE_PLAN_IMAGE_BASE_URL,
  VOLCENGINE_PLAN_IMAGE_MODEL,
} from '../../core/tavern/tavernData';
import { TavernApiProtocol, TavernImageModelConfig, TavernInstructTemplate, TavernModelConfig, TavernReasoningEffort } from '../../core/tavern/tavernTypes';
import { INSTRUCT_TEMPLATE_META, type InstructTemplateId } from '../../core/ai/instructTemplates';
import { parseFlexibleExcludeList, parseFlexibleJsonOrYamlObject } from '../../core/ai/nativeProviderAdapters';
import { getTavernStorageStats, type TavernStorageStats } from '../../core/tavern/tavernChatRepository';
import { hydrateLargeTavernStorage, TAVERN_LARGE_STORAGE_HYDRATED_EVENT } from '../../core/tavern/tavernLargeStorage';
import {
  applyConnectionProfileFullSnapshot,
  applyConnectionProfileToConfig,
  createConnectionProfileFromConfig,
  deleteTavernConnectionProfile,
  loadTavernConnectionProfiles,
  normalizeCustomBody,
  normalizeCustomHeaders,
  normalizeLogitBias,
  upsertTavernConnectionProfile,
  type TavernConnectionProfile,
} from '../../core/tavern/tavernConnectionProfiles';
import {
  applyTavernRegexPresetById,
  loadTavernRegexPresets,
  TAVERN_REGEX_PRESETS_EVENT,
  type TavernRegexPreset,
} from '../../core/tavern/tavernRegexScripts';
import { exportTextFile } from '../../core/ui/exportFile';
// Wave 49 (8th lazy-split slimming): 外观与语音交互独立按需分包
// Covers: TAVERN_BUILT_IN_UI_THEMES / serializeTavernUiThemeJson / parseTavernUiThemeJson / 纯享单页聚焦模式 /
// 极速流畅模式 (Fast UI) / 角色库防剧透 (Spoiler-Free) / 减弱动效 (A11y) / 高对比度阅读 /
// forbid_external_media / ttsNarrateByParagraphs / ttsSkipTags / ttsPassAsterisks / 动态场景音效联动
const TavernApiAppearanceSection = lazy(() =>
  import('./TavernApiAppearanceSection').then((m) => ({ default: m.TavernApiAppearanceSection })),
);
import {
  loadTavernJailbreakConfig,
  TAVERN_JAILBREAK_EVENT,
  type TavernJailbreakPreset,
} from '../../core/tavern/tavernJailbreak';
import {
  loadTavernUtilityModelConfig,
  saveTavernUtilityModelConfig,
  type TavernUtilityModelConfig,
} from '../../core/tavern/tavernUtilityModel';
import {
  loadTavernReasoningTemplateConfig,
  saveTavernReasoningTemplateConfig,
  type TavernReasoningTemplateConfig,
} from '../../core/tavern/tavernReasoningTemplates';
import { inspectApiKeyPoolStatus, parseApiKeyPool, resetApiKeyPoolState } from '../../core/tavern/tavernKeyPool';
import { TAVERN_LOGIT_BIAS_PRESETS, applyLogitBiasPreset, buildLogitBiasEntries, compileLogitBiasEntries, deleteCustomLogitBiasPreset, exportLogitBiasPresetsJson, importLogitBiasPresetsJson, loadCustomLogitBiasPresets, loadLogitBiasMetaMap, saveLogitBiasMetaMap, upsertCustomLogitBiasPreset, type TavernLogitBiasMetaRecord, type TavernLogitBiasPreset } from '../../core/tavern/tavernLogitBias';
import {
  detectTavernBalanceProvider,
  queryTavernApiBalance,
} from '../../core/tavern/tavernApiBalance';
import {
  loadTavernImageCaptionConfig,
  saveTavernImageCaptionConfig,
  TAVERN_CAPTION_PRESETS,
  type TavernCaptionPresetId,
  type TavernImageCaptionConfig,
} from '../../core/tavern/tavernImageCaption';
import {
  loadCustomModelBookmarks,
  removeCustomModelBookmark,
  upsertCustomModelBookmark,
  type TavernCustomModelBookmark,
} from '../../core/tavern/tavernCustomModels';
import { LLMClient } from '../../core/ai/llmClient';
import {
  clearSettingDomHighlights,
  focusHighlightedSettingElement,
  highlightMatchingSettingsInDom,
} from '../../core/tavern/tavernSettingSearch';
import {
  applyTavernGenerationPreset,
  TAVERN_PROMPT_SECTION_IDS,
  TavernGenerationConfig,
  TavernGenerationPresetId,
  TavernPromptSectionId,
} from '../../core/tavern/tavernGeneration';
import {
  DEFAULT_SILICONFLOW_IMAGE_MODEL,
  DEFAULT_SILICONFLOW_IMAGE_SIZE,
  DEFAULT_SILICONFLOW_IMAGE_STEPS,
  COMFYUI_DEFAULT_SAMPLER,
  COMFYUI_DEFAULT_SCHEDULER,
  LOCAL_SD_DEFAULT_BACKEND,
  LOCAL_SD_DEFAULT_BASE_URL,
  LOCAL_SD_DEFAULT_CFG_SCALE,
  LOCAL_SD_DEFAULT_HEIGHT,
  LOCAL_SD_DEFAULT_SAMPLER,
  LOCAL_SD_DEFAULT_STEPS,
  LOCAL_SD_DEFAULT_WIDTH,
  LOCAL_SD_SAMPLERS,
  SILICONFLOW_IMAGE_BASE_URL,
  SILICONFLOW_IMAGE_MODELS,
  SILICONFLOW_QWEN_IMAGE_SIZES,
  isSiliconflowImageEditModel,
} from '../../core/tavern/tavernImageModels';
import {
  DZMMApiClient,
  DZMM_API_SETTINGS_URL,
  DZMM_CARD_CHAT_BASE_URL,
} from '../../core/tavern/dzmmApiClient';
import { fetchLocalSdResourceCatalog } from '../../core/tavern/tavernImageGenerator';
import {
  Check,
  ChevronDown,
  ChevronUp,
  Cloud,
  Database,
  ExternalLink,
  Image as ImageIcon,
  KeyRound,
  PlugZap,
  Plus,
  RefreshCw,
  Search,
  SlidersHorizontal,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { ModelCatalogPicker } from '../ModelCatalogPicker';

type ActiveSection = 'model' | 'generation' | 'appearance' | 'image' | 'backup';

export const TavernApiTab: React.FC = () => {
  const store = TavernStore.getInstance();
  const systemLlmConfig = useAppStore((state) => state.llmConfig);
  const systemTtsEngine = useAppStore((state) => state.safetyConfig.ttsEngine);
  const [customBiasPresets, setCustomBiasPresets] = useState<TavernLogitBiasPreset[]>(() => loadCustomLogitBiasPresets());
  const [customBiasPresetName, setCustomBiasPresetName] = useState('');
  const systemModelId = systemLlmConfig.model;
  const [activeSection, setActiveSection] = useState<ActiveSection>('model');
  const [settingQuery, setSettingQuery] = useState('');
  const [config, setConfig] = useState<TavernModelConfig>(store.getTavernModelConfig());
  const [profiles, setProfiles] = useState<TavernConnectionProfile[]>(() => loadTavernConnectionProfiles());
  const [profileNameInput, setProfileNameInput] = useState('');
  const [profileBoundPresetId, setProfileBoundPresetId] = useState('');
  const [profileBoundRegexPresetId, setProfileBoundRegexPresetId] = useState('');
  const [profileCaptureFullSnapshot, setProfileCaptureFullSnapshot] = useState(true);
  const [regexPresets, setRegexPresets] = useState<TavernRegexPreset[]>(() => loadTavernRegexPresets());
  const [utilityModelConfig, setUtilityModelConfig] = useState<TavernUtilityModelConfig>(() => loadTavernUtilityModelConfig());
  const [reasoningTemplate, setReasoningTemplate] = useState<TavernReasoningTemplateConfig>(() => loadTavernReasoningTemplateConfig());
  const [jailbreakPresets, setJailbreakPresets] = useState<TavernJailbreakPreset[]>(() => loadTavernJailbreakConfig().presets);
  const [showAdvancedApi, setShowAdvancedApi] = useState(false);

  useEffect(() => {
    const syncPresets = () => {
      const presets = loadTavernJailbreakConfig().presets;
      setJailbreakPresets(presets);
      setProfileBoundPresetId((prev) => (prev && presets.some((p) => p.id === prev) ? prev : ''));
      const rxPresets = loadTavernRegexPresets();
      setRegexPresets(rxPresets);
      setProfileBoundRegexPresetId((prev) => (prev && rxPresets.some((p) => p.id === prev) ? prev : ''));
    };
    window.addEventListener(TAVERN_JAILBREAK_EVENT, syncPresets);
    window.addEventListener(TAVERN_REGEX_PRESETS_EVENT, syncPresets);
    window.addEventListener(TAVERN_LARGE_STORAGE_HYDRATED_EVENT, syncPresets);
    return () => {
      window.removeEventListener(TAVERN_JAILBREAK_EVENT, syncPresets);
      window.removeEventListener(TAVERN_REGEX_PRESETS_EVENT, syncPresets);
      window.removeEventListener(TAVERN_LARGE_STORAGE_HYDRATED_EVENT, syncPresets);
    };
  }, []);
  const [openRouterProvidersText, setOpenRouterProvidersText] = useState(() => (store.getTavernModelConfig().openRouterProviders || []).join(', '));
  const [openRouterQuantizationsText, setOpenRouterQuantizationsText] = useState(() => (store.getTavernModelConfig().openRouterQuantizations || []).join(', '));
  const [excludeBodyParamsText, setExcludeBodyParamsText] = useState(() => (store.getTavernModelConfig().excludeBodyParams || []).join(', '));
  const [autoSwipeBlacklistText, setAutoSwipeBlacklistText] = useState(() => (store.getGenerationConfig().autoSwipeBlacklist || []).join('\n'));
  const [customStoppingStringsText, setCustomStoppingStringsText] = useState(() => (store.getGenerationConfig().customStoppingStrings || []).join('\n'));
  const officialModelsRequestRef = useRef<AbortController | null>(null);
  const [customHeadersText, setCustomHeadersText] = useState(() => (
    store.getTavernModelConfig().customHeaders ? JSON.stringify(store.getTavernModelConfig().customHeaders, null, 2) : ''
  ));
  const [customHeadersError, setCustomHeadersError] = useState<string | null>(null);
  const [customBodyText, setCustomBodyText] = useState(() => (
    store.getTavernModelConfig().customBody ? JSON.stringify(store.getTavernModelConfig().customBody, null, 2) : ''
  ));
  const [customBodyError, setCustomBodyError] = useState<string | null>(null);
  const [logitBiasText, setLogitBiasText] = useState(() => (
    store.getTavernModelConfig().logitBias ? JSON.stringify(store.getTavernModelConfig().logitBias, null, 2) : ''
  ));
  const [logitBiasError, setLogitBiasError] = useState<string | null>(null);
  const [biasTokenDraft, setBiasTokenDraft] = useState('');
  const [biasWeightDraft, setBiasWeightDraft] = useState('-20');
  const [biasNoteDraft, setBiasNoteDraft] = useState('');
  const [logitBiasMeta, setLogitBiasMeta] = useState<Record<string, TavernLogitBiasMetaRecord>>(() => loadLogitBiasMetaMap());
  const [balanceState, setBalanceState] = useState<{ loading: boolean; ok?: boolean; summary?: string }>({ loading: false });
  const [captionConfig, setCaptionConfig] = useState<TavernImageCaptionConfig>(() => loadTavernImageCaptionConfig());
  const [customModels, setCustomModels] = useState<TavernCustomModelBookmark[]>(() => loadCustomModelBookmarks());
  const [storageStats, setStorageStats] = useState<TavernStorageStats | null>(null);
  const [storageLoading, setStorageLoading] = useState(false);
  const [testState, setTestState] = useState<{ loading: boolean; ok?: boolean; message?: string }>({ loading: false });
  const testAbortRef = useRef<AbortController | null>(null);
  const [imageConfig, setImageConfig] = useState<TavernImageModelConfig>(store.getTavernImageModelConfig());
  const [generationConfig, setGenerationConfig] = useState<TavernGenerationConfig>(store.getGenerationConfig());
  const [persistedModelSnapshot, setPersistedModelSnapshot] = useState<string>(() => JSON.stringify(store.getTavernModelConfig()));
  const [persistedGenSnapshot, setPersistedGenSnapshot] = useState<string>(() => JSON.stringify(store.getGenerationConfig()));
  const [persistedImageSnapshot, setPersistedImageSnapshot] = useState<string>(() => JSON.stringify(store.getTavernImageModelConfig()));
  const isModelDirty = useMemo(() => {
    if (JSON.stringify(config) !== persistedModelSnapshot) return true;
    const baselineHeaders = config.customHeaders ? JSON.stringify(config.customHeaders, null, 2) : '';
    const baselineBody = config.customBody ? JSON.stringify(config.customBody, null, 2) : '';
    const baselineBias = config.logitBias ? JSON.stringify(config.logitBias, null, 2) : '';
    return (
      customHeadersText.trim() !== baselineHeaders.trim()
      || customBodyText.trim() !== baselineBody.trim()
      || logitBiasText.trim() !== baselineBias.trim()
    );
  }, [config, persistedModelSnapshot, customHeadersText, customBodyText, logitBiasText]);
  const isGenDirty = useMemo(() => {
    if (JSON.stringify(generationConfig) !== persistedGenSnapshot) return true;
    const baselineBlacklist = (generationConfig.autoSwipeBlacklist || []).join('\n').trim();
    const baselineStops = (generationConfig.customStoppingStrings || []).join('\n').trim();
    return (
      autoSwipeBlacklistText.trim() !== baselineBlacklist
      || customStoppingStringsText.trim() !== baselineStops
    );
  }, [generationConfig, persistedGenSnapshot, autoSwipeBlacklistText, customStoppingStringsText]);
  const isImageDirty = useMemo(() => JSON.stringify(imageConfig) !== persistedImageSnapshot, [imageConfig, persistedImageSnapshot]);
  const [savedToast, setSavedToast] = useState(false);
  const [imageSavedToast, setImageSavedToast] = useState(false);
  const [generationSavedToast, setGenerationSavedToast] = useState(false);
  const [officialModels, setOfficialModels] = useState<string[]>([]);
  const [modelsLoading, setModelsLoading] = useState(false);
  const [modelMessage, setModelMessage] = useState<string | null>(null);
  const [localSdModels, setLocalSdModels] = useState<string[]>([]);
  const [localSdSamplers, setLocalSdSamplers] = useState<string[]>([]);
  const [localSdSchedulers, setLocalSdSchedulers] = useState<string[]>([]);
  const [localSdResourcesLoading, setLocalSdResourcesLoading] = useState(false);
  const [localSdResourceMessage, setLocalSdResourceMessage] = useState<string | null>(null);
  const localSdResourceRequestRef = useRef<AbortController | null>(null);
  const balanceReqIdRef = useRef(0);
  const isMountedRef = useRef(true);

  const applyOfficialModels = (models: string[]) => {
    setOfficialModels(models);
    setConfig((current) => {
      if (current.provider !== 'dzmm' || models.includes(current.model) || models.length === 0) return current;
      const preferred = models.find((model) => model === 'nalang-max-0826-16k')
        || models.find((model) => model.startsWith('nalang-max'))
        || models[0];
      return { ...current, model: preferred };
    });
  };

  const refreshOfficialModels = async () => {
    officialModelsRequestRef.current?.abort();
    const controller = new AbortController();
    officialModelsRequestRef.current = controller;
    setModelsLoading(true);
    setModelMessage(null);
    try {
      const models = (await DZMMApiClient.listCardChatModels(controller.signal)).map((model) => model.id);
      if (controller.signal.aborted) return;
      applyOfficialModels(models);
      setModelMessage(`已同步 ${models.length} 个 DZMM Card Chat 模型`);
    } catch (error) {
      if (!controller.signal.aborted) {
        setModelMessage(error instanceof Error ? error.message : 'DZMM 模型列表加载失败');
      }
    } finally {
      if (officialModelsRequestRef.current === controller) officialModelsRequestRef.current = null;
      if (!controller.signal.aborted) setModelsLoading(false);
    }
  };

  useEffect(() => {
    if (config.provider !== 'dzmm' || officialModels.length > 0) return;
    const controller = new AbortController();
    setModelsLoading(true);
    DZMMApiClient.listCardChatModels(controller.signal).then(
      (models) => {
        if (controller.signal.aborted) return;
        const ids = models.map((model) => model.id);
        applyOfficialModels(ids);
        setModelMessage(`已同步 ${ids.length} 个 DZMM Card Chat 模型`);
      },
      (error) => {
        if (!controller.signal.aborted) {
          setModelMessage(error instanceof Error ? error.message : 'DZMM 模型列表加载失败');
        }
      }
    ).finally(() => {
      if (!controller.signal.aborted) setModelsLoading(false);
    });
    return () => controller.abort();
  }, [config.provider, officialModels.length]);

  useEffect(() => () => {
    isMountedRef.current = false;
    balanceReqIdRef.current += 1;
    officialModelsRequestRef.current?.abort();
    localSdResourceRequestRef.current?.abort();
    testAbortRef.current?.abort();
  }, []);

  const refreshStorageStats = async () => {
    setStorageLoading(true);
    try {
      await hydrateLargeTavernStorage();
      const stats = await getTavernStorageStats();
      setStorageStats(stats);
    } finally {
      setStorageLoading(false);
    }
  };

  useEffect(() => {
    if (activeSection === 'backup') {
      void refreshStorageStats();
    }
  }, [activeSection]);

  // 「已保存」提示的自动消失定时器：组件卸载时必须清理，避免残留回调在卸载后触发状态更新。
  const toastTimersRef = useRef<number[]>([]);
  useEffect(() => () => {
    toastTimersRef.current.forEach((id) => window.clearTimeout(id));
    toastTimersRef.current = [];
  }, []);
  const scheduleToastReset = (reset: () => void, delay = 2000) => {
    const id = window.setTimeout(() => {
      toastTimersRef.current = toastTimersRef.current.filter((item) => item !== id);
      reset();
    }, delay);
    toastTimersRef.current.push(id);
  };

  const openOfficialPage = (url: string) => {
    window.open(url, '_blank', 'noopener,noreferrer');
  };

  const parseAdvancedJsonFields = (): {
    ok: true;
    customHeaders?: Record<string, string>;
    customBody?: Record<string, unknown>;
    logitBias?: Record<string, number>;
  } | { ok: false } => {
    if (config.provider === 'dzmm') {
      return { ok: true, customHeaders: undefined, customBody: undefined, logitBias: undefined };
    }
    let parsedHeaders = config.customHeaders;
    const trimmedHeaders = customHeadersText.trim();
    if (!trimmedHeaders) {
      parsedHeaders = undefined;
      setCustomHeadersError(null);
    } else {
      const raw = parseFlexibleJsonOrYamlObject(trimmedHeaders);
      if (!raw) {
        setCustomHeadersError('自定义请求头格式错误，支持 JSON 或 YAML 键值（例如 HTTP-Referer: https://example.com）。');
        return { ok: false };
      }
      parsedHeaders = normalizeCustomHeaders(raw);
      setCustomHeadersError(null);
    }

    let parsedBody = config.customBody;
    const trimmedBody = customBodyText.trim();
    if (!trimmedBody) {
      parsedBody = undefined;
      setCustomBodyError(null);
    } else {
      const raw = parseFlexibleJsonOrYamlObject(trimmedBody);
      if (!raw) {
        setCustomBodyError('自定义额外参数格式错误，支持 JSON 或 ST 1.20 YAML（支持点分路径如 generationConfig.thinkingConfig.thinkingLevel: high）。');
        return { ok: false };
      }
      parsedBody = normalizeCustomBody(raw);
      setCustomBodyError(null);
    }

    let parsedLogitBias = config.logitBias;
    const trimmedBias = logitBiasText.trim();
    if (!trimmedBias) {
      parsedLogitBias = undefined;
      setLogitBiasError(null);
    } else {
      const raw = parseFlexibleJsonOrYamlObject(trimmedBias);
      if (!raw) {
        setLogitBiasError('Logit Bias 格式错误，支持 JSON 或 YAML 键值（例如 {"12345": -100}）。');
        return { ok: false };
      }
      parsedLogitBias = normalizeLogitBias(raw);
      setLogitBiasError(null);
    }

    return { ok: true, customHeaders: parsedHeaders, customBody: parsedBody, logitBias: parsedLogitBias };
  };

  const handleSave = () => {
    try {
      const parsed = parseAdvancedJsonFields();
      if (!parsed.ok) return;
      store.setTavernModelConfig({
        ...config,
        customHeaders: parsed.customHeaders,
        customBody: parsed.customBody,
        logitBias: parsed.logitBias,
      });
      const next = store.getTavernModelConfig();
      setConfig(next);
      setPersistedModelSnapshot(JSON.stringify(next));
      setCustomHeadersText(next.customHeaders ? JSON.stringify(next.customHeaders, null, 2) : '');
      setCustomBodyText(next.customBody ? JSON.stringify(next.customBody, null, 2) : '');
      setLogitBiasText(next.logitBias ? JSON.stringify(next.logitBias, null, 2) : '');
      setOpenRouterProvidersText((next.openRouterProviders || []).join(', '));
      setOpenRouterQuantizationsText((next.openRouterQuantizations || []).join(', '));
      setExcludeBodyParamsText((next.excludeBodyParams || []).join(', '));
      setSavedToast(true);
      scheduleToastReset(() => setSavedToast(false));
    } catch (error) {
      alert(error instanceof Error ? error.message : '模型连接配置无效');
    }
  };

  const handleTestConnection = async () => {
    if (testState.loading) return;
    const parsed = parseAdvancedJsonFields();
    if (!parsed.ok) return;
    testAbortRef.current?.abort();
    const controller = new AbortController();
    testAbortRef.current = controller;
    setTestState({ loading: true, message: '正在探测当前通道连通性…' });
    const startedAt = performance.now();
    try {
      let reply = '';
      let protoLabel = 'System';
      if (config.provider === 'dzmm') {
        protoLabel = 'DZMM';
        reply = await DZMMApiClient.chatWithCard({
          apiToken: parseApiKeyPool(config.apiKey)[0] || config.apiKey,
          model: config.model,
          userName: config.userName || '旅人',
          card: {
            id: 'ping_test',
            name: '连接测试',
            avatar: '🔌',
            tag: '测试',
            description: '连通性检测',
            personality: '简短回应',
            scenario: '连接检测',
            firstMessage: 'ok',
            hardwareEnchanted: false,
            source: 'preset',
          },
          messages: [{ role: 'user', content: 'Reply with OK only.' }],
          systemPrompt: 'Reply with OK.',
          maxTokens: 24,
          temperature: 0.1,
          signal: controller.signal,
        });
      } else {
        const useCustom = config.provider === 'custom';
        protoLabel = useCustom ? (config.protocol || 'openai').toUpperCase() : '系统默认';
        const client = new LLMClient({
          ...systemLlmConfig,
          apiKey: useCustom ? (parseApiKeyPool(config.apiKey)[0] || config.apiKey) : systemLlmConfig.apiKey,
          baseUrl: useCustom ? config.baseUrl : systemLlmConfig.baseUrl,
          model: useCustom ? config.model : systemLlmConfig.model,
          temperature: 0.2,
          selectedPersonaId: 'custom',
        }, {
          hardwareToolsEnabled: false,
          generation: {
            maxTokens: 32,
            ...(useCustom ? {
              protocol: config.protocol,
              instructTemplate: config.instructTemplate,
              customHeaders: parsed.customHeaders,
              customBody: parsed.customBody,
              excludeBodyParams: config.excludeBodyParams,
            } : {}),
          },
        });
        const res = await client.sendMessage([{
          id: `ping_${Date.now()}`,
          role: 'user',
          content: 'Reply with OK only.',
          timestamp: Date.now(),
        }], [], 'Reply with OK only.', controller.signal);
        reply = res.reply;
      }
      if (controller.signal.aborted) return;
      const ms = Math.max(1, Math.round(performance.now() - startedAt));
      const snippet = reply.replace(/\s+/g, ' ').trim().slice(0, 40) || 'OK';
      setTestState({ loading: false, ok: true, message: `连接成功（${protoLabel} · ${ms}ms）：${snippet}` });
    } catch (error) {
      if (controller.signal.aborted) return;
      setTestState({
        loading: false,
        ok: false,
        message: `连接失败：${error instanceof Error ? error.message : '请检查地址、协议与 API Key'}`,
      });
    } finally {
      if (testAbortRef.current === controller) testAbortRef.current = null;
    }
  };

  const handleSaveAsProfile = () => {
    if (config.provider === 'system') return;
    const parsed = parseAdvancedJsonFields();
    if (!parsed.ok) return;
    const effectiveConfig: TavernModelConfig = {
      ...config,
      customHeaders: parsed.customHeaders,
      customBody: parsed.customBody,
      logitBias: parsed.logitBias,
    };
    const label = profileNameInput.trim() || `${effectiveConfig.provider === 'dzmm' ? 'DZMM' : (effectiveConfig.protocol || 'openai').toUpperCase()} · ${effectiveConfig.model.slice(0, 20)}`;
    const baseProfile = createConnectionProfileFromConfig(
      effectiveConfig,
      label,
      undefined,
      profileBoundPresetId || undefined,
    );
    if (!baseProfile) {
      alert('当前 API 地址无效，无法保存为连接方案。');
      return;
    }
    const liveGen = store.getGenerationConfig();
    const profile: TavernConnectionProfile = {
      ...baseProfile,
      ...(profileBoundRegexPresetId ? { boundRegexPresetId: profileBoundRegexPresetId } : {}),
      ...(profileCaptureFullSnapshot ? {
        boundReasoningTemplateId: reasoningTemplate.presetId,
        ...(liveGen.customStoppingStrings && liveGen.customStoppingStrings.length > 0
          ? { boundStoppingStrings: [...liveGen.customStoppingStrings].slice(0, 12) }
          : {}),
        ...(liveGen.userPromptBias && liveGen.userPromptBias.trim()
          ? { boundStartReplyWith: liveGen.userPromptBias.trim() }
          : {}),
      } : {}),
    };
    const result = upsertTavernConnectionProfile(profile);
    if (!result.saved) {
      alert('连接方案保存失败，本地存储空间可能不足。');
      return;
    }
    setProfiles(result.profiles);
    setRegexPresets(loadTavernRegexPresets());
    setProfileNameInput('');
    setProfileBoundPresetId('');
    setProfileBoundRegexPresetId('');
    setConfig((current) => ({ ...current, ...effectiveConfig, activeProfileId: profile.id }));
    try {
      store.setTavernModelConfig({ ...effectiveConfig, activeProfileId: profile.id });
      const savedAfterProfile = store.getTavernModelConfig();
      setConfig(savedAfterProfile);
      setPersistedModelSnapshot(JSON.stringify(savedAfterProfile));
      setSavedToast(true);
      scheduleToastReset(() => setSavedToast(false));
    } catch (error) {
      setModelMessage(error instanceof Error ? `方案已保存，但尚未激活：${error.message}` : '方案已保存，请补全凭证后点击保存激活');
    }
  };

  const handleApplyProfile = (profile: TavernConnectionProfile) => {
    testAbortRef.current?.abort();
    testAbortRef.current = null;
    balanceReqIdRef.current += 1;
    setBalanceState({ loading: false });
    const nextConfig = applyConnectionProfileToConfig(profile);
    try {
      store.setTavernModelConfig(nextConfig);
      const saved = store.getTavernModelConfig();
      setConfig(saved);
      setPersistedModelSnapshot(JSON.stringify(saved));
      setCustomHeadersText(saved.customHeaders ? JSON.stringify(saved.customHeaders, null, 2) : '');
      setCustomBodyText(saved.customBody ? JSON.stringify(saved.customBody, null, 2) : '');
      setLogitBiasText(saved.logitBias ? JSON.stringify(saved.logitBias, null, 2) : '');
      setOpenRouterProvidersText((saved.openRouterProviders || []).join(', '));
      setOpenRouterQuantizationsText((saved.openRouterQuantizations || []).join(', '));
      setExcludeBodyParamsText((saved.excludeBodyParams || []).join(', '));
      setCustomHeadersError(null);
      setCustomBodyError(null);
      setLogitBiasError(null);
      const snapshotRes = applyConnectionProfileFullSnapshot(profile, {
        applyRegexPreset: (rxId) => applyTavernRegexPresetById(rxId),
        updateGenerationConfig: (patch) => {
          if (patch.reasoningTemplateId) {
            const nextReason = saveTavernReasoningTemplateConfig({
              ...loadTavernReasoningTemplateConfig(),
              presetId: patch.reasoningTemplateId,
            });
            setReasoningTemplate(nextReason);
          }
          if (patch.customStoppingStrings || patch.userPromptBias !== undefined) {
            const curGen = store.getGenerationConfig();
            const savedGen = store.saveGenerationConfig({
              ...curGen,
              ...(patch.customStoppingStrings ? { customStoppingStrings: patch.customStoppingStrings } : {}),
              ...(patch.userPromptBias !== undefined ? { userPromptBias: patch.userPromptBias } : {}),
            });
            if (savedGen) {
              setGenerationConfig(savedGen);
              setPersistedGenSnapshot(JSON.stringify(savedGen));
              setCustomStoppingStringsText((savedGen.customStoppingStrings || []).join('\n'));
            }
          }
        },
      });
      const syncedParts = [
        snapshotRes.presetName ? `预设「${snapshotRes.presetName}」` : '',
        snapshotRes.regexPresetName ? `正则「${snapshotRes.regexPresetName}」` : '',
        ...snapshotRes.updatedGenerationFields,
      ].filter(Boolean);
      setModelMessage(syncedParts.length > 0 ? `已切换方案「${profile.name}」并全栈联动：${syncedParts.join(' · ')}` : null);
      setTestState({ loading: false });
      setSavedToast(true);
      scheduleToastReset(() => setSavedToast(false));
    } catch (error) {
      // 若方案未记住 Key 且为 DZMM，先填进表单让用户补 Key，并同步清理所有旧方案残留草稿与报错
      setConfig(nextConfig);
      setCustomHeadersText(nextConfig.customHeaders ? JSON.stringify(nextConfig.customHeaders, null, 2) : '');
      setCustomBodyText(nextConfig.customBody ? JSON.stringify(nextConfig.customBody, null, 2) : '');
      setLogitBiasText(nextConfig.logitBias ? JSON.stringify(nextConfig.logitBias, null, 2) : '');
      setOpenRouterProvidersText((nextConfig.openRouterProviders || []).join(', '));
      setOpenRouterQuantizationsText((nextConfig.openRouterQuantizations || []).join(', '));
      setExcludeBodyParamsText((nextConfig.excludeBodyParams || []).join(', '));
      setCustomHeadersError(null);
      setCustomBodyError(null);
      setLogitBiasError(null);
      setTestState({ loading: false });
      if (error instanceof Error) setModelMessage(error.message);
    }
  };

  const [showApiKeyPlaintext, setShowApiKeyPlaintext] = useState(false);
  const [keyPoolStatusTick, setKeyPoolStatusTick] = useState(0);

  const handleDeleteProfile = (id: string) => {
    const targetProfile = profiles.find((p) => p.id === id);
    if (!window.confirm(`确定删除已保存的连接方案「${targetProfile?.name || id}」吗？此操作无法撤销。`)) return;
    setProfiles(deleteTavernConnectionProfile(id));
    if (utilityModelConfig.profileId === id) {
      setUtilityModelConfig(saveTavernUtilityModelConfig({ ...utilityModelConfig, enabled: false, profileId: '' }));
    }
    if (config.activeProfileId === id || config.fallbackProfileId === id) {
      const next = {
        ...config,
        ...(config.activeProfileId === id ? { activeProfileId: undefined } : {}),
        ...(config.fallbackProfileId === id ? { fallbackProfileId: undefined } : {}),
      };
      setConfig(next);
      try {
        store.setTavernModelConfig(next);
        setPersistedModelSnapshot(JSON.stringify(store.getTavernModelConfig()));
      } catch {}
    }
  };

  const handleImageConfigSave = () => {
    try {
      store.setTavernImageModelConfig(imageConfig);
      const savedImg = store.getTavernImageModelConfig();
      setImageConfig(savedImg);
      setPersistedImageSnapshot(JSON.stringify(savedImg));
      setImageSavedToast(true);
      scheduleToastReset(() => setImageSavedToast(false));
    } catch (error) {
      alert(error instanceof Error ? error.message : 'AI 生图通道配置无效');
    }
  };

  const selectGenerationPreset = (presetId: TavernGenerationPresetId) => {
    if (presetId === 'custom') {
      setGenerationConfig((current) => ({ ...current, presetId: 'custom' }));
      return;
    }
    setGenerationConfig((current) => applyTavernGenerationPreset(current, presetId));
  };

  const updateGenerationValue = (field: 'temperature' | 'topP' | 'maxTokens' | 'historyMessages' | 'contextWindowTokens' | 'frequencyPenalty' | 'presencePenalty', value: number) => {
    setGenerationConfig((current) => ({ ...current, presetId: 'custom', [field]: value }));
  };

  const togglePromptSection = (section: TavernPromptSectionId) => {
    setGenerationConfig((current) => ({
      ...current,
      enabledPromptSections: current.enabledPromptSections.includes(section)
        ? current.enabledPromptSections.filter((id) => id !== section)
        : [...current.enabledPromptSections, section],
    }));
  };

  const movePromptSection = (section: TavernPromptSectionId, direction: -1 | 1) => {
    setGenerationConfig((current) => {
      const index = current.promptOrder.indexOf(section);
      const target = index + direction;
      if (index < 0 || target < 0 || target >= current.promptOrder.length) return current;
      const promptOrder = [...current.promptOrder];
      [promptOrder[index], promptOrder[target]] = [promptOrder[target], promptOrder[index]];
      return { ...current, promptOrder };
    });
  };

  const handleGenerationConfigSave = () => {
    const saved = store.saveGenerationConfig(generationConfig);
    if (!saved) {
      alert('生成参数保存失败，本地空间可能不足');
      return;
    }
    setGenerationConfig(saved);
    setPersistedGenSnapshot(JSON.stringify(saved));
    setAutoSwipeBlacklistText((saved.autoSwipeBlacklist || []).join('\n'));
    setCustomStoppingStringsText((saved.customStoppingStrings || []).join('\n'));
    setGenerationSavedToast(true);
    scheduleToastReset(() => setGenerationSavedToast(false));
  };

  const resetLocalSdResources = () => {
    localSdResourceRequestRef.current?.abort();
    localSdResourceRequestRef.current = null;
    setLocalSdModels([]);
    setLocalSdSamplers([]);
    setLocalSdSchedulers([]);
    setLocalSdResourceMessage(null);
    setLocalSdResourcesLoading(false);
  };

  const refreshLocalSdResources = async () => {
    localSdResourceRequestRef.current?.abort();
    const controller = new AbortController();
    localSdResourceRequestRef.current = controller;
    setLocalSdResourcesLoading(true);
    setLocalSdResourceMessage(null);
    try {
      const catalog = await fetchLocalSdResourceCatalog(
        imageConfig.baseUrl,
        controller.signal,
        imageConfig.localSdBackend || LOCAL_SD_DEFAULT_BACKEND,
      );
      if (controller.signal.aborted) return;
      setLocalSdModels(catalog.models);
      setLocalSdSamplers(catalog.samplers);
      setLocalSdSchedulers(catalog.schedulers);
      setImageConfig((current) => ({
        ...current,
        localSdBackend: catalog.backend,
        model: catalog.models.includes(current.model) ? current.model : catalog.models[0] || '',
        sdSampler: catalog.samplers.includes(current.sdSampler || '')
          ? current.sdSampler
          : catalog.samplers.find((sampler) => sampler === (catalog.backend === 'comfyui' ? COMFYUI_DEFAULT_SAMPLER : LOCAL_SD_DEFAULT_SAMPLER)) || catalog.samplers[0] || current.sdSampler,
        sdScheduler: catalog.schedulers.includes(current.sdScheduler || '')
          ? current.sdScheduler
          : catalog.schedulers.find((scheduler) => scheduler === COMFYUI_DEFAULT_SCHEDULER) || catalog.schedulers[0] || current.sdScheduler,
      }));
      const unavailable = [
        catalog.modelsUnavailable ? '模型列表' : '',
        catalog.samplersUnavailable ? '采样器列表' : '',
      ].filter(Boolean);
      setLocalSdResourceMessage(unavailable.length > 0
        ? `已读取部分配置；${unavailable.join('、')}暂不可用`
        : `已识别 ${catalog.backend === 'comfyui' ? 'ComfyUI' : 'A1111/Forge'}：${catalog.models.length} 个大模型、${catalog.samplers.length} 个采样器${catalog.schedulers.length ? `、${catalog.schedulers.length} 个调度器` : ''}`);
    } catch (error) {
      if (controller.signal.aborted) return;
      setLocalSdModels([]);
      setLocalSdSamplers([]);
      setLocalSdResourceMessage(error instanceof Error ? error.message : '本地 SD 配置读取失败');
    } finally {
      if (localSdResourceRequestRef.current === controller) {
        localSdResourceRequestRef.current = null;
        setLocalSdResourcesLoading(false);
      }
    }
  };

  const sections: { id: ActiveSection; label: string; icon: React.FC<{ className?: string }> }[] = [
    { id: 'model', label: '模型通道', icon: KeyRound },
    { id: 'generation', label: '生成回复', icon: SlidersHorizontal },
    { id: 'appearance', label: '外观语音', icon: Sparkles },
    { id: 'image', label: '生图通道', icon: ImageIcon },
    { id: 'backup', label: '备份迁移', icon: Database },
  ];

  const SECTION_BADGE_LABELS: Record<ActiveSection, string> = {
    model: '模型',
    generation: '生成',
    appearance: '外观语音',
    image: '生图',
    backup: '备份',
  };

  const SETTING_SEARCH_INDEX: Array<{ label: string; keywords: string; section: ActiveSection; expandAdvanced?: boolean }> = [
    { label: 'API 余额一键查询', keywords: 'balance 余额 deepseek openrouter siliconflow 硅基流动 费用', section: 'model' },
    { label: '自定义模型快捷书签 (ST Model Injector)', keywords: 'model injector 自定义 模型 书签 收藏 deepseek claude gemini gpt', section: 'model' },
    { label: '多 Key 轮换与 429 自动故障转移 / 备用兜底模型', keywords: 'key pool 轮换 429 fallback 兜底 备用 故障转移', section: 'model' },
    { label: 'Claude 缓存与 1h TTL', keywords: 'claude cache 缓存 ttl 1h 5m prompt caching', section: 'model', expandAdvanced: true },
    { label: '原生联网搜索 (Web Search)', keywords: 'web search 联网 搜索 gemini google claude openrouter', section: 'model', expandAdvanced: true },
    { label: '酒馆原生 Tool Calling & 工具递归上限', keywords: 'tool calling 函数 工具 掷骰 变量 recursion 递归 步数', section: 'model', expandAdvanced: true },
    { label: '逐词 Logprobs 概率', keywords: 'logprobs 概率 采样 热力图', section: 'model', expandAdvanced: true },
    { label: 'OpenRouter Middle-Out / 供应商路由 / 量化精度', keywords: 'openrouter middle-out transforms provider quantizations fp8 bf16 allow_fallbacks 路由 压缩 量化', section: 'model', expandAdvanced: true },
    { label: '思考强度 / Gemini 3 / Claude 自适应思考', keywords: 'reasoning effort thinking adaptive gemini 3 budget 思考', section: 'model', expandAdvanced: true },
    { label: '请求体排除参数黑名单 (o1/o3)', keywords: 'exclude body params 黑名单 o1 o3 temperature top_p 自定义请求头', section: 'model', expandAdvanced: true },
    { label: 'DRY / XTC / Dynamic Temp / CFG & 防复读 Logit Bias 预设', keywords: 'dry xtc dynamic temp cfg min_p top_k 采样器 seed logit_bias 防复读 反八股 词权', section: 'model', expandAdvanced: true },
    { label: '辅助轻量模型（记忆书 / 摘要 / 翻译 / 拆解）', keywords: 'utility model 辅助 轻量 摘要 翻译 记忆书', section: 'model' },
    { label: '长文自动续写 (auto_continue) / 自定义续写与代写指令', keywords: 'auto continue 续写 prefill postfix 分隔符 目标字数 custom continue prompt impersonate 代我回复 代写', section: 'generation' },
    { label: '空发送推进 (send_if_empty) / 快捷续写与代写 / Markdown 快捷键', keywords: 'send empty 空发送 推进 continue on send quick continue impersonate 快捷续写 代写 md hotkeys 快捷键 wrap quotes 引号', section: 'generation' },
    { label: '平滑打字机流式 & 引文高亮 & 识图描述', keywords: 'smooth streaming 平滑 流式 quote highlight 高亮 caption 识图', section: 'generation' },
    { label: '折叠多余空行 & 拒答/过短自动重摇 (auto_swipe)', keywords: 'collapse newlines 空行 auto swipe 自动重摇 拒答 黑名单 min chars', section: 'generation' },
    { label: '新对话随机开场白 (random_greeting) / 对话范例策略 / Markdown 修复', keywords: 'random greeting 随机 开场白 example 范例 pin strip markdown fix 修复 prefer character prompt', section: 'generation' },
    { label: '回复开头引导 (Bias) / 全局停止词', keywords: 'bias 开头引导 prefill custom stopping strings 停止词', section: 'generation' },
    { label: '连续 System 压扁 / 角色名前缀 / 回车发送 / Markdown 转义', keywords: 'squash system names behavior markdown escape send enter 回车 删除确认 思维链模板', section: 'generation' },
    { label: '思考块回传上下文 / 默认展开思考 / 消息 Token 显示 / 断句修剪', keywords: 'reasoning add prompts auto expand 展开思考 token count 消息 token trim sentences 截断 思维链 标签', section: 'generation' },
    { label: '生成中断/报错自动恢复草稿 & 原生图文内联出图', keywords: 'restore user input 恢复 草稿 取消 中断 防丢 inline image 内联 生图 gemini modalities 原生出图', section: 'generation' },
    { label: '<shock> 标签硬件联动兜底 / @D 深度注入 / 轻脉冲测试', keywords: 'shock tag 硬件 兜底 ems 电击 玩具 灌肠 depth 深度 脉冲 急停 anthropic gemini deepseek dzmm', section: 'generation' },
    { label: '小说文档模式 / 楼层编号 / 隐藏头像 / 消息时间戳', keywords: 'document mode 小说 文档 排版 bubbles 气泡 floor id 楼层 编号 avatar 隐藏头像 timestamps 时间戳', section: 'appearance' },
    { label: '外链图片防追踪拦截 (forbid_external_media)', keywords: 'external media 外链 图片 拦截 隐私 防追踪 ip 白名单 安全', section: 'appearance' },
    { label: '无代码排版（字号 / 行高 / 气泡透明度 / 头像形状 / 毛玻璃 / 宽屏宽度）', keywords: 'font size 字号 line height 行高 opacity 透明度 avatar shape 头像 圆形 竖幅 blur 毛玻璃 主题 视觉 max width 宽屏 宽度', section: 'appearance' },
    { label: '无障碍阅读（减弱动效 / 高对比度模式）', keywords: 'a11y reduced motion 减弱 动效 动画 high contrast 高对比度 无障碍 护眼', section: 'appearance' },
    { label: '角色库防剧透模式 (Spoiler-Free) / 极速流畅模式 (Fast UI)', keywords: 'spoiler free 防剧透 隐藏简介 fast ui 极速 流畅 关闭模糊 无毛玻璃 卡顿', section: 'appearance' },
    { label: '对话引号染色与旁白斜体配色 (ST Dialogue Colorizer)', keywords: 'dialogue colorizer 对话染色 台词颜色 引号 旁白 斜体 配色', section: 'appearance' },
    { label: '酒馆自定义 CSS 样式美化', keywords: 'custom css 样式 主题 美化', section: 'appearance' },
    { label: 'TTS 语音朗读过滤 / 倍速 / 回复提示音', keywords: 'tts 朗读 只读台词 skip codeblocks translated 译文 brackets 括号 playback rate 倍速 sound 提示音', section: 'appearance' },
    { label: '动态场景音效自动联动 (Dynamic Audio)', keywords: 'dynamic audio 动态 音效 雨声 壁炉 咖啡馆 夜晚 海浪 森林 背景音', section: 'appearance' },
    { label: '免提语音对话增强（自动发送 / 唤醒词 / 语音口令）', keywords: 'stt speech voice 语音 免提 auto send 自动发送 wake word 唤醒词 口令', section: 'appearance' },
    { label: 'AI 伴聊生图 / ComfyUI / A1111', keywords: 'image sd comfyui a1111 生图 硅基流动 火山', section: 'image' },
    { label: '图片识图描述预设与提示词模板 (ST Caption)', keywords: 'caption 识图 图像 描述 模板 ocr 二次元 宏', section: 'image' },
    { label: '全量备份 / 导入导出迁移', keywords: 'backup export import 备份 恢复 迁移 存储', section: 'backup' },
  ];

  const matchingSettings = settingQuery.trim()
    ? SETTING_SEARCH_INDEX.filter((item) => {
        const q = settingQuery.trim().toLowerCase();
        return item.label.toLowerCase().includes(q) || item.keywords.toLowerCase().includes(q);
      })
    : [];

  const apiSettingsRootRef = useRef<HTMLDivElement | null>(null);
  const [domHighlightCount, setDomHighlightCount] = useState(0);
  const [domHighlightIndex, setDomHighlightIndex] = useState(0);
  const domHighlightedElsRef = useRef<HTMLElement[]>([]);

  useEffect(() => {
    const root = apiSettingsRootRef.current;
    if (!settingQuery.trim()) {
      clearSettingDomHighlights(root);
      domHighlightedElsRef.current = [];
      setDomHighlightCount(0);
      setDomHighlightIndex(0);
      return;
    }
    const timer = window.setTimeout(() => {
      const res = highlightMatchingSettingsInDom(root, settingQuery);
      domHighlightedElsRef.current = res.matchedElements;
      setDomHighlightCount(res.count);
      setDomHighlightIndex(0);
    }, 120);
    return () => window.clearTimeout(timer);
  }, [settingQuery, activeSection, showAdvancedApi]);

  const jumpDomHighlight = (delta: number) => {
    const els = domHighlightedElsRef.current;
    if (!els.length) return;
    const nextIdx = focusHighlightedSettingElement(els, domHighlightIndex + delta);
    if (nextIdx >= 0) setDomHighlightIndex(nextIdx);
  };

  return (
    <div ref={apiSettingsRootRef} className="space-y-3.5 pb-8">
      {/* ST 1.19 设置快速定位搜索栏 (setting-search.js + DOM 实时高亮跳转) */}
      <div className="sticky top-0 z-20 rounded-2xl border border-pink-100/90 bg-white/95 p-2 shadow-sm backdrop-blur-md">
        <div className="flex items-center gap-1.5">
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={settingQuery}
              onChange={(e) => setSettingQuery(e.target.value)}
              onKeyDown={(e) => {
                if (isNonComposingEnter(e) && domHighlightCount > 0) {
                  e.preventDefault();
                  jumpDomHighlight(1);
                }
              }}
              placeholder="实时搜索并高亮设置项（如：shock、深度、余额、多Key、字号、TTS、CFG…）"
              className="w-full rounded-xl bg-pink-50/40 py-1.5 pl-8 pr-3 text-[11px] text-slate-700 placeholder-slate-400 outline-none focus:bg-white focus:ring-2 focus:ring-pink-200/60"
            />
          </div>
          {settingQuery.trim() && domHighlightCount > 0 && (
            <div className="flex shrink-0 items-center gap-1 text-[10px]">
              <span className="rounded-lg bg-pink-100 px-1.5 py-0.5 font-mono font-black text-pink-700">
                {domHighlightIndex + 1}/{domHighlightCount}
              </span>
              <button
                type="button"
                onClick={() => jumpDomHighlight(-1)}
                className="rounded-lg border border-pink-200 bg-white px-1.5 py-0.5 font-bold text-pink-700 hover:bg-pink-50"
                title="上一个高亮项"
              >
                ↑
              </button>
              <button
                type="button"
                onClick={() => jumpDomHighlight(1)}
                className="rounded-lg border border-pink-200 bg-white px-1.5 py-0.5 font-bold text-pink-700 hover:bg-pink-50"
                title="下一个高亮项"
              >
                ↓
              </button>
            </div>
          )}
          {settingQuery.trim() && (
            <button
              type="button"
              onClick={() => setSettingQuery('')}
              className="shrink-0 rounded-lg border border-slate-200 bg-slate-50 px-2 py-1 text-[10px] font-bold text-slate-500 hover:bg-slate-100"
            >
              清空
            </button>
          )}
        </div>
        {matchingSettings.length > 0 && (
          <div className="mt-2 flex flex-wrap gap-1.5">
            {matchingSettings.map((item) => (
              <button
                key={item.label}
                type="button"
                onClick={() => {
                  setActiveSection(item.section);
                  if (item.expandAdvanced) setShowAdvancedApi(true);
                  window.setTimeout(() => {
                    const res = highlightMatchingSettingsInDom(apiSettingsRootRef.current, settingQuery);
                    domHighlightedElsRef.current = res.matchedElements;
                    setDomHighlightCount(res.count);
                    if (res.matchedElements.length > 0) {
                      setDomHighlightIndex(focusHighlightedSettingElement(res.matchedElements, 0));
                    }
                  }, 120);
                }}
                className="inline-flex items-center gap-1 rounded-full border border-pink-200 bg-pink-50 px-2.5 py-0.5 text-[10px] font-bold text-pink-700 hover:bg-pink-100 transition"
              >
                <span className="rounded bg-white/80 px-1 py-0.2 text-[8.5px] font-black text-rose-500">
                  {SECTION_BADGE_LABELS[item.section]}
                </span>
                <span>↗ {item.label}</span>
              </button>
            ))}
          </div>
        )}
      </div>

      {/* 顶部现代化分段胶囊导航（5 分区：模型 / 生成 / 外观语音 / 生图 / 备份） */}
      <div className="grid grid-cols-5 gap-1 p-1 rounded-2xl bg-pink-50/60 border border-pink-100/80 backdrop-blur-md shadow-sm">
        {sections.map((sec) => {
          const Icon = sec.icon;
          const isSelected = activeSection === sec.id;
          return (
            <button
              key={sec.id}
              type="button"
              onClick={() => setActiveSection(sec.id)}
              className={`flex flex-col items-center justify-center gap-1 py-2 px-1 rounded-xl text-[11px] font-bold transition-all duration-200 ${
                isSelected
                  ? 'bg-gradient-to-r from-pink-500 to-rose-500 text-white shadow-md shadow-pink-500/20 scale-[1.02]'
                  : 'text-slate-600 hover:text-pink-600 hover:bg-white/70'
              }`}
            >
              <Icon className={`h-4 w-4 ${isSelected ? 'text-white' : 'text-slate-500'}`} />
              <span className="truncate">{sec.label}</span>
            </button>
          );
        })}
      </div>

      {/* 1. 模型通道 */}
      {activeSection === 'model' && (
        <section className="rounded-3xl border border-pink-100/90 bg-white p-4 sm:p-5 shadow-[0_4px_20px_rgba(233,104,146,0.06)] text-slate-800 space-y-4">
          <div className="flex items-start gap-3">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-2xl bg-pink-50 border border-pink-200 text-pink-600 shadow-sm">
              <KeyRound className="h-5 w-5" />
            </div>
            <div>
              <h4 className="text-sm font-black text-slate-800">酒馆模型通道</h4>
              <p className="mt-0.5 text-[10.5px] leading-relaxed text-slate-500">
                支持多套 API 连接方案一键切换，兼容 OpenAI、Claude 原生（含缓存）、Gemini 原生与 DZMM。
              </p>
            </div>
          </div>

          {/* 连接方案快切栏 */}
          <div className="rounded-2xl border border-pink-100 bg-pink-50/35 p-3 space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-[11px] font-black text-slate-700">⚡ 已保存连接方案（{profiles.length}/20）</span>
              {config.provider !== 'system' && (
                <div className="flex flex-wrap items-center gap-1.5">
                  <input
                    value={profileNameInput}
                    onChange={(event) => setProfileNameInput(event.target.value.slice(0, 48))}
                    placeholder="方案备注名..."
                    className="w-24 rounded-lg border border-pink-200 bg-white px-2 py-1 text-[10px] text-slate-700 outline-none focus:border-pink-400"
                  />
                  {jailbreakPresets.length > 0 && (
                    <select
                      aria-label="绑定破甲预设"
                      value={profileBoundPresetId}
                      onChange={(event) => setProfileBoundPresetId(event.target.value)}
                      className="max-w-[110px] truncate rounded-lg border border-pink-200 bg-white px-1.5 py-1 text-[10px] text-slate-600 outline-none focus:border-pink-400"
                      title="ST 1.19 bind_preset_to_connection：切换方案时自动联动切换此预设"
                    >
                      <option value="">不联动预设</option>
                      {jailbreakPresets.map((p) => (
                        <option key={p.id} value={p.id}>联动: {p.name}</option>
                      ))}
                    </select>
                  )}
                  {regexPresets.length > 0 && (
                    <select
                      aria-label="绑定正则方案"
                      value={profileBoundRegexPresetId}
                      onChange={(event) => setProfileBoundRegexPresetId(event.target.value)}
                      className="max-w-[110px] truncate rounded-lg border border-violet-200 bg-white px-1.5 py-1 text-[10px] text-slate-600 outline-none focus:border-violet-400"
                      title="切换方案时自动联动切换对应正则方案"
                    >
                      <option value="">不联动正则</option>
                      {regexPresets.map((rp) => (
                        <option key={rp.id} value={rp.id}>正则: {rp.name}</option>
                      ))}
                    </select>
                  )}
                  <label className="flex items-center gap-1 text-[9.5px] font-bold text-slate-600" title="同时快照保存当前思维链模板、停止词与回复开头引导">
                    <input
                      type="checkbox"
                      checked={profileCaptureFullSnapshot}
                      onChange={(e) => setProfileCaptureFullSnapshot(e.target.checked)}
                      className="accent-pink-500"
                    />
                    全栈快照
                  </label>
                  <button
                    type="button"
                    onClick={handleSaveAsProfile}
                    className="flex items-center gap-1 rounded-lg bg-pink-500 px-2 py-1 text-[10px] font-bold text-white shadow-xs hover:bg-pink-600 active:scale-95"
                  >
                    <Plus className="h-3 w-3" />存为方案
                  </button>
                </div>
              )}
            </div>
            {profiles.length > 0 ? (
              <div className="flex flex-wrap gap-1.5">
                {profiles.map((profile) => {
                  const isActive = config.activeProfileId === profile.id && config.provider === profile.provider;
                  const boundPreset = profile.boundPresetId
                    ? jailbreakPresets.find((p) => p.id === profile.boundPresetId)
                    : undefined;
                  return (
                    <div
                      key={profile.id}
                      className={`inline-flex items-center rounded-xl border text-[10px] font-bold transition ${
                        isActive
                          ? 'border-pink-400 bg-pink-500 text-white shadow-xs'
                          : 'border-pink-200/80 bg-white text-slate-700 hover:border-pink-300'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => handleApplyProfile(profile)}
                        className="px-2.5 py-1 text-left"
                        title={`${profile.protocol.toUpperCase()} · ${profile.model}${boundPreset ? ` · 联动预设: ${boundPreset.name}` : ''}`}
                      >
                        <span>{profile.name}</span>
                        {boundPreset && (
                          <span className={`ml-1 rounded px-1 py-0.5 text-[8.5px] font-bold ${isActive ? 'bg-white/20 text-white' : 'bg-violet-50 text-violet-600'}`}>
                            ⇢{boundPreset.name.slice(0, 8)}
                          </span>
                        )}
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDeleteProfile(profile.id)}
                        aria-label={`删除方案 ${profile.name}`}
                        className={`pr-2 pl-0.5 py-1 ${isActive ? 'text-pink-100 hover:text-white' : 'text-slate-400 hover:text-rose-500'}`}
                      >
                        <Trash2 className="h-3 w-3" />
                      </button>
                    </div>
                  );
                })}
              </div>
            ) : (
              <p className="text-[10px] text-slate-500">配置好常用模型后点「存为方案」，后续切换 Claude / Gemini / DeepSeek / 中转站只需点一下。</p>
            )}
          </div>

          {/* 辅助轻量模型分流（Utility / Secondary Model Routing） */}
          <div className="rounded-2xl border border-indigo-200/80 bg-indigo-50/45 p-3 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <div className="min-w-0">
                <div className="flex items-center gap-1.5 text-[11px] font-black text-indigo-800">
                  <Sparkles className="h-3.5 w-3.5 text-indigo-500 shrink-0" />
                  <span>辅助轻量模型分流（省钱提速）</span>
                </div>
                <p className="text-[9.5px] text-slate-500 mt-0.5">
                  主剧情继续用主力大模型；后台任务自动改走轻量廉价方案（如 Flash / Mini / DeepSeek）。
                </p>
              </div>
              <button
                type="button"
                aria-pressed={utilityModelConfig.enabled}
                disabled={profiles.length === 0 && !utilityModelConfig.enabled}
                onClick={() => {
                  const targetProfileId = utilityModelConfig.profileId || profiles[0]?.id || '';
                  const next = saveTavernUtilityModelConfig({
                    enabled: !utilityModelConfig.enabled,
                    profileId: targetProfileId,
                  });
                  setUtilityModelConfig(next);
                  setModelMessage(next.enabled ? '已开启辅助轻量模型分流' : '已关闭辅助轻量模型分流');
                }}
                className={`shrink-0 rounded-full px-3 py-1 text-[10px] font-black transition ${
                  utilityModelConfig.enabled
                    ? 'bg-indigo-600 text-white shadow-xs'
                    : 'bg-white text-slate-500 border border-indigo-200 hover:border-indigo-300 disabled:opacity-45'
                }`}
              >
                {utilityModelConfig.enabled ? '已开启' : '未开启'}
              </button>
            </div>

            {profiles.length > 0 ? (
              <div className="space-y-2">
                <div className="flex items-center gap-2">
                  <span className="shrink-0 text-[10px] font-bold text-slate-600">辅助方案</span>
                  <select
                    value={utilityModelConfig.profileId}
                    onChange={(e) => {
                      const nextId = e.target.value;
                      const next = saveTavernUtilityModelConfig({
                        profileId: nextId,
                        enabled: Boolean(nextId) && (utilityModelConfig.enabled || true),
                      });
                      setUtilityModelConfig(next);
                    }}
                    className="flex-1 rounded-xl border border-indigo-200 bg-white px-2.5 py-1.5 text-[10.5px] font-bold text-slate-700 outline-none focus:border-indigo-400"
                  >
                    <option value="">-- 选择连接方案库里的轻量模型 --</option>
                    {profiles.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name} ({p.model || p.protocol})
                      </option>
                    ))}
                  </select>
                </div>

                <div className="flex flex-wrap gap-1.5">
                  {([
                    ['memorySummary', '记忆摘要'],
                    ['translation', '实时翻译'],
                    ['emotionClassify', '情绪分类'],
                    ['replySuggestions', '回复灵感'],
                    ['imagePrompt', '生图提示词'],
                    ['imageCaption', '图片转述'],
                    ['objectiveCheck', '目标检测'],
                  ] as const).map(([taskKey, taskLabel]) => {
                    const checked = utilityModelConfig.tasks[taskKey];
                    return (
                      <button
                        key={taskKey}
                        type="button"
                        aria-pressed={checked}
                        onClick={() => {
                          const next = saveTavernUtilityModelConfig({
                            tasks: {
                              ...utilityModelConfig.tasks,
                              [taskKey]: !checked,
                            },
                          });
                          setUtilityModelConfig(next);
                        }}
                        className={`rounded-lg border px-2 py-1 text-[9.5px] font-bold transition ${
                          checked
                            ? 'border-indigo-300 bg-indigo-100/90 text-indigo-700'
                            : 'border-slate-200 bg-white text-slate-400 hover:border-indigo-200'
                        }`}
                      >
                        {checked ? '✓ ' : ''}{taskLabel}
                      </button>
                    );
                  })}
                </div>
              </div>
            ) : (
              <p className="text-[9.5px] text-indigo-600/80">
                请先在上方「连接方案库」保存至少 1 套轻量模型方案（如 Gemini Flash / GPT-4o-mini / DeepSeek），即可在此分流。
              </p>
            )}
          </div>

          <div className="grid grid-cols-3 gap-1.5 rounded-2xl bg-pink-50/60 p-1.5 border border-pink-100">
            {([
              ['system', '系统设置'],
              ['dzmm', 'DZMM 官方'],
              ['custom', '自定义'],
            ] as const).map(([provider, label]) => (
              <button
                key={provider}
                type="button"
                aria-pressed={config.provider === provider}
                onClick={() => setConfig((current) => current.provider === provider ? current : ({
                  ...current,
                  provider,
                  activeProfileId: undefined,
                  apiKey: '',
                  rememberApiKey: false,
                  ...(provider === 'dzmm' ? {
                    baseUrl: DZMM_CARD_CHAT_BASE_URL,
                    model: /^(nalang|x-apex)/.test(current.model) ? current.model : 'nalang-max-0826-16k',
                  } : {}),
                }))}
                className={`rounded-xl px-2 py-2 text-xs font-bold transition ${
                  config.provider === provider
                    ? 'bg-gradient-to-r from-pink-500 to-rose-500 text-white shadow-sm'
                    : 'text-slate-600 hover:text-pink-600 hover:bg-white/60'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          {config.provider === 'system' && (
            <div className="rounded-2xl border border-emerald-200 bg-emerald-50/80 p-3.5 text-xs leading-relaxed text-emerald-900">
              <span className="font-bold flex items-center gap-1.5">✨ 已启用全局系统设置</span>
              <p className="mt-1 text-[11px] text-emerald-700/90 leading-relaxed">
                酒馆将直接继承“系统设置”中的 API 地址、模型与通信凭证，无需在此重复配置。
              </p>
            </div>
          )}

          {config.provider === 'dzmm' && (
            <div className="space-y-3.5">
              <div className="rounded-2xl border border-pink-200/80 bg-gradient-to-br from-pink-50/70 via-white to-rose-50/50 p-3.5 shadow-sm">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-xs font-bold text-pink-700">
                    <Cloud className="h-4 w-4 text-pink-500" />DZMM Card Chat v2
                  </div>
                  <button
                    type="button"
                    onClick={() => openOfficialPage(DZMM_API_SETTINGS_URL)}
                    className="flex items-center gap-1 rounded-xl bg-pink-100/80 border border-pink-200 px-2.5 py-1.5 text-[10px] font-bold text-pink-700 hover:bg-pink-200/80 transition"
                  >
                    获取 Token<ExternalLink className="h-3 w-3" />
                  </button>
                </div>
                <p className="mt-1.5 text-[10.5px] leading-relaxed text-slate-600">
                  角色设定、场景、历史消息与世界书均以 Card Chat 原生格式传输；硬件输出依然由本地安全矩阵独家管控。
                </p>
              </div>

              <div>
                <label htmlFor="dzmm-api-token" className="text-xs font-semibold text-slate-700">DZMM API Token</label>
                <input
                  id="dzmm-api-token"
                  type="password"
                  autoComplete="off"
                  value={config.apiKey}
                  onChange={(event) => setConfig({ ...config, apiKey: event.target.value })}
                  placeholder="从 DZMM 官网 API 页面复制"
                  className="mt-1 w-full rounded-xl border border-pink-100 bg-pink-50/20 px-3 py-2 text-xs text-slate-800 placeholder-slate-400 outline-none focus:border-pink-400 focus:bg-white focus:ring-2 focus:ring-pink-200/50 transition"
                />
              </div>

              <div>
                <label htmlFor="dzmm-user-name" className="text-xs font-semibold text-slate-700">酒馆昵称</label>
                <input
                  id="dzmm-user-name"
                  value={config.userName}
                  onChange={(event) => setConfig({ ...config, userName: event.target.value })}
                  maxLength={40}
                  className="mt-1 w-full rounded-xl border border-pink-100 bg-pink-50/20 px-3 py-2 text-xs text-slate-800 placeholder-slate-400 outline-none focus:border-pink-400 focus:bg-white focus:ring-2 focus:ring-pink-200/50 transition"
                />
              </div>

              <div>
                <div className="flex items-center justify-between">
                  <label htmlFor="dzmm-model" className="text-xs font-semibold text-slate-700">官方模型</label>
                  <button
                    type="button"
                    onClick={() => void refreshOfficialModels()}
                    disabled={modelsLoading}
                    className="flex items-center gap-1 text-[10px] font-bold text-pink-600 hover:text-pink-700 disabled:opacity-50 transition"
                  >
                    <RefreshCw className={`h-3 w-3 ${modelsLoading ? 'animate-spin' : ''}`} />同步列表
                  </button>
                </div>
                {officialModels.length > 0 ? (
                  <select
                    id="dzmm-model"
                    value={config.model}
                    onChange={(event) => setConfig({ ...config, model: event.target.value })}
                    className="mt-1 w-full rounded-xl border border-pink-100 bg-pink-50/20 px-3 py-2 text-xs text-slate-800 outline-none focus:border-pink-400 focus:bg-white focus:ring-2 focus:ring-pink-200/50 transition"
                  >
                    {officialModels.map((model) => <option key={model} value={model}>{model}</option>)}
                  </select>
                ) : (
                  <input
                    id="dzmm-model"
                    value={config.model}
                    onChange={(event) => setConfig({ ...config, model: event.target.value })}
                    className="mt-1 w-full rounded-xl border border-pink-100 bg-pink-50/20 px-3 py-2 font-mono text-xs text-slate-800 outline-none focus:border-pink-400 focus:bg-white focus:ring-2 focus:ring-pink-200/50 transition"
                  />
                )}
                {modelMessage && <p className="mt-1 text-[10px] text-pink-600">{modelMessage}</p>}
              </div>

              <label className="flex items-start gap-2.5 rounded-2xl border border-amber-200 bg-amber-50/70 p-3 text-[10.5px] leading-relaxed text-amber-800 cursor-pointer">
                <input
                  type="checkbox"
                  checked={config.rememberApiKey}
                  onChange={(event) => setConfig({ ...config, rememberApiKey: event.target.checked })}
                  className="mt-0.5 h-4 w-4 rounded border-amber-300 bg-white accent-pink-500"
                />
                <span><strong>在此设备记住 Token</strong>（默认关闭）。建议仅在完全信任的个人受控设备上启用。</span>
              </label>
            </div>
          )}

          {config.provider === 'custom' && (
            <div className="space-y-3.5">
              <div>
                <span className="text-xs font-semibold text-slate-700">API 协议类型</span>
                <div className="mt-1 grid grid-cols-2 sm:grid-cols-4 gap-1.5 rounded-xl border border-pink-100 bg-pink-50/40 p-1">
                  {([
                    ['openai', 'OpenAI 兼容', 'https://api.openai.com/v1'],
                    ['anthropic', 'Claude 原生', 'https://api.anthropic.com/v1'],
                    ['gemini', 'Gemini 原生', 'https://generativelanguage.googleapis.com/v1beta'],
                    ['text_completion', '文本补全/Kobold', 'http://127.0.0.1:5001'],
                  ] as Array<[TavernApiProtocol, string, string]>).map(([proto, label, defaultUrl]) => {
                    const active = (config.protocol || 'openai') === proto;
                    return (
                      <button
                        key={proto}
                        type="button"
                        aria-pressed={active}
                        onClick={() => setConfig((current) => {
                          const prevProto = current.protocol || 'openai';
                          if (prevProto === proto) return current;
                          const isDefaultUrl = !current.baseUrl.trim()
                            || current.baseUrl.includes('siliconflow.cn')
                            || current.baseUrl.includes('openai.com')
                            || current.baseUrl.includes('anthropic.com')
                            || current.baseUrl.includes('generativelanguage.googleapis.com')
                            || current.baseUrl.includes('127.0.0.1:5001');
                          const next: TavernModelConfig = {
                            ...current,
                            protocol: proto,
                            baseUrl: isDefaultUrl ? defaultUrl : current.baseUrl,
                            enablePromptCache: proto === 'anthropic' ? (current.enablePromptCache ?? true) : current.enablePromptCache,
                          };
                          const sameScope = getTavernCredentialScope(current) === getTavernCredentialScope(next);
                          return sameScope ? next : { ...next, apiKey: '', rememberApiKey: false };
                        })}
                        className={`rounded-lg px-2 py-1.5 text-[10.5px] font-bold transition ${
                          active
                            ? 'bg-pink-500 text-white shadow-xs'
                            : 'text-slate-600 hover:bg-white/80 hover:text-pink-600'
                        }`}
                      >
                        {label}
                      </button>
                    );
                  })}
                </div>
              </div>
              <div>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <label htmlFor="tavern-api-key" className="text-xs font-semibold text-slate-700">API Key（支持多 Key 轮询池）</label>
                  <div className="flex items-center gap-1.5">
                    {parseApiKeyPool(config.apiKey).length > 1 && (
                      <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-[9.5px] font-black text-emerald-700">
                        已启用 {parseApiKeyPool(config.apiKey).length} 把 Key 轮询防 429
                      </span>
                    )}
                    <button
                      type="button"
                      data-testid="api-key-mask-toggle"
                      onClick={() => setShowApiKeyPlaintext((v) => !v)}
                      className="rounded-lg border border-pink-200 bg-white px-2 py-0.5 text-[9.5px] font-bold text-slate-600 hover:bg-pink-50"
                    >
                      {showApiKeyPlaintext ? '🙈 隐藏明文' : '👁 显示明文'}
                    </button>
                  </div>
                </div>
                {showApiKeyPlaintext || parseApiKeyPool(config.apiKey).length > 1 ? (
                  <textarea
                    id="tavern-api-key"
                    rows={parseApiKeyPool(config.apiKey).length > 1 ? 3 : 1}
                    autoComplete="off"
                    value={config.apiKey}
                    onChange={(event) => setConfig({ ...config, apiKey: event.target.value })}
                    placeholder="sk-...（可填多把 Key，用逗号或换行分隔，遇 429/限流自动切换）"
                    style={!showApiKeyPlaintext ? ({ WebkitTextSecurity: 'disc' } as React.CSSProperties) : undefined}
                    className="mt-1 w-full resize-y rounded-xl border border-pink-100 bg-pink-50/20 px-3 py-2 font-mono text-xs text-slate-800 placeholder-slate-400 outline-none focus:border-pink-400 focus:bg-white focus:ring-2 focus:ring-pink-200/50 transition"
                  />
                ) : (
                  <input
                    id="tavern-api-key"
                    type="password"
                    autoComplete="off"
                    value={config.apiKey}
                    onChange={(event) => setConfig({ ...config, apiKey: event.target.value })}
                    placeholder="sk-...（如需多 Key 轮询，可点右上角显示明文后换行粘贴）"
                    className="mt-1 w-full rounded-xl border border-pink-100 bg-pink-50/20 px-3 py-2 font-mono text-xs text-slate-800 placeholder-slate-400 outline-none focus:border-pink-400 focus:bg-white focus:ring-2 focus:ring-pink-200/50 transition"
                  />
                )}
                {(() => {
                  void keyPoolStatusTick;
                  const poolId = `primary:${config.baseUrl || config.provider}:${config.model}`;
                  const statuses = inspectApiKeyPoolStatus(poolId, config.apiKey);
                  if (statuses.length === 0) return null;
                  const anyCooling = statuses.some((s) => s.coolingDown);
                  return (
                    <div data-testid="api-key-pool-status" className="mt-1.5 flex flex-wrap items-center gap-1.5">
                      {statuses.slice(0, 8).map((s) => (
                        <span
                          key={`${s.index}_${s.masked}`}
                          className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 font-mono text-[9px] font-bold ${
                            s.coolingDown
                              ? 'border-amber-300 bg-amber-50 text-amber-800'
                              : 'border-emerald-200 bg-emerald-50/80 text-emerald-700'
                          }`}
                        >
                          <span>#{s.index + 1} {s.masked}</span>
                          <span>{s.coolingDown ? `⏳ ${s.remainingSec}s` : '✓'}</span>
                        </span>
                      ))}
                      {statuses.length > 8 && (
                        <span className="text-[9px] font-bold text-slate-400">+{statuses.length - 8} 把</span>
                      )}
                      {anyCooling && (
                        <button
                          type="button"
                          data-testid="api-key-pool-reset-btn"
                          onClick={() => {
                            resetApiKeyPoolState();
                            setKeyPoolStatusTick((t) => t + 1);
                            setModelMessage('已重置全部 API Key 池冷却状态');
                          }}
                          className="rounded-full border border-amber-300 bg-white px-2 py-0.5 text-[9px] font-black text-amber-800 hover:bg-amber-50"
                        >
                          重置冷却
                        </button>
                      )}
                    </div>
                  );
                })()}
              </div>
              {profiles.length > 0 && (
                <div>
                  <label htmlFor="tavern-fallback-profile" className="text-xs font-semibold text-slate-700">
                    备选兜底方案（Failover 自动容灾）
                  </label>
                  <select
                    id="tavern-fallback-profile"
                    value={config.fallbackProfileId || ''}
                    onChange={(event) => setConfig({ ...config, fallbackProfileId: event.target.value || undefined })}
                    className="mt-1 w-full rounded-xl border border-pink-100 bg-pink-50/20 px-3 py-2 text-xs text-slate-800 outline-none focus:border-pink-400 focus:bg-white"
                  >
                    <option value="">不启用兜底（主力通道报错即停）</option>
                    {profiles.some((p) => p.id === config.fallbackProfileId && p.provider === 'dzmm') && (
                      <option value={config.fallbackProfileId} disabled>DZMM 不支持作为备选，请重新选择</option>
                    )}
                    {profiles
                      .filter((p) => p.id !== config.activeProfileId && p.provider !== 'dzmm')
                      .map((p) => (
                        <option key={p.id} value={p.id}>
                          备选：{p.name} ({p.model || p.protocol})
                        </option>
                      ))}
                  </select>
                  <p className="mt-1 text-[9.5px] text-slate-500">
                    主力通道全部 Key 遭遇 429 限流、502/503 或网络超时时，自动无缝切换至该备选方案继续生成。
                  </p>
                </div>
              )}
              <div>
                <label htmlFor="tavern-base-url" className="text-xs font-semibold text-slate-700">兼容 API Base URL</label>
                <input
                  id="tavern-base-url"
                  value={config.baseUrl}
                  onChange={(event) => setConfig((current) => {
                    const next = { ...current, baseUrl: event.target.value };
                    const sameScope = getTavernCredentialScope(current) === getTavernCredentialScope(next);
                    if (!sameScope && current.apiKey.trim()) {
                      setModelMessage('检测到 API 域名变更，为防止密钥泄露已自动清空旧 Key，请重新填写');
                    }
                    return sameScope
                      ? next
                      : { ...next, apiKey: '', rememberApiKey: false };
                  })}
                  placeholder="https://api.openai.com/v1"
                  className="mt-1 w-full rounded-xl border border-pink-100 bg-pink-50/20 px-3 py-2 font-mono text-xs text-slate-800 placeholder-slate-400 outline-none focus:border-pink-400 focus:bg-white focus:ring-2 focus:ring-pink-200/50 transition"
                />
                <div className="mt-1.5 flex flex-wrap items-center gap-1" data-testid="st-provider-quick-endpoints">
                  <span className="text-[9.5px] font-bold text-slate-400">快捷节点:</span>
                  {([
                    ['OpenRouter', 'openai', 'https://openrouter.ai/api/v1', 'anthropic/claude-sonnet-4.6'],
                    ['DeepSeek', 'openai', 'https://api.deepseek.com/v1', 'deepseek-chat'],
                    ['硅基(国内)', 'openai', 'https://api.siliconflow.cn/v1', 'deepseek-ai/DeepSeek-V3.2'],
                    ['硅基(国际)', 'openai', 'https://api.siliconflow.com/v1', 'deepseek-ai/DeepSeek-V3.2'],
                    ['MiniMax', 'openai', 'https://api.minimax.chat/v1', 'MiniMax-M1'],
                    ['智谱 GLM', 'openai', 'https://open.bigmodel.cn/api/paas/v4', 'glm-4.5'],
                    ['Claude 原生', 'anthropic', 'https://api.anthropic.com/v1', 'claude-sonnet-4-6'],
                    ['Gemini 原生', 'gemini', 'https://generativelanguage.googleapis.com/v1beta', 'gemini-2.5-pro'],
                  ] as Array<[string, TavernApiProtocol, string, string]>).map(([label, proto, url, recModel]) => (
                    <button
                      key={label}
                      type="button"
                      onClick={() => setConfig((current) => {
                        const next: TavernModelConfig = {
                          ...current,
                          protocol: proto,
                          baseUrl: url,
                          model: recModel,
                          enablePromptCache: proto === 'anthropic' ? (current.enablePromptCache ?? true) : current.enablePromptCache,
                        };
                        const sameScope = getTavernCredentialScope(current) === getTavernCredentialScope(next);
                        if (!sameScope && current.apiKey.trim()) {
                          setModelMessage('已切换厂商节点，为防止密钥跨域名泄露已清空旧 Key');
                        }
                        return sameScope ? next : { ...next, apiKey: '', rememberApiKey: false };
                      })}
                      className={`rounded-lg border px-1.5 py-0.5 text-[9px] font-bold transition ${
                        config.baseUrl.trim() === url
                          ? 'border-pink-400 bg-pink-50 text-pink-700'
                          : 'border-slate-200 bg-white text-slate-600 hover:border-pink-200 hover:text-pink-600'
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>
              <div>
                <div className="flex items-center justify-between gap-2">
                  <label htmlFor="tavern-model" className="text-xs font-semibold text-slate-700">模型 ID</label>
                  {config.model.trim() && (
                    <button
                      type="button"
                      onClick={() => setCustomModels(upsertCustomModelBookmark(config.model.trim()))}
                      className="rounded-lg border border-amber-200 bg-amber-50 px-2 py-0.5 text-[9.5px] font-bold text-amber-800 hover:bg-amber-100"
                    >
                      ⭐ 收藏当前模型 ID
                    </button>
                  )}
                </div>
                <input
                  id="tavern-model"
                  value={config.model}
                  onChange={(event) => setConfig({ ...config, model: event.target.value })}
                  placeholder="gpt-4o, claude-3-5-sonnet, deepseek-chat..."
                  className="mt-1 w-full rounded-xl border border-pink-100 bg-pink-50/20 px-3 py-2 font-mono text-xs text-slate-800 placeholder-slate-400 outline-none focus:border-pink-400 focus:bg-white focus:ring-2 focus:ring-pink-200/50 transition"
                />
                {customModels.length > 0 && (
                  <div className="mt-1.5 flex flex-wrap items-center gap-1">
                    <span className="text-[9px] font-bold text-amber-700">⭐ 常用模型：</span>
                    {customModels.map((bm) => (
                      <span
                        key={bm.id}
                        className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 font-mono text-[9.5px] font-bold transition ${
                          config.model === bm.id
                            ? 'border-pink-400 bg-pink-500 text-white'
                            : 'border-amber-200 bg-amber-50/70 text-slate-700 hover:bg-amber-100'
                        }`}
                      >
                        <button
                          type="button"
                          onClick={() => setConfig({ ...config, model: bm.id })}
                          className="max-w-[160px] truncate"
                          title={`一键填入模型：${bm.id}`}
                        >
                          {bm.label || bm.id}
                        </button>
                        <button
                          type="button"
                          onClick={() => setCustomModels(removeCustomModelBookmark(bm.id))}
                          aria-label={`移除书签 ${bm.id}`}
                          className="opacity-65 hover:opacity-100"
                        >
                          ×
                        </button>
                      </span>
                    ))}
                  </div>
                )}
                <p className="mt-1 text-[9px] leading-4 text-slate-500">获取失败时不会清空这里。列表只说明目录里有这些 ID。</p>
                <div className="mt-2">
                  <ModelCatalogPicker
                    baseUrl={config.baseUrl}
                    apiKey={parseApiKeyPool(config.apiKey)[0] || config.apiKey}
                    protocol={config.protocol === 'anthropic' || config.protocol === 'gemini' ? config.protocol : 'openai'}
                    customHeaders={config.customHeaders}
                    onSelect={(modelId) => setConfig((current) => ({ ...current, model: modelId }))}
                  />
                </div>
              </div>
              <label className="flex items-center gap-2 text-[11px] text-slate-600 cursor-pointer">
                <input
                  type="checkbox"
                  checked={config.rememberApiKey}
                  onChange={(event) => setConfig({ ...config, rememberApiKey: event.target.checked })}
                  className="h-3.5 w-3.5 rounded border-pink-200 bg-white accent-pink-500"
                />
                在此设备记住 API Key
              </label>

              {/* 推理预算 / 提示词缓存 / 扩展采样 / 自定义 Body */}
              <div className="rounded-2xl border border-pink-100/90 bg-pink-50/20 overflow-hidden">
                <button
                  type="button"
                  onClick={() => setShowAdvancedApi((v) => !v)}
                  className="flex w-full items-center justify-between px-3.5 py-2.5 text-[11px] font-bold text-slate-700 hover:bg-pink-50/50 transition"
                >
                  <span>⚙️ 推理控制、提示词缓存与高级参数</span>
                  {showAdvancedApi ? <ChevronUp className="h-3.5 w-3.5 text-slate-400" /> : <ChevronDown className="h-3.5 w-3.5 text-slate-400" />}
                </button>
                {showAdvancedApi && (
                  <div className="space-y-3 border-t border-pink-100/80 p-3.5 bg-white/80">
                    {((config.protocol || 'openai') === 'anthropic' || (config.protocol || 'openai') === 'openai') && (
                      <div className="space-y-2 rounded-xl border border-emerald-200 bg-emerald-50/70 p-2.5 text-[10.5px] text-emerald-900">
                        <label className="flex items-start gap-2 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={config.enablePromptCache === true}
                            onChange={(event) => setConfig({ ...config, enablePromptCache: event.target.checked })}
                            className="mt-0.5 h-3.5 w-3.5 accent-emerald-600"
                          />
                          <span>
                            <strong>
                              {(config.protocol || 'openai') === 'anthropic'
                                ? '启用 Claude Prompt Caching（双断点滚动缓存）'
                                : '启用 Prompt Caching（OpenRouter Claude 滚动缓存 / OpenAI 24h 长效缓存）'}
                            </strong>
                            ：自动缓存系统设定与历史前缀，长对话最高节省 70%~90% 输入费用并加速首字响应。
                          </span>
                        </label>
                        {config.enablePromptCache === true && (
                          <div className="flex flex-wrap items-center gap-2 pl-5 text-[10px]">
                            <span className="font-bold text-emerald-800">缓存保活 TTL：</span>
                            {(['5m', '1h'] as const).map((ttl) => (
                              <button
                                key={ttl}
                                type="button"
                                onClick={() => setConfig({ ...config, promptCacheTtl: ttl })}
                                className={`rounded-lg px-2 py-0.5 font-bold transition ${
                                  (config.promptCacheTtl || '5m') === ttl
                                    ? 'bg-emerald-600 text-white shadow-xs'
                                    : 'bg-white text-emerald-700 border border-emerald-200'
                                }`}
                              >
                                {ttl === '1h'
                                  ? ((config.protocol || 'openai') === 'openai' ? '长效保活（Claude 1h / OpenAI 24h）' : '1 小时（长停顿 RP 推荐）')
                                  : '5 分钟（默认）'}
                              </button>
                            ))}
                            <label className="ml-auto inline-flex items-center gap-1 text-[9.5px] font-bold text-emerald-800">
                              <span>滚动深度</span>
                              <input
                                type="number"
                                min={0}
                                max={10}
                                value={config.cachingAtDepth ?? 2}
                                onChange={(e) => {
                                  const raw = e.target.value;
                                  setConfig({ ...config, cachingAtDepth: raw === '' ? undefined : Math.min(10, Math.max(0, Math.round(Number(raw) || 0))) });
                                }}
                                title="ST cachingAtDepth：第 2 个滚动缓存断点所在对话深度（默认 2，0=仅缓存末条）"
                                className="w-11 rounded-lg border border-emerald-200 bg-white px-1.5 py-0.5 text-center font-mono text-[10px] text-emerald-900"
                              />
                            </label>
                          </div>
                        )}
                      </div>
                    )}

                    <div className="space-y-2 rounded-xl border border-indigo-200 bg-indigo-50/50 p-2.5">
                      <span className="block text-[10px] font-black text-indigo-800">ST 1.19 渠道进阶能力</span>
                      <label className="flex items-start gap-2 text-[10.5px] text-indigo-900 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={config.enableWebSearch === true}
                          onChange={(event) => setConfig({ ...config, enableWebSearch: event.target.checked || undefined })}
                          className="mt-0.5 h-3.5 w-3.5 accent-indigo-600"
                        />
                        <span><strong>原生联网搜索 (Web Search)</strong>：Gemini 自动启用 Google Search 引用、Claude 挂载 web_search、OpenRouter 挂载 web 插件。</span>
                      </label>
                      <label className="flex items-start gap-2 text-[10.5px] text-indigo-900 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={config.enableToolCalling === true && config.protocol !== 'text_completion'}
                          disabled={config.protocol === 'text_completion'}
                          onChange={(event) => setConfig({ ...config, enableToolCalling: event.target.checked || undefined })}
                          className="mt-0.5 h-3.5 w-3.5 accent-indigo-600"
                        />
                        <span><strong>酒馆原生 Tool Calling</strong>{config.protocol === 'text_completion' ? '（文本补全不支持）' : ''}：允许模型在回复前主动掷骰、读写剧情变量或检索世界书/资料库（纯文本安全隔离，不触碰硬件）。</span>
                      </label>
                      {config.enableToolCalling === true && config.protocol !== 'text_completion' && (
                        <div className="flex flex-wrap items-center gap-2 pl-5 text-[10px] text-indigo-900">
                          <span className="font-bold">最大工具递归轮次 (ST 1.18):</span>
                          <input
                            type="range"
                            min={1}
                            max={10}
                            step={1}
                            value={config.toolRecursionLimit ?? 5}
                            onChange={(event) => setConfig({ ...config, toolRecursionLimit: Number(event.target.value) })}
                            className="w-24 accent-indigo-600"
                          />
                          <span className="rounded bg-indigo-100 px-1.5 py-0.5 font-mono font-black text-indigo-800">
                            {config.toolRecursionLimit ?? 5} 轮
                          </span>
                        </div>
                      )}
                      {((config.protocol || 'openai') === 'openai' || config.protocol === 'text_completion') && (
                        <label className="flex items-start gap-2 text-[10.5px] text-indigo-900 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={config.enableLogprobs === true}
                            onChange={(event) => setConfig({ ...config, enableLogprobs: event.target.checked || undefined })}
                            className="mt-0.5 h-3.5 w-3.5 accent-indigo-600"
                          />
                          <span><strong>请求逐词 Logprobs 概率</strong>：OpenAI 兼容接口返回候选词概率，可在历史回复菜单查看 Token 概率热力图（不支持时自动降级）。</span>
                        </label>
                      )}
                      {(config.protocol || 'openai') === 'openai' && (
                        <div className="mt-1 grid grid-cols-1 gap-2 border-t border-indigo-200/70 pt-2 sm:grid-cols-2">
                          <label className="block text-[10px] font-bold text-indigo-900">
                            OpenRouter Middle-Out 压缩
                            <select
                              value={config.openRouterMiddleOut || 'auto'}
                              onChange={(event) => setConfig({ ...config, openRouterMiddleOut: event.target.value as 'auto' | 'on' | 'off' })}
                              className="mt-1 w-full rounded-lg border border-indigo-200 bg-white px-2 py-1 text-[10.5px] font-semibold text-slate-800"
                            >
                              <option value="auto">自动（默认）</option>
                              <option value="on">强制开启 middle-out（防超长 400）</option>
                              <option value="off">明确关闭 (transforms: [])</option>
                            </select>
                          </label>
                          <label className="block text-[10px] font-bold text-indigo-900">
                            OpenRouter 首选供应商顺序 (order)
                            <input
                              type="text"
                              value={openRouterProvidersText}
                              onChange={(event) => {
                                const raw = event.target.value;
                                setOpenRouterProvidersText(raw);
                                const list = raw.split(/[,，]+/).map((s) => s.trim()).filter(Boolean);
                                setConfig((prev) => ({ ...prev, openRouterProviders: list.length > 0 ? list : undefined }));
                              }}
                              onBlur={() => setOpenRouterProvidersText((config.openRouterProviders || []).join(', '))}
                              placeholder="例如：Anthropic, Google"
                              className="mt-1 w-full rounded-lg border border-indigo-200 bg-white px-2 py-1 text-[10.5px] text-slate-800"
                            />
                          </label>
                          <label className="block text-[10px] font-bold text-indigo-900">
                            OpenRouter 屏蔽供应商黑名单 (ignore)
                            <DelimitedListInput
                              values={config.openRouterIgnoreProviders}
                              splitRegex={/[,，]+/}
                              maxItems={16}
                              maxItemLength={48}
                              onChangeValues={(list) => setConfig((prev) => ({ ...prev, openRouterIgnoreProviders: list.length > 0 ? list : undefined }))}
                              placeholder="例如：Azure, Novita"
                              className="mt-1 w-full rounded-lg border border-indigo-200 bg-white px-2 py-1 text-[10.5px] text-slate-800"
                            />
                          </label>
                          <label className="block text-[10px] font-bold text-indigo-900">
                            OpenRouter 量化精度筛选 (quantizations)
                            <input
                              type="text"
                              value={openRouterQuantizationsText}
                              onChange={(event) => {
                                const raw = event.target.value;
                                setOpenRouterQuantizationsText(raw);
                                const list = raw
                                  .split(/[,，\s]+/)
                                  .map((s) => s.trim().toLowerCase())
                                  .filter((s) => /^[a-z0-9_-]{2,16}$/.test(s))
                                  .slice(0, 8);
                                setConfig((prev) => ({ ...prev, openRouterQuantizations: list.length > 0 ? list : undefined }));
                              }}
                              onBlur={() => setOpenRouterQuantizationsText((config.openRouterQuantizations || []).join(', '))}
                              placeholder="例如：fp8, bf16, fp16"
                              className="mt-1 w-full rounded-lg border border-indigo-200 bg-white px-2 py-1 text-[10.5px] font-mono text-slate-800"
                            />
                          </label>
                          <label className="flex items-center gap-1.5 text-[10px] font-bold text-indigo-900 cursor-pointer pt-3">
                            <input
                              type="checkbox"
                              checked={config.openRouterAllowFallbacks !== false}
                              onChange={(event) => setConfig({
                                ...config,
                                openRouterAllowFallbacks: event.target.checked ? undefined : false,
                              })}
                              className="h-3.5 w-3.5 rounded accent-indigo-600"
                            />
                            首选供应商不可用时允许自动回退 (allow_fallbacks)
                          </label>
                        </div>
                      )}
                    </div>

                    <div className="grid grid-cols-2 gap-2.5">
                      <div>
                        <label className="text-[10.5px] font-bold text-slate-700">思考强度 (reasoning_effort)</label>
                        <select
                          value={config.reasoningEffort || ''}
                          onChange={(event) => setConfig({ ...config, reasoningEffort: (event.target.value || undefined) as TavernReasoningEffort | undefined })}
                          className="mt-1 w-full rounded-xl border border-pink-100 bg-white px-2.5 py-1.5 text-[11px] text-slate-800 outline-none focus:border-pink-400"
                        >
                          <option value="">默认（模型自定）</option>
                          <option value="none">关闭 (none)</option>
                          <option value="minimal">极简 (minimal)</option>
                          <option value="low">低 (low)</option>
                          <option value="medium">中 (medium)</option>
                          <option value="high">高 (high)</option>
                          <option value="xhigh">极高 (xhigh)</option>
                          <option value="max">极限 (max · Claude/Opus)</option>
                        </select>
                      </div>
                      <div>
                        <label className="text-[10.5px] font-bold text-slate-700">思考 Token 预算 (Claude/Gemini)</label>
                        <input
                          type="number"
                          min={0}
                          max={32768}
                          step={512}
                          value={config.thinkingBudget ?? ''}
                          onChange={(event) => setConfig({ ...config, thinkingBudget: event.target.value ? Number(event.target.value) : undefined })}
                          placeholder="留空默认，如 4096"
                          className="mt-1 w-full rounded-xl border border-pink-100 bg-white px-2.5 py-1.5 font-mono text-[11px] text-slate-800 outline-none focus:border-pink-400"
                        />
                      </div>
                    </div>

                    <div className="grid grid-cols-2 gap-2.5">
                      <div>
                        <label className="text-[10.5px] font-bold text-slate-700">回复详略度 (verbosity · GPT-5)</label>
                        <select
                          value={config.verbosity || 'auto'}
                          onChange={(event) => setConfig({ ...config, verbosity: event.target.value === 'auto' ? undefined : event.target.value as TavernModelConfig['verbosity'] })}
                          className="mt-1 w-full rounded-xl border border-pink-100 bg-white px-2.5 py-1.5 text-[11px] text-slate-800 outline-none focus:border-pink-400"
                        >
                          <option value="auto">默认 (auto)</option>
                          <option value="low">精简 (low)</option>
                          <option value="medium">适中 (medium)</option>
                          <option value="high">详尽 (high)</option>
                        </select>
                      </div>
                      <div>
                        <label className="text-[10.5px] font-bold text-slate-700">发图识图分辨率 (省 Token)</label>
                        <select
                          value={config.requestImageResolution || 'auto'}
                          onChange={(event) => setConfig({ ...config, requestImageResolution: event.target.value === 'auto' ? undefined : event.target.value as TavernModelConfig['requestImageResolution'] })}
                          className="mt-1 w-full rounded-xl border border-pink-100 bg-white px-2.5 py-1.5 text-[11px] text-slate-800 outline-none focus:border-pink-400"
                        >
                          <option value="auto">自动 (auto)</option>
                          <option value="low">省流低清 (~85 tok/图)</option>
                          <option value="high">高清细节 (high)</option>
                        </select>
                      </div>
                    </div>

                    <div className="grid grid-cols-4 gap-2">
                      <div>
                        <label className="text-[10px] font-bold text-slate-600">Top-K</label>
                        <input
                          type="number"
                          min={1}
                          max={500}
                          value={config.topK ?? ''}
                          onChange={(event) => setConfig({ ...config, topK: event.target.value ? Number(event.target.value) : undefined })}
                          placeholder="默认"
                          className="mt-1 w-full rounded-xl border border-pink-100 bg-white px-2 py-1.5 font-mono text-[11px] text-slate-800 outline-none focus:border-pink-400"
                        />
                      </div>
                      <div>
                        <label className="text-[10px] font-bold text-slate-600">Min-P</label>
                        <input
                          type="number"
                          min={0}
                          max={1}
                          step={0.01}
                          value={config.minP ?? ''}
                          onChange={(event) => setConfig({ ...config, minP: event.target.value ? Number(event.target.value) : undefined })}
                          placeholder="0.05"
                          className="mt-1 w-full rounded-xl border border-pink-100 bg-white px-2 py-1.5 font-mono text-[11px] text-slate-800 outline-none focus:border-pink-400"
                        />
                      </div>
                      <div>
                        <label className="text-[10px] font-bold text-slate-600">重复惩罚</label>
                        <input
                          type="number"
                          min={0.5}
                          max={2}
                          step={0.05}
                          value={config.repetitionPenalty ?? ''}
                          onChange={(event) => setConfig({ ...config, repetitionPenalty: event.target.value ? Number(event.target.value) : undefined })}
                          placeholder="1.05"
                          className="mt-1 w-full rounded-xl border border-pink-100 bg-white px-2 py-1.5 font-mono text-[11px] text-slate-800 outline-none focus:border-pink-400"
                        />
                      </div>
                      <div>
                        <label className="text-[10px] font-bold text-slate-600">Seed</label>
                        <input
                          type="number"
                          min={0}
                          max={2147483647}
                          step={1}
                          value={config.seed ?? ''}
                          onChange={(event) => setConfig({ ...config, seed: event.target.value !== '' ? Number(event.target.value) : undefined })}
                          placeholder="随机"
                          className="mt-1 w-full rounded-xl border border-pink-100 bg-white px-2 py-1.5 font-mono text-[11px] text-slate-800 outline-none focus:border-pink-400"
                        />
                      </div>
                    </div>

                    {((config.protocol || 'openai') === 'openai' || config.protocol === 'text_completion') && (
                      <div className="grid grid-cols-1 gap-2.5">
                        <div>
                          <label className="text-[10.5px] font-bold text-slate-700">Text Completion / Instruct 模板（本地模型可选）</label>
                          <select
                            value={config.instructTemplate || 'off'}
                            onChange={(event) => setConfig({
                              ...config,
                              instructTemplate: (event.target.value === 'off' ? undefined : event.target.value) as TavernInstructTemplate | undefined,
                            })}
                            className="mt-1 w-full rounded-xl border border-pink-100 bg-white px-2.5 py-1.5 text-[11px] text-slate-800 outline-none focus:border-pink-400"
                          >
                            {(Object.keys(INSTRUCT_TEMPLATE_META) as InstructTemplateId[]).map((tplId) => (
                              <option key={tplId} value={tplId}>
                                {INSTRUCT_TEMPLATE_META[tplId].label}
                              </option>
                            ))}
                          </select>
                          <p className="mt-1 text-[9.5px] text-slate-500">
                            {INSTRUCT_TEMPLATE_META[(config.instructTemplate || 'off') as InstructTemplateId]?.hint}
                          </p>
                        </div>

                        <div className="space-y-1.5">
                          <label className="text-[10.5px] font-bold text-slate-700">Logit Bias 词元权重（ST 1.19 logit-bias.js，压制口癖 / 强化特定 Token ID）</label>
                          {(() => {
                            let parsedEntries: Array<[string, number]> = [];
                            try {
                              const parsed = logitBiasText.trim() ? JSON.parse(logitBiasText) : {};
                              if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
                                parsedEntries = Object.entries(parsed)
                                  .filter(([, v]) => Number.isFinite(Number(v)))
                                  .map(([k, v]) => [k, Math.max(-100, Math.min(100, Number(v)))]);
                              }
                            } catch {
                              parsedEntries = [];
                            }
                            const activeMap: Record<string, number> = {};
                            for (const [k, v] of parsedEntries) activeMap[k] = v;
                            const visualEntries = buildLogitBiasEntries(activeMap, logitBiasMeta);
                            const commitVisualEntries = (nextEntries: typeof visualEntries) => {
                              const compiled = compileLogitBiasEntries(nextEntries);
                              const savedMeta = saveLogitBiasMetaMap(compiled.metaMap);
                              setLogitBiasMeta(savedMeta);
                              setLogitBiasText(compiled.activeMap ? JSON.stringify(compiled.activeMap) : '');
                              setLogitBiasError(null);
                            };
                            return (
                              <>
                                <div className="flex flex-wrap items-center gap-1">
                                  <span className="text-[9px] font-bold text-slate-500">内置预设：</span>
                                  {TAVERN_LOGIT_BIAS_PRESETS.map((preset) => (
                                    <button
                                      key={preset.id}
                                      type="button"
                                      title={preset.description}
                                      onClick={() => commitVisualEntries(applyLogitBiasPreset(visualEntries, preset.id))}
                                      className="rounded-lg border border-violet-200 bg-violet-50 px-2 py-0.5 text-[9px] font-bold text-violet-700 hover:bg-violet-100 transition"
                                    >
                                      + {preset.name}
                                    </button>
                                  ))}
                                </div>
                                <div className="space-y-1 rounded-xl border border-violet-100 bg-violet-50/40 p-2">
                                  <div className="flex flex-wrap items-center gap-1.5">
                                    <input
                                      type="text"
                                      value={customBiasPresetName}
                                      onChange={(e) => setCustomBiasPresetName(e.target.value.slice(0, 40))}
                                      placeholder="把当前偏置列表另存为命名方案…"
                                      className="min-w-[140px] flex-1 rounded-lg border border-violet-200 bg-white px-2 py-1 text-[9.5px] text-slate-800 outline-none focus:border-violet-400"
                                    />
                                    <button
                                      type="button"
                                      disabled={!customBiasPresetName.trim() || visualEntries.filter((e) => e.enabled).length === 0}
                                      onClick={() => {
                                        const next = upsertCustomLogitBiasPreset(customBiasPresets, customBiasPresetName, visualEntries);
                                        setCustomBiasPresets(next);
                                        setCustomBiasPresetName('');
                                      }}
                                      className="rounded-lg bg-violet-600 px-2.5 py-1 text-[9.5px] font-bold text-white disabled:opacity-40"
                                    >
                                      保存方案
                                    </button>
                                    {customBiasPresets.length > 0 && (
                                      <button
                                        type="button"
                                        onClick={() => {
                                          if (typeof navigator !== 'undefined' && navigator.clipboard) {
                                            void navigator.clipboard.writeText(exportLogitBiasPresetsJson(customBiasPresets));
                                          }
                                        }}
                                        className="rounded-lg border border-violet-200 bg-white px-2 py-1 text-[9.5px] font-bold text-violet-700 hover:bg-violet-50"
                                      >
                                        复制 JSON
                                      </button>
                                    )}
                                    <button
                                      type="button"
                                      onClick={() => {
                                        const raw = typeof window !== 'undefined' ? window.prompt('粘贴词元偏置方案 JSON：') : null;
                                        if (!raw) return;
                                        const res = importLogitBiasPresetsJson(customBiasPresets, raw);
                                        if (res.ok) setCustomBiasPresets(res.presets);
                                      }}
                                      className="rounded-lg border border-violet-200 bg-white px-2 py-1 text-[9.5px] font-bold text-slate-600 hover:bg-violet-50"
                                    >
                                      导入
                                    </button>
                                  </div>
                                  {customBiasPresets.length > 0 && (
                                    <div className="flex flex-wrap gap-1 pt-0.5">
                                      {customBiasPresets.map((preset) => (
                                        <span key={preset.id} className="inline-flex items-center gap-1 rounded-lg border border-indigo-200 bg-white px-2 py-0.5 text-[9px] font-bold text-indigo-800">
                                          <button
                                            type="button"
                                            title={`点击替换为方案「${preset.name}」（${preset.entries.length} 条）`}
                                            onClick={() => commitVisualEntries(applyLogitBiasPreset(visualEntries, preset.id, customBiasPresets, true))}
                                            className="hover:underline"
                                          >
                                            ★ {preset.name} ({preset.entries.length})
                                          </button>
                                          <button
                                            type="button"
                                            onClick={() => {
                                              if (typeof window !== 'undefined' && typeof window.confirm === 'function' && !window.confirm(`确定删除偏置方案「${preset.name}」吗？`)) return;
                                              setCustomBiasPresets(deleteCustomLogitBiasPreset(customBiasPresets, preset.id));
                                            }}
                                            className="text-slate-400 hover:text-rose-600"
                                            aria-label={`删除偏置方案 ${preset.name}`}
                                          >
                                            ×
                                          </button>
                                        </span>
                                      ))}
                                    </div>
                                  )}
                                </div>
                                <div className="flex flex-wrap items-center gap-1.5">
                                  <input
                                    type="text"
                                    value={biasTokenDraft}
                                    onChange={(e) => setBiasTokenDraft(e.target.value)}
                                    placeholder="Token ID (如 12345)"
                                    className="w-28 rounded-lg border border-pink-100 bg-white px-2 py-1 font-mono text-[10px] text-slate-800 outline-none focus:border-pink-400"
                                  />
                                  <input
                                    type="number"
                                    min={-100}
                                    max={100}
                                    step={5}
                                    value={biasWeightDraft}
                                    onChange={(e) => setBiasWeightDraft(e.target.value)}
                                    placeholder="-100..100"
                                    className="w-16 rounded-lg border border-pink-100 bg-white px-2 py-1 font-mono text-[10px] text-slate-800 outline-none focus:border-pink-400"
                                  />
                                  <input
                                    type="text"
                                    value={biasNoteDraft}
                                    onChange={(e) => setBiasNoteDraft(e.target.value)}
                                    placeholder="备注（如：降套话词）"
                                    maxLength={40}
                                    className="min-w-[96px] flex-1 rounded-lg border border-pink-100 bg-white px-2 py-1 text-[10px] text-slate-700 outline-none focus:border-pink-400"
                                  />
                                  <button
                                    type="button"
                                    onClick={() => {
                                      const tok = biasTokenDraft.trim();
                                      const w = Number(biasWeightDraft);
                                      if (!tok || !Number.isFinite(w)) return;
                                      const clamped = Math.max(-100, Math.min(100, Math.round(w * 10) / 10));
                                      const filtered = visualEntries.filter((e) => e.token !== tok);
                                      commitVisualEntries([
                                        ...filtered,
                                        { id: `lb_${tok}`, token: tok, weight: clamped, note: biasNoteDraft.trim(), enabled: true },
                                      ]);
                                      setBiasTokenDraft('');
                                      setBiasNoteDraft('');
                                    }}
                                    className="rounded-lg bg-pink-500 px-2.5 py-1 text-[10px] font-bold text-white hover:bg-pink-600 transition"
                                  >
                                    + 添加
                                  </button>
                                </div>
                                {visualEntries.length > 0 && (
                                  <div className="space-y-1.5 rounded-xl border border-pink-100 bg-slate-50/70 p-2">
                                    {visualEntries.map((entry) => (
                                      <div
                                        key={entry.token}
                                        className={`flex flex-wrap items-center gap-1.5 rounded-lg border px-2 py-1 ${
                                          entry.enabled ? 'border-pink-100 bg-white' : 'border-slate-200 bg-slate-100/70 opacity-60'
                                        }`}
                                      >
                                        <input
                                          type="checkbox"
                                          checked={entry.enabled}
                                          onChange={(e) => commitVisualEntries(
                                            visualEntries.map((item) => (item.token === entry.token ? { ...item, enabled: e.target.checked } : item)),
                                          )}
                                          className="h-3 w-3 accent-pink-500"
                                          title="启用/暂停该偏置"
                                        />
                                        <span className="font-mono text-[10px] font-black text-slate-700">{entry.token}</span>
                                        <input
                                          type="range"
                                          min={-100}
                                          max={100}
                                          step={1}
                                          value={entry.weight}
                                          onChange={(e) => commitVisualEntries(
                                            visualEntries.map((item) => (item.token === entry.token ? { ...item, weight: Number(e.target.value) } : item)),
                                          )}
                                          className="w-20 accent-pink-500"
                                        />
                                        <span className={`w-10 text-right font-mono text-[9.5px] font-black ${entry.weight < 0 ? 'text-rose-600' : 'text-emerald-600'}`}>
                                          {entry.weight > 0 ? `+${entry.weight}` : entry.weight}
                                        </span>
                                        <input
                                          type="text"
                                          value={entry.note}
                                          onChange={(e) => commitVisualEntries(
                                            visualEntries.map((item) => (item.token === entry.token ? { ...item, note: e.target.value } : item)),
                                          )}
                                          placeholder="备注"
                                          maxLength={40}
                                          className="min-w-[70px] flex-1 rounded border border-slate-100 bg-slate-50 px-1.5 py-0.5 text-[9.5px] text-slate-600 outline-none focus:border-pink-300 focus:bg-white"
                                        />
                                        <button
                                          type="button"
                                          onClick={() => commitVisualEntries(visualEntries.filter((item) => item.token !== entry.token))}
                                          aria-label={`移除 ${entry.token}`}
                                          className="rounded px-1 text-[11px] font-bold text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                                        >
                                          ×
                                        </button>
                                      </div>
                                    ))}
                                  </div>
                                )}
                              </>
                            );
                          })()}
                          <input
                            value={logitBiasText}
                            onChange={(event) => {
                              setLogitBiasText(event.target.value);
                              setLogitBiasError(null);
                            }}
                            placeholder='或直接输入 JSON：{"12345": -100, "6789": 15}'
                            className="w-full rounded-xl border border-pink-100 bg-slate-50/70 px-2.5 py-1.5 font-mono text-[10.5px] text-slate-800 outline-none focus:border-pink-400 focus:bg-white"
                          />
                          {logitBiasError && <p className="mt-1 text-[10px] font-bold text-rose-600">{logitBiasError}</p>}
                        </div>

                        <div className="rounded-xl border border-pink-100 bg-pink-50/40 p-2.5 space-y-2">
                          <div className="text-[10.5px] font-bold text-pink-700">
                            本地模型前沿防复读采样器（DRY / XTC / 动态温度 / CFG，仅填写时附带）
                          </div>
                          <div className="grid grid-cols-3 gap-2">
                            <div>
                              <label className="text-[9.5px] font-bold text-slate-600">DRY 惩罚倍率</label>
                              <input
                                type="number"
                                min={0}
                                max={5}
                                step={0.1}
                                value={config.dryMultiplier ?? ''}
                                onChange={(e) => setConfig({ ...config, dryMultiplier: e.target.value ? Number(e.target.value) : undefined })}
                                placeholder="0.8"
                                className="mt-0.5 w-full rounded-lg border border-pink-100 bg-white px-2 py-1 font-mono text-[10.5px] text-slate-800 outline-none focus:border-pink-400"
                              />
                            </div>
                            <div>
                              <label className="text-[9.5px] font-bold text-slate-600">DRY 底数</label>
                              <input
                                type="number"
                                min={1}
                                max={4}
                                step={0.05}
                                value={config.dryBase ?? ''}
                                onChange={(e) => setConfig({ ...config, dryBase: e.target.value ? Number(e.target.value) : undefined })}
                                placeholder="1.75"
                                className="mt-0.5 w-full rounded-lg border border-pink-100 bg-white px-2 py-1 font-mono text-[10.5px] text-slate-800 outline-none focus:border-pink-400"
                              />
                            </div>
                            <div>
                              <label className="text-[9.5px] font-bold text-slate-600">DRY 容忍长度</label>
                              <input
                                type="number"
                                min={1}
                                max={20}
                                step={1}
                                value={config.dryAllowedLength ?? ''}
                                onChange={(e) => setConfig({ ...config, dryAllowedLength: e.target.value ? Number(e.target.value) : undefined })}
                                placeholder="2"
                                className="mt-0.5 w-full rounded-lg border border-pink-100 bg-white px-2 py-1 font-mono text-[10.5px] text-slate-800 outline-none focus:border-pink-400"
                              />
                            </div>
                          </div>
                          <div className="grid grid-cols-3 gap-2">
                            <div>
                              <label className="text-[9.5px] font-bold text-slate-600">XTC 触发概率</label>
                              <input
                                type="number"
                                min={0}
                                max={1}
                                step={0.05}
                                value={config.xtcProbability ?? ''}
                                onChange={(e) => setConfig({ ...config, xtcProbability: e.target.value ? Number(e.target.value) : undefined })}
                                placeholder="0.5"
                                className="mt-0.5 w-full rounded-lg border border-pink-100 bg-white px-2 py-1 font-mono text-[10.5px] text-slate-800 outline-none focus:border-pink-400"
                              />
                            </div>
                            <div>
                              <label className="text-[9.5px] font-bold text-slate-600">XTC 概率阈值</label>
                              <input
                                type="number"
                                min={0}
                                max={0.5}
                                step={0.01}
                                value={config.xtcThreshold ?? ''}
                                onChange={(e) => setConfig({ ...config, xtcThreshold: e.target.value ? Number(e.target.value) : undefined })}
                                placeholder="0.1"
                                className="mt-0.5 w-full rounded-lg border border-pink-100 bg-white px-2 py-1 font-mono text-[10.5px] text-slate-800 outline-none focus:border-pink-400"
                              />
                            </div>
                            <div>
                              <label className="text-[9.5px] font-bold text-slate-600">CFG Scale</label>
                              <input
                                type="number"
                                min={1}
                                max={10}
                                step={0.1}
                                value={config.cfgScale ?? ''}
                                onChange={(e) => setConfig({ ...config, cfgScale: e.target.value ? Number(e.target.value) : undefined })}
                                placeholder="1.0"
                                className="mt-0.5 w-full rounded-lg border border-pink-100 bg-white px-2 py-1 font-mono text-[10.5px] text-slate-800 outline-none focus:border-pink-400"
                              />
                            </div>
                          </div>
                          <div className="flex flex-wrap items-center gap-2 pt-0.5">
                            <label className="flex items-center gap-1.5 text-[10px] font-bold text-slate-700 cursor-pointer">
                              <input
                                type="checkbox"
                                checked={config.dynamicTemperature === true}
                                onChange={(e) => setConfig({ ...config, dynamicTemperature: e.target.checked })}
                                className="rounded accent-pink-500"
                              />
                              <span>启用动态温度 (DynTemp)</span>
                            </label>
                            {config.dynamicTemperature && (
                              <div className="flex items-center gap-1.5 text-[10px]">
                                <input
                                  type="number"
                                  min={0}
                                  max={2}
                                  step={0.05}
                                  value={config.minTemp ?? ''}
                                  onChange={(e) => setConfig({ ...config, minTemp: e.target.value ? Number(e.target.value) : undefined })}
                                  placeholder="min 0.2"
                                  className="w-16 rounded-lg border border-pink-100 bg-white px-1.5 py-0.5 font-mono text-[10px]"
                                />
                                <span>~</span>
                                <input
                                  type="number"
                                  min={0}
                                  max={5}
                                  step={0.05}
                                  value={config.maxTemp ?? ''}
                                  onChange={(e) => setConfig({ ...config, maxTemp: e.target.value ? Number(e.target.value) : undefined })}
                                  placeholder="max 1.5"
                                  className="w-16 rounded-lg border border-pink-100 bg-white px-1.5 py-0.5 font-mono text-[10px]"
                                />
                              </div>
                            )}
                          </div>
                          {(config.cfgScale ?? 1) > 1 && (
                            <input
                              type="text"
                              value={config.negativePrompt ?? ''}
                              onChange={(e) => setConfig({ ...config, negativePrompt: e.target.value || undefined })}
                              placeholder="CFG 负面提示词（Negative Prompt，例如：不要重复、不要总结）"
                              className="w-full rounded-lg border border-pink-100 bg-white px-2 py-1 text-[10.5px] text-slate-800 outline-none focus:border-pink-400"
                            />
                          )}
                          <div className="border-t border-pink-100/70 pt-2 space-y-2">
                            <div className="text-[9.5px] font-black text-slate-600">本地/发烧采样器（llama.cpp / KoboldCPP / TabbyAPI）</div>
                            <div className="grid grid-cols-3 gap-2">
                              <div>
                                <label className="text-[9.5px] text-slate-500">Top-n-Sigma</label>
                                <input
                                  type="number" min={0} max={5} step={0.1}
                                  value={config.topNSigma ?? ''}
                                  onChange={(e) => setConfig({ ...config, topNSigma: e.target.value ? Number(e.target.value) : undefined })}
                                  placeholder="关"
                                  className="mt-0.5 w-full rounded-lg border border-pink-100 bg-white px-2 py-1 font-mono text-[10px]"
                                />
                              </div>
                              <div>
                                <label className="text-[9.5px] text-slate-500">Typical-P</label>
                                <input
                                  type="number" min={0} max={1} step={0.05}
                                  value={config.typicalP ?? ''}
                                  onChange={(e) => setConfig({ ...config, typicalP: e.target.value ? Number(e.target.value) : undefined })}
                                  placeholder="1.0"
                                  className="mt-0.5 w-full rounded-lg border border-pink-100 bg-white px-2 py-1 font-mono text-[10px]"
                                />
                              </div>
                              <div>
                                <label className="text-[9.5px] text-slate-500">Top-A</label>
                                <input
                                  type="number" min={0} max={1} step={0.05}
                                  value={config.topA ?? ''}
                                  onChange={(e) => setConfig({ ...config, topA: e.target.value ? Number(e.target.value) : undefined })}
                                  placeholder="0"
                                  className="mt-0.5 w-full rounded-lg border border-pink-100 bg-white px-2 py-1 font-mono text-[10px]"
                                />
                              </div>
                              <div>
                                <label className="text-[9.5px] text-slate-500">TFS-Z</label>
                                <input
                                  type="number" min={0} max={1} step={0.05}
                                  value={config.tfsZ ?? ''}
                                  onChange={(e) => setConfig({ ...config, tfsZ: e.target.value ? Number(e.target.value) : undefined })}
                                  placeholder="1.0"
                                  className="mt-0.5 w-full rounded-lg border border-pink-100 bg-white px-2 py-1 font-mono text-[10px]"
                                />
                              </div>
                              <div>
                                <label className="text-[9.5px] text-slate-500">Smoothing</label>
                                <input
                                  type="number" min={0} max={2} step={0.05}
                                  value={config.smoothingFactor ?? ''}
                                  onChange={(e) => setConfig({ ...config, smoothingFactor: e.target.value ? Number(e.target.value) : undefined })}
                                  placeholder="0"
                                  className="mt-0.5 w-full rounded-lg border border-pink-100 bg-white px-2 py-1 font-mono text-[10px]"
                                />
                              </div>
                              <div>
                                <label className="text-[9.5px] text-slate-500">Mirostat</label>
                                <select
                                  value={config.mirostatMode ?? 0}
                                  onChange={(e) => {
                                    const m = Number(e.target.value);
                                    setConfig({ ...config, mirostatMode: m === 1 || m === 2 ? m : undefined });
                                  }}
                                  className="mt-0.5 w-full rounded-lg border border-pink-100 bg-white px-1.5 py-1 text-[10px]"
                                >
                                  <option value={0}>关闭</option>
                                  <option value={1}>Mirostat 1</option>
                                  <option value={2}>Mirostat 2</option>
                                </select>
                              </div>
                            </div>
                            {(config.mirostatMode === 1 || config.mirostatMode === 2) && (
                              <div className="grid grid-cols-2 gap-2">
                                <input
                                  type="number" min={0} max={10} step={0.5}
                                  value={config.mirostatTau ?? ''}
                                  onChange={(e) => setConfig({ ...config, mirostatTau: e.target.value ? Number(e.target.value) : undefined })}
                                  placeholder="Mirostat Tau (默认 5.0)"
                                  className="w-full rounded-lg border border-pink-100 bg-white px-2 py-1 font-mono text-[10px]"
                                />
                                <input
                                  type="number" min={0} max={1} step={0.05}
                                  value={config.mirostatEta ?? ''}
                                  onChange={(e) => setConfig({ ...config, mirostatEta: e.target.value ? Number(e.target.value) : undefined })}
                                  placeholder="Mirostat Eta (默认 0.1)"
                                  className="w-full rounded-lg border border-pink-100 bg-white px-2 py-1 font-mono text-[10px]"
                                />
                              </div>
                            )}
                            <div className="flex flex-wrap items-center gap-2">
                              <input
                                type="text"
                                value={config.drySequenceBreakers ?? ''}
                                onChange={(e) => setConfig({ ...config, drySequenceBreakers: e.target.value || undefined })}
                                placeholder='DRY 断句符（可选，如 ["\n", ":", "*"]）'
                                className="min-w-[180px] flex-1 rounded-lg border border-pink-100 bg-white px-2 py-1 font-mono text-[10px]"
                              />
                              <label className="flex items-center gap-1.5 text-[10px] font-bold text-slate-700 cursor-pointer">
                                <input
                                  type="checkbox"
                                  checked={config.banEosToken === true}
                                  onChange={(e) => setConfig({ ...config, banEosToken: e.target.checked || undefined })}
                                  className="rounded accent-pink-500"
                                />
                                禁用 EOS (ban_eos)
                              </label>
                            </div>
                          </div>
                        </div>
                      </div>
                    )}

                    <div>
                      <label className="text-[10.5px] font-bold text-slate-700">自定义请求头 JSON / YAML（ST 1.20 Custom Headers，可选）</label>
                      <textarea
                        rows={2}
                        value={customHeadersText}
                        onChange={(event) => {
                          setCustomHeadersText(event.target.value);
                          setCustomHeadersError(null);
                        }}
                        placeholder='支持 JSON 或 YAML，例如：HTTP-Referer: https://example.com'
                        className="mt-1 w-full rounded-xl border border-pink-100 bg-slate-50/70 px-2.5 py-2 font-mono text-[10.5px] text-slate-800 outline-none focus:border-pink-400 focus:bg-white"
                      />
                      {customHeadersError && <p className="mt-1 text-[10px] font-bold text-rose-600">{customHeadersError}</p>}
                    </div>

                    <div>
                      <label className="text-[10.5px] font-bold text-slate-700">自定义额外请求体 JSON / YAML（ST 1.20 支持点分路径深合并，可选）</label>
                      <textarea
                        rows={3}
                        value={customBodyText}
                        onChange={(event) => {
                          setCustomBodyText(event.target.value);
                          setCustomBodyError(null);
                        }}
                        placeholder='支持 JSON 或 YAML，例如：generationConfig.thinkingConfig.thinkingLevel: high'
                        className="mt-1 w-full rounded-xl border border-pink-100 bg-slate-50/70 px-2.5 py-2 font-mono text-[10.5px] text-slate-800 outline-none focus:border-pink-400 focus:bg-white"
                      />
                      {customBodyError && <p className="mt-1 text-[10px] font-bold text-rose-600">{customBodyError}</p>}
                    </div>
                    <div>
                      <div className="flex items-center justify-between gap-2">
                        <label className="text-[10.5px] font-bold text-slate-700">请求体排除参数黑名单 (exclude_body_params)</label>
                        <button
                          type="button"
                          onClick={() => {
                            const presetExclude = ['temperature', 'top_p', 'frequency_penalty', 'presence_penalty'];
                            setExcludeBodyParamsText(presetExclude.join(', '));
                            setConfig({
                              ...config,
                              excludeBodyParams: presetExclude,
                            });
                          }}
                          className="rounded-lg border border-amber-200 bg-amber-50 px-2 py-0.5 text-[9.5px] font-bold text-amber-700 hover:bg-amber-100"
                        >
                          一键适配 o1/o3/推理站
                        </button>
                      </div>
                      <input
                        type="text"
                        value={excludeBodyParamsText}
                        onChange={(event) => {
                          const raw = event.target.value;
                          setExcludeBodyParamsText(raw);
                          const list = parseFlexibleExcludeList(raw);
                          setConfig((prev) => ({ ...prev, excludeBodyParams: list.length > 0 ? list : undefined }));
                        }}
                        onBlur={() => setExcludeBodyParamsText((config.excludeBodyParams || []).join(', '))}
                        placeholder="逗号分隔或 YAML 列表，例如：temperature, top_p, provider.quantizations"
                        className="mt-1 w-full rounded-xl border border-pink-100 bg-slate-50/70 px-2.5 py-1.5 font-mono text-[10.5px] text-slate-800 outline-none focus:border-pink-400 focus:bg-white"
                      />
                    </div>
                  </div>
                )}
              </div>
            </div>
          )}

          {testState.message && (
            <div
              role="status"
              className={`rounded-2xl border px-3 py-2 text-[10.5px] font-bold leading-relaxed ${
                testState.loading
                  ? 'border-sky-200 bg-sky-50 text-sky-700'
                  : testState.ok
                    ? 'border-emerald-200 bg-emerald-50 text-emerald-700'
                    : 'border-rose-200 bg-rose-50 text-rose-700'
              }`}
            >
              {testState.message}
            </div>
          )}

          {balanceState.summary && (
            <div
              role="status"
              className={`rounded-2xl border px-3 py-2 text-[10.5px] font-bold leading-relaxed ${
                balanceState.loading
                  ? 'border-amber-200 bg-amber-50 text-amber-700'
                  : balanceState.ok
                    ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                    : 'border-amber-200 bg-amber-50 text-amber-800'
              }`}
            >
              💰 {balanceState.summary}
            </div>
          )}

          <div className="mt-2 flex flex-wrap gap-2">
            <button
              type="button"
              disabled={testState.loading}
              onClick={() => void handleTestConnection()}
              className="flex items-center justify-center gap-1.5 rounded-2xl border border-pink-200 bg-pink-50/80 px-3.5 py-3 text-xs font-bold text-pink-700 shadow-xs transition hover:bg-pink-100 active:scale-[0.98] disabled:opacity-50"
            >
              <PlugZap className={`h-4 w-4 ${testState.loading ? 'animate-pulse' : ''}`} />
              {testState.loading ? '测试中…' : '测试连通性'}
            </button>
            {config.provider === 'custom' && (
              <button
                type="button"
                disabled={balanceState.loading}
                onClick={async () => {
                  const reqId = ++balanceReqIdRef.current;
                  setBalanceState({ loading: true, summary: '正在查询接口余额…' });
                  const res = await queryTavernApiBalance(config.baseUrl, config.apiKey);
                  if (!isMountedRef.current || balanceReqIdRef.current !== reqId) return;
                  setBalanceState({ loading: false, ok: res.ok, summary: res.summary });
                }}
                title={detectTavernBalanceProvider(config.baseUrl)
                  ? `查询 ${detectTavernBalanceProvider(config.baseUrl)?.label} 剩余额度`
                  : '支持 OpenRouter / DeepSeek / 硅基流动 / Moonshot 余额查询'}
                className="flex items-center justify-center gap-1 rounded-2xl border border-amber-200 bg-amber-50/80 px-3 py-3 text-xs font-bold text-amber-800 shadow-xs transition hover:bg-amber-100 active:scale-[0.98] disabled:opacity-50"
              >
                💰 {balanceState.loading ? '查询中…' : '查余额'}
              </button>
            )}
            <button
              type="button"
              onClick={handleSave}
              className="flex w-full items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-pink-500 via-rose-500 to-pink-600 py-3 text-xs font-bold text-white shadow-md shadow-pink-500/25 transition active:scale-[0.98] hover:brightness-105"
            >
              {savedToast ? <Check className="h-4 w-4" /> : <Sparkles className="h-4 w-4" />}
              {savedToast ? '已保存设置' : '保存酒馆模型通道'}
            </button>
          </div>
        </section>
      )}

      {/* 2. 生成预设与 Prompt 管理 */}
      {activeSection === 'generation' && (
        <Suspense fallback={<div className="rounded-3xl border border-pink-100 bg-white/90 p-6 text-center text-xs font-bold text-slate-400">正在加载生成参数与 Prompt 编排面板…</div>}>
          <TavernApiGenerationSection
            store={store}
            setActiveSection={setActiveSection}
            config={config}
            setConfig={setConfig}
            systemModelId={systemModelId}
            generationConfig={generationConfig}
            setGenerationConfig={setGenerationConfig}
            setPersistedModelSnapshot={setPersistedModelSnapshot}
            setPersistedGenSnapshot={setPersistedGenSnapshot}
            autoSwipeBlacklistText={autoSwipeBlacklistText}
            setAutoSwipeBlacklistText={setAutoSwipeBlacklistText}
            customStoppingStringsText={customStoppingStringsText}
            setCustomStoppingStringsText={setCustomStoppingStringsText}
            setCustomHeadersText={setCustomHeadersText}
            setCustomBodyText={setCustomBodyText}
            setLogitBiasText={setLogitBiasText}
            setOpenRouterProvidersText={setOpenRouterProvidersText}
            setOpenRouterQuantizationsText={setOpenRouterQuantizationsText}
            setExcludeBodyParamsText={setExcludeBodyParamsText}
            reasoningTemplate={reasoningTemplate}
            setReasoningTemplate={setReasoningTemplate}
            generationSavedToast={generationSavedToast}
            selectGenerationPreset={selectGenerationPreset}
            updateGenerationValue={updateGenerationValue}
            togglePromptSection={togglePromptSection}
            movePromptSection={movePromptSection}
            handleGenerationConfigSave={handleGenerationConfigSave}
          />
        </Suspense>
      )}

      {/* 2.5 外观排版与语音交互 */}
      {activeSection === 'appearance' && (
        <Suspense fallback={<div className="rounded-3xl border border-pink-100 bg-white/90 p-6 text-center text-xs font-bold text-slate-400">正在加载外观排版与语音交互面板…</div>}>
          <TavernApiAppearanceSection
            generationConfig={generationConfig}
            setGenerationConfig={setGenerationConfig}
            onSaveGenerationImmediate={(next) => {
              const saved = store.saveGenerationConfig(next);
              if (saved) {
                setGenerationConfig(saved);
                setPersistedGenSnapshot(JSON.stringify(saved));
                setAutoSwipeBlacklistText((saved.autoSwipeBlacklist || []).join('\n'));
                setCustomStoppingStringsText((saved.customStoppingStrings || []).join('\n'));
              }
            }}
            onSaveGenerationConfig={handleGenerationConfigSave}
            generationSavedToast={generationSavedToast}
            systemTtsEngine={systemTtsEngine}
          />
        </Suspense>
      )}

      {/* 3. AI 生图通道 */}
      {activeSection === 'image' && (
        <section className="rounded-3xl border border-pink-100/90 bg-white p-4 sm:p-5 shadow-[0_4px_20px_rgba(233,104,146,0.06)] text-slate-800 space-y-4">
          <Suspense fallback={<div className="rounded-2xl border border-pink-100 bg-pink-50/30 p-5 text-center text-xs text-slate-400">正在加载 AI 生图通道配置…</div>}>
            <TavernApiImageSection
              imageConfig={imageConfig}
              setImageConfig={setImageConfig}
              resetLocalSdResources={resetLocalSdResources}
              refreshLocalSdResources={refreshLocalSdResources}
              localSdResourcesLoading={localSdResourcesLoading}
              localSdModels={localSdModels}
              localSdSamplers={localSdSamplers}
              localSdSchedulers={localSdSchedulers}
              localSdResourceMessage={localSdResourceMessage}
              imageSavedToast={imageSavedToast}
              handleImageConfigSave={handleImageConfigSave}
            />
          </Suspense>

          {/* ST 1.19 `extensions/caption` 可视化识图预设与宏模板配置 */}
          <div className="space-y-2.5 rounded-2xl border border-indigo-200/80 bg-indigo-50/35 p-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <div className="text-[11px] font-black text-indigo-900">👁️ 图片识图描述模板（ST Caption）</div>
                <div className="text-[9.5px] text-slate-500">
                  用户上传图片时自动生成文本记忆，提示词支持 {'{{char}}'} / {'{{user}}'} 宏展开，即时生效
                </div>
              </div>
              <div className="flex flex-wrap gap-1">
                {(['objective', 'literary', 'ocr', 'custom'] as TavernCaptionPresetId[]).map((pid) => {
                  const label = pid === 'custom' ? '自定义' : TAVERN_CAPTION_PRESETS[pid].label.replace(/（默认）/, '');
                  const active = captionConfig.preset === pid;
                  return (
                    <button
                      key={pid}
                      type="button"
                      onClick={() => setCaptionConfig(saveTavernImageCaptionConfig({ preset: pid }))}
                      className={`rounded-lg px-2 py-0.5 text-[9.5px] font-bold transition ${
                        active
                          ? 'bg-indigo-600 text-white'
                          : 'border border-indigo-200 bg-white text-slate-600 hover:bg-indigo-50'
                      }`}
                    >
                      {label}
                    </button>
                  );
                })}
              </div>
            </div>
            <label className="block text-[10px] font-semibold text-slate-600">
              <span>识图提问提示词（支持 {'{{char}}'} / {'{{user}}'} 宏）</span>
              <textarea
                rows={2}
                maxLength={800}
                value={captionConfig.prompt}
                onChange={(e) => setCaptionConfig(saveTavernImageCaptionConfig({ preset: 'custom', prompt: e.target.value }))}
                className="mt-1 w-full rounded-xl border border-indigo-200 bg-white px-2.5 py-1.5 text-[10.5px] text-slate-800 outline-none focus:border-indigo-400"
              />
            </label>
            <label className="block text-[10px] font-semibold text-slate-600">
              <span>写入上下文的包装模板（必须包含 {'{{caption}}'}）</span>
              <input
                type="text"
                maxLength={240}
                value={captionConfig.template}
                onChange={(e) => setCaptionConfig(saveTavernImageCaptionConfig({ template: e.target.value }))}
                placeholder="[图片描述：{{caption}}]"
                className="mt-1 w-full rounded-xl border border-indigo-200 bg-white px-2.5 py-1.5 font-mono text-[10px] text-slate-800 outline-none focus:border-indigo-400"
              />
            </label>
          </div>
        </section>
      )}

      {/* 4. 本地数据备份与迁移 */}
      {activeSection === 'backup' && (
        <section className="rounded-3xl border border-pink-100/90 bg-white p-4 sm:p-5 shadow-[0_4px_20px_rgba(233,104,146,0.06)] text-slate-800 space-y-4">
          <div className="flex items-start gap-3">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-2xl bg-pink-50 border border-pink-200 text-pink-600 shadow-sm">
              <Database className="h-5 w-5" />
            </div>
            <div>
              <h4 className="text-sm font-black text-slate-800">本地数据备份与迁移</h4>
              <p className="mt-0.5 text-[10.5px] leading-relaxed text-slate-500">
                管理酒馆本地角色卡、对话记录、世界书与配置，支持全量 JSON 导出与跨设备迁移码。
              </p>
            </div>
          </div>

          <div className="rounded-2xl border border-emerald-200/80 bg-gradient-to-br from-emerald-50/70 via-white to-teal-50/50 p-3.5 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <div>
                <h5 className="text-xs font-black text-emerald-900">🛡️ IndexedDB 大容量防爆仓存储引擎</h5>
                <p className="mt-0.5 text-[10px] text-slate-600">
                  角色卡、长聊天历史、多分支树、世界书与 ST 插件均已由 IndexedDB 承接，突破浏览器 5MB 限制。
                </p>
              </div>
              <button
                type="button"
                disabled={storageLoading}
                onClick={() => void refreshStorageStats()}
                className="flex shrink-0 items-center gap-1 rounded-xl border border-emerald-200 bg-white px-2.5 py-1.5 text-[10px] font-bold text-emerald-700 hover:bg-emerald-50 disabled:opacity-50"
              >
                <RefreshCw className={`h-3 w-3 ${storageLoading ? 'animate-spin' : ''}`} />
                刷新容量
              </button>
            </div>
            {storageStats && (
              <div className="grid grid-cols-2 gap-2 text-[10.5px]">
                <div className="rounded-xl border border-emerald-100 bg-white/90 px-2.5 py-2">
                  <div className="text-[9.5px] font-bold text-slate-400">IndexedDB 仓库占用</div>
                  <div className="mt-0.5 font-mono text-xs font-black text-emerald-700">
                    {(storageStats.indexedDbBytes / (1024 * 1024)).toFixed(2)} MB
                  </div>
                  <div className="mt-0.5 text-[9px] text-slate-500">
                    {storageStats.sessionCount} 会话 · {storageStats.archiveCount} 存档 · {storageStats.branchCount} 分支 · {storageStats.blobCount} 大资产包
                  </div>
                </div>
                <div className="rounded-xl border border-pink-100 bg-white/90 px-2.5 py-2">
                  <div className="text-[9.5px] font-bold text-slate-400">localStorage 轻量缓存</div>
                  <div className="mt-0.5 font-mono text-xs font-black text-slate-700">
                    {(storageStats.localStorageBytes / (1024 * 1024)).toFixed(2)} MB / ~5.00 MB
                  </div>
                  <div className="mt-0.5 text-[9px] text-slate-500">
                    共 {storageStats.localStorageKeys} 个配置键（超限自动卸载至 IndexedDB）
                  </div>
                </div>
              </div>
            )}
          </div>

          <div className="rounded-2xl border border-pink-100 bg-pink-50/30 p-2 text-slate-800">
            <Suspense fallback={<div className="p-4 text-center text-xs text-slate-400">正在加载本地备份管理面板…</div>}>
              <DataManagementPanel compact />
            </Suspense>
          </div>
        </section>
      )}

      {/* Wave 51 + 56 + 57: 未保存修改的吸底保存 / 重置浮条（含模型、生成、外观与生图配置页） */}
      {((activeSection === 'model' && isModelDirty) || ((activeSection === 'generation' || activeSection === 'appearance') && isGenDirty) || (activeSection === 'image' && isImageDirty)) && (
        <div
          data-testid="tavern-api-sticky-dirty-bar"
          className="sticky bottom-2 z-30 flex items-center justify-between gap-2 rounded-2xl border border-pink-300/90 bg-white/95 px-3.5 py-2.5 shadow-xl backdrop-blur-md"
        >
          <span className="text-[10.5px] font-black text-pink-800">
            ✨ {activeSection === 'model'
              ? '模型通道配置有未保存修改'
              : activeSection === 'appearance'
                ? '界面外观与排版设置有未保存修改'
                : activeSection === 'image'
                  ? 'AI 生图通道配置有未保存修改'
                  : '生成参数与上下文有未保存修改'}
          </span>
          <div className="flex shrink-0 items-center gap-1.5">
            <button
              type="button"
              onClick={() => {
                if (activeSection === 'model') {
                  const fresh = store.getTavernModelConfig();
                  setConfig(fresh);
                  setPersistedModelSnapshot(JSON.stringify(fresh));
                  setOpenRouterProvidersText((fresh.openRouterProviders || []).join(', '));
                  setOpenRouterQuantizationsText((fresh.openRouterQuantizations || []).join(', '));
                  setExcludeBodyParamsText((fresh.excludeBodyParams || []).join(', '));
                  setCustomHeadersText(fresh.customHeaders ? JSON.stringify(fresh.customHeaders, null, 2) : '');
                  setCustomBodyText(fresh.customBody ? JSON.stringify(fresh.customBody, null, 2) : '');
                  setLogitBiasText(fresh.logitBias ? JSON.stringify(fresh.logitBias, null, 2) : '');
                  setCustomHeadersError(null);
                  setCustomBodyError(null);
                  setLogitBiasError(null);
                } else if (activeSection === 'image') {
                  const freshImg = store.getTavernImageModelConfig();
                  setImageConfig(freshImg);
                  setPersistedImageSnapshot(JSON.stringify(freshImg));
                } else {
                  const fresh = store.getGenerationConfig();
                  setGenerationConfig(fresh);
                  setPersistedGenSnapshot(JSON.stringify(fresh));
                  setAutoSwipeBlacklistText((fresh.autoSwipeBlacklist || []).join('\n'));
                  setCustomStoppingStringsText((fresh.customStoppingStrings || []).join('\n'));
                }
              }}
              className="rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-[10px] font-bold text-slate-600 hover:bg-slate-50"
            >
              还原
            </button>
            <button
              type="button"
              onClick={activeSection === 'model' ? handleSave : activeSection === 'image' ? handleImageConfigSave : handleGenerationConfigSave}
              className="rounded-xl bg-gradient-to-r from-pink-500 to-rose-500 px-3.5 py-1.5 text-[10px] font-black text-white shadow-sm shadow-pink-500/20 hover:brightness-105 active:scale-95"
            >
              立即保存
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
