import React, { Suspense, lazy, useEffect, useRef, useState } from 'react';
const DataManagementPanel = lazy(() =>
  import('../DataManagementPanel').then((m) => ({ default: m.DataManagementPanel })),
);
const TavernJailbreakEditor = lazy(() =>
  import('./TavernJailbreakEditor').then((m) => ({ default: m.TavernJailbreakEditor })),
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
import { getTavernTtsVoiceOptions } from '../../core/tavern/tavernVoice';
import { INSTRUCT_TEMPLATE_META, type InstructTemplateId } from '../../core/ai/instructTemplates';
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
  loadGlobalStRegexScripts,
  loadTavernRegexPresets,
  saveGlobalStRegexScripts,
  TAVERN_REGEX_PRESETS_EVENT,
  type TavernRegexPreset,
} from '../../core/tavern/tavernRegexScripts';
import {
  loadTavernQuickReplySets,
  saveTavernQuickReplySets,
} from '../../core/tavern/tavernQuickReplies';
import {
  buildTavernMasterBundle,
  mergeMasterBundleQuickReplySets,
  mergeMasterBundleRegexScripts,
  parseTavernMasterBundle,
  serializeTavernMasterBundle,
  type MasterBundleSectionKey,
  type ParsedMasterBundlePreview,
} from '../../core/tavern/tavernMasterBundle';
import { exportTextFile } from '../../core/ui/exportFile';
import {
  loadTavernJailbreakConfig,
  saveTavernJailbreakConfig,
  TAVERN_JAILBREAK_EVENT,
  type TavernJailbreakPreset,
} from '../../core/tavern/tavernJailbreak';
import {
  loadTavernTranslationConfig,
  saveTavernTranslationConfig,
} from '../../core/tavern/tavernTranslator';
import {
  deleteTavernWorkspaceSnapshot,
  exportWorkspaceSnapshotsJson,
  importWorkspaceSnapshotsJson,
  loadTavernWorkspaceSnapshots,
  upsertTavernWorkspaceSnapshot,
  type TavernWorkspaceSnapshot,
} from '../../core/tavern/tavernWorkspaceSnapshots';
import {
  DEFAULT_TAVERN_QUALITY_GUARD,
  normalizeTavernQualityGuard,
} from '../../core/tavern/tavernQualityGuard';
import {
  TAVERN_REPLY_LENGTH_META,
  type TavernReplyLengthTarget,
} from '../../core/tavern/tavernReplyLength';
import {
  loadTavernUtilityModelConfig,
  saveTavernUtilityModelConfig,
  type TavernUtilityModelConfig,
} from '../../core/tavern/tavernUtilityModel';
import {
  loadTavernReasoningTemplateConfig,
  saveTavernReasoningTemplateConfig,
  type TavernReasoningPresetId,
  type TavernReasoningTemplateConfig,
} from '../../core/tavern/tavernReasoningTemplates';
import { parseApiKeyPool } from '../../core/tavern/tavernKeyPool';
import {
  applyLogitBiasPreset,
  buildLogitBiasEntries,
  compileLogitBiasEntries,
  deleteCustomLogitBiasPreset,
  exportLogitBiasPresetsJson,
  importLogitBiasPresetsJson,
  loadCustomLogitBiasPresets,
  loadLogitBiasMetaMap,
  saveLogitBiasMetaMap,
  TAVERN_LOGIT_BIAS_PRESETS,
  upsertCustomLogitBiasPreset,
  type TavernLogitBiasMetaRecord,
  type TavernLogitBiasPreset,
} from '../../core/tavern/tavernLogitBias';
import { TAVERN_STORY_STRING_PRESETS, type TavernStoryStringTemplateId } from '../../core/tavern/tavernStoryString';
import {
  detectTavernBalanceProvider,
  queryTavernApiBalance,
} from '../../core/tavern/tavernApiBalance';
import {
  loadTavernSttConfig,
  saveTavernSttConfig,
  type TavernSttHandsFreeConfig,
} from '../../core/tavern/tavernSpeechCommands';
import {
  isDynamicSceneAudioEnabled,
  setDynamicSceneAudioEnabled,
} from '../../core/tavern/sceneAudio';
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
import {
  loadTavernExternalMediaPolicy,
  saveTavernExternalMediaPolicy,
  type TavernExternalMediaPolicy,
} from '../../core/tavern/tavernExternalMedia';
import { LLMClient } from '../../core/ai/llmClient';
import { isTavernHapticsEnabled, setTavernHapticsEnabled, HapticEngine } from '../../core/platform/hapticEngine';
import { ST_OFFICIAL_SAMPLER_PRESETS, ST_OFFICIAL_SYSPROMPT_PRESETS } from '../../core/tavern/tavernOfficialPresets';
const TavernHardwareDiagCard = lazy(() =>
  import('./TavernHardwareDiagCard').then((m) => ({ default: m.TavernHardwareDiagCard })),
);
import {
  clearSettingDomHighlights,
  focusHighlightedSettingElement,
  highlightMatchingSettingsInDom,
} from '../../core/tavern/tavernSettingSearch';
import {
  applyTavernGenerationPreset,
  DEFAULT_AUTO_SWIPE_BLACKLIST,
  playTavernReplyChime,
  TAVERN_GENERATION_PRESETS,
  TAVERN_PROMPT_SECTION_IDS,
  TAVERN_PROMPT_SECTION_LABELS,
  TavernChatDisplayMode,
  TavernExampleDialogueMode,
  TavernGenerationConfig,
  TavernGenerationPresetId,
  TavernPromptSectionId,
  TavernSendOnEnterMode,
  TavernTtsNarrateMode,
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
  const [speakerVoiceNameDraft, setSpeakerVoiceNameDraft] = useState('');
  const [speakerVoiceIdDraft, setSpeakerVoiceIdDraft] = useState('');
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
  const [sttHandsFree, setSttHandsFree] = useState<TavernSttHandsFreeConfig>(() => loadTavernSttConfig());
  const [sttWakeDraft, setSttWakeDraft] = useState(() => loadTavernSttConfig().wakeWords.join(', '));
  const [dynamicAudioEnabled, setDynamicAudioEnabled] = useState<boolean>(() => isDynamicSceneAudioEnabled());
  const [captionConfig, setCaptionConfig] = useState<TavernImageCaptionConfig>(() => loadTavernImageCaptionConfig());
  const [customModels, setCustomModels] = useState<TavernCustomModelBookmark[]>(() => loadCustomModelBookmarks());
  const [externalMediaPolicy, setExternalMediaPolicy] = useState<TavernExternalMediaPolicy>(() => loadTavernExternalMediaPolicy());
  const [storageStats, setStorageStats] = useState<TavernStorageStats | null>(null);
  const [storageLoading, setStorageLoading] = useState(false);
  const [testState, setTestState] = useState<{ loading: boolean; ok?: boolean; message?: string }>({ loading: false });
  const testAbortRef = useRef<AbortController | null>(null);
  const [imageConfig, setImageConfig] = useState<TavernImageModelConfig>(store.getTavernImageModelConfig());
  const [generationConfig, setGenerationConfig] = useState<TavernGenerationConfig>(store.getGenerationConfig());
  const [savedToast, setSavedToast] = useState(false);
  const [imageSavedToast, setImageSavedToast] = useState(false);
  const [generationSavedToast, setGenerationSavedToast] = useState(false);
  const [masterBundlePreview, setMasterBundlePreview] = useState<ParsedMasterBundlePreview | null>(null);
  const [masterBundleSelection, setMasterBundleSelection] = useState<Record<MasterBundleSectionKey, boolean>>({
    generation: true,
    jailbreak: true,
    reasoning: true,
    regex: true,
    quickReplies: true,
  });
  const [masterBundleNotice, setMasterBundleNotice] = useState<string | null>(null);
  const [masterBundlePaste, setMasterBundlePaste] = useState('');
  const [workspaceSnapshots, setWorkspaceSnapshots] = useState<TavernWorkspaceSnapshot[]>(() => loadTavernWorkspaceSnapshots());
  const [wsNameDraft, setWsNameDraft] = useState('');
  const [wsNoteDraft, setWsNoteDraft] = useState('');
  const [wsNotice, setWsNotice] = useState<string | null>(null);
  const [showWsImport, setShowWsImport] = useState(false);
  const [wsImportDraft, setWsImportDraft] = useState('');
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
    if (config.provider !== 'custom') {
      return { ok: true, customHeaders: undefined, customBody: undefined, logitBias: undefined };
    }
    let parsedHeaders = config.customHeaders;
    const trimmedHeaders = customHeadersText.trim();
    if (!trimmedHeaders) {
      parsedHeaders = undefined;
      setCustomHeadersError(null);
    } else {
      let raw: unknown;
      try {
        raw = JSON.parse(trimmedHeaders);
      } catch {
        setCustomHeadersError('自定义请求头 JSON 格式错误，请检查引号与逗号。');
        return { ok: false };
      }
      if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
        setCustomHeadersError('自定义请求头必须是 JSON 对象（例如 {"HTTP-Referer": "https://example.com"}）。');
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
      let raw: unknown;
      try {
        raw = JSON.parse(trimmedBody);
      } catch {
        setCustomBodyError('自定义额外参数 JSON 格式错误，请检查括号与引号。');
        return { ok: false };
      }
      if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
        setCustomBodyError('自定义额外参数必须是 JSON 对象（例如 {"seed": 42}）。');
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
      let raw: unknown;
      try {
        raw = JSON.parse(trimmedBias);
      } catch {
        setLogitBiasError('Logit Bias JSON 格式错误，应为 {"tokenId": -50}。');
        return { ok: false };
      }
      if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
        setLogitBiasError('Logit Bias 必须是 JSON 对象（例如 {"12345": -100}）。');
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

  const handleDeleteProfile = (id: string) => {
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
      } catch {}
    }
  };

  const handleImageConfigSave = () => {
    try {
      store.setTavernImageModelConfig(imageConfig);
      setImageConfig(store.getTavernImageModelConfig());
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
                if (e.key === 'Enter' && domHighlightCount > 0) {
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
                <div className="flex items-center justify-between gap-2">
                  <label htmlFor="tavern-api-key" className="text-xs font-semibold text-slate-700">API Key（支持多 Key 轮询池）</label>
                  {parseApiKeyPool(config.apiKey).length > 1 && (
                    <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-[9.5px] font-black text-emerald-700">
                      已启用 {parseApiKeyPool(config.apiKey).length} 把 Key 轮询防 429
                    </span>
                  )}
                </div>
                <textarea
                  id="tavern-api-key"
                  rows={parseApiKeyPool(config.apiKey).length > 1 ? 3 : 1}
                  autoComplete="off"
                  value={config.apiKey}
                  onChange={(event) => setConfig({ ...config, apiKey: event.target.value })}
                  placeholder="sk-...（可填多把 Key，用逗号或换行分隔，遇 429/限流自动切换）"
                  className="mt-1 w-full resize-y rounded-xl border border-pink-100 bg-pink-50/20 px-3 py-2 font-mono text-xs text-slate-800 placeholder-slate-400 outline-none focus:border-pink-400 focus:bg-white focus:ring-2 focus:ring-pink-200/50 transition"
                />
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
                    return getTavernCredentialScope(current) === getTavernCredentialScope(next)
                      ? next
                      : { ...next, apiKey: '', rememberApiKey: false };
                  })}
                  placeholder="https://api.openai.com/v1"
                  className="mt-1 w-full rounded-xl border border-pink-100 bg-pink-50/20 px-3 py-2 font-mono text-xs text-slate-800 placeholder-slate-400 outline-none focus:border-pink-400 focus:bg-white focus:ring-2 focus:ring-pink-200/50 transition"
                />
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
                    {(config.protocol || 'openai') === 'anthropic' && (
                      <div className="space-y-2 rounded-xl border border-emerald-200 bg-emerald-50/70 p-2.5 text-[10.5px] text-emerald-900">
                        <label className="flex items-start gap-2 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={config.enablePromptCache === true}
                            onChange={(event) => setConfig({ ...config, enablePromptCache: event.target.checked })}
                            className="mt-0.5 h-3.5 w-3.5 accent-emerald-600"
                          />
                          <span><strong>启用 Claude Prompt Caching（双断点滚动缓存）</strong>：自动缓存系统设定与历史前缀，长对话最高节省 70%~90% 输入费用并加速首字响应。</span>
                        </label>
                        {config.enablePromptCache === true && (
                          <div className="flex items-center gap-2 pl-5 text-[10px]">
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
                                {ttl === '1h' ? '1 小时（长停顿 RP 推荐）' : '5 分钟（默认）'}
                              </button>
                            ))}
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
                            OpenRouter 首选供应商顺序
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
                                            onClick={() => setCustomBiasPresets(deleteCustomLogitBiasPreset(customBiasPresets, preset.id))}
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
                      <label className="text-[10.5px] font-bold text-slate-700">自定义请求头 JSON（Custom Headers，可选）</label>
                      <textarea
                        rows={2}
                        value={customHeadersText}
                        onChange={(event) => {
                          setCustomHeadersText(event.target.value);
                          setCustomHeadersError(null);
                        }}
                        placeholder='例如：{"HTTP-Referer": "https://example.com", "X-Title": "MyTavern"}'
                        className="mt-1 w-full rounded-xl border border-pink-100 bg-slate-50/70 px-2.5 py-2 font-mono text-[10.5px] text-slate-800 outline-none focus:border-pink-400 focus:bg-white"
                      />
                      {customHeadersError && <p className="mt-1 text-[10px] font-bold text-rose-600">{customHeadersError}</p>}
                    </div>

                    <div>
                      <label className="text-[10.5px] font-bold text-slate-700">自定义额外请求体 JSON（可选）</label>
                      <textarea
                        rows={3}
                        value={customBodyText}
                        onChange={(event) => {
                          setCustomBodyText(event.target.value);
                          setCustomBodyError(null);
                        }}
                        placeholder='例如：{"seed": 42, "provider": {"order": ["Anthropic"]}}'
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
                          const list = raw
                            .split(/[,，\s]+/)
                            .map((s) => s.trim())
                            .filter(Boolean);
                          setConfig((prev) => ({ ...prev, excludeBodyParams: list.length > 0 ? list : undefined }));
                        }}
                        onBlur={() => setExcludeBodyParamsText((config.excludeBodyParams || []).join(', '))}
                        placeholder="逗号分隔，例如：temperature, top_p, frequency_penalty, presence_penalty"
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
        <div className="space-y-4">
        <Suspense fallback={<div className="rounded-3xl border border-pink-100 bg-white/80 p-5 text-center text-xs text-slate-400">正在加载预设与破限词编辑器…</div>}>
        <TavernJailbreakEditor
          currentModelId={config.provider === 'system' ? systemModelId : config.model}
          onSamplersSynced={() => {
            const nextGen = store.getGenerationConfig();
            setGenerationConfig(nextGen);
            setAutoSwipeBlacklistText((nextGen.autoSwipeBlacklist || []).join('\n'));
            setCustomStoppingStringsText((nextGen.customStoppingStrings || []).join('\n'));
            const nextCfg = store.getTavernModelConfig();
            setConfig(nextCfg);
            setCustomHeadersText(nextCfg.customHeaders ? JSON.stringify(nextCfg.customHeaders, null, 2) : '');
            setCustomBodyText(nextCfg.customBody ? JSON.stringify(nextCfg.customBody, null, 2) : '');
            setLogitBiasText(nextCfg.logitBias ? JSON.stringify(nextCfg.logitBias, null, 2) : '');
            setOpenRouterProvidersText((nextCfg.openRouterProviders || []).join(', '));
            setOpenRouterQuantizationsText((nextCfg.openRouterQuantizations || []).join(', '));
            setExcludeBodyParamsText((nextCfg.excludeBodyParams || []).join(', '));
          }}
        />
        </Suspense>
        <section className="rounded-3xl border border-pink-100/90 bg-white p-4 sm:p-5 shadow-[0_4px_20px_rgba(233,104,146,0.06)] text-slate-800 space-y-4">
          <div className="flex items-start gap-3">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-2xl bg-amber-50 border border-amber-200 text-amber-600 shadow-sm">
              <SlidersHorizontal className="h-5 w-5" />
            </div>
            <div>
              <h4 className="text-sm font-black text-slate-800">生成预设与 Prompt 管理</h4>
              <p className="mt-0.5 text-[10.5px] leading-relaxed text-slate-500">
                统一控制所有酒馆对话通道。角色卡主体与 App 安全边界始终保持最高优先级。
              </p>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            {([
              ['creative', '创意', '更自由、更有变化'],
              ['balanced', '均衡', '推荐的日常设置'],
              ['precise', '精准', '稳定遵循设定'],
              ['longform', '长篇', '更长回复与历史'],
            ] as const).map(([presetId, label, hint]) => {
              const preset = TAVERN_GENERATION_PRESETS[presetId];
              const isSelected = generationConfig.presetId === presetId;
              return (
                <button
                  key={presetId}
                  type="button"
                  aria-pressed={isSelected}
                  onClick={() => selectGenerationPreset(presetId)}
                  className={`rounded-2xl border p-3 text-left transition-all duration-200 ${
                    isSelected
                      ? 'border-pink-300 bg-gradient-to-br from-pink-50/90 to-rose-50/60 text-pink-950 shadow-sm'
                      : 'border-pink-100/80 bg-pink-50/20 text-slate-600 hover:border-pink-200 hover:bg-white'
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold text-pink-700">{label}</span>
                    {isSelected && <span className="h-1.5 w-1.5 rounded-full bg-pink-500 shadow-xs" />}
                  </div>
                  <span className="mt-1 block text-[10px] text-slate-500 leading-snug">{hint}</span>
                  <span className="mt-2 block font-mono text-[9px] text-pink-600/80 font-bold">
                    T {preset.temperature} · P {preset.topP} · {preset.maxTokens} tok
                  </span>
                </button>
              );
            })}
          </div>

          <div className="space-y-4 rounded-2xl border border-pink-100 bg-pink-50/30 p-3.5">
            <div>
              <div className="flex items-center justify-between text-xs">
                <span className="font-semibold text-slate-700">温度 Temperature</span>
                <span className="rounded-lg border border-pink-200 bg-white px-2 py-0.5 font-mono text-[11px] font-bold text-pink-600 shadow-xs">
                  {generationConfig.temperature.toFixed(2)}
                </span>
              </div>
              <input
                aria-label="酒馆生成温度"
                type="range"
                min="0"
                max="2"
                step="0.05"
                value={generationConfig.temperature}
                onChange={(event) => updateGenerationValue('temperature', Number(event.target.value))}
                className="mt-2 w-full accent-pink-500 cursor-pointer"
              />
              <p className="mt-1 text-[10px] text-slate-500">越低越稳定，越高越有变化；模型自身限制仍会自动生效。</p>
            </div>

            <div>
              <div className="flex items-center justify-between text-xs">
                <span className="font-semibold text-slate-700">采样范围 Top P</span>
                <span className="rounded-lg border border-pink-200 bg-white px-2 py-0.5 font-mono text-[11px] font-bold text-pink-600 shadow-xs">
                  {generationConfig.topP.toFixed(2)}
                </span>
              </div>
              <input
                aria-label="酒馆 Top P"
                type="range"
                min="0.05"
                max="1"
                step="0.05"
                value={generationConfig.topP}
                onChange={(event) => updateGenerationValue('topP', Number(event.target.value))}
                className="mt-2 w-full accent-pink-500 cursor-pointer"
              />
            </div>

            <div>
              <div className="flex items-center justify-between text-xs">
                <span className="font-semibold text-slate-700">频率惩罚 Frequency Penalty</span>
                <span className="rounded-lg border border-pink-200 bg-white px-2 py-0.5 font-mono text-[11px] font-bold text-pink-600 shadow-xs">
                  {(generationConfig.frequencyPenalty ?? 0.35).toFixed(2)}
                </span>
              </div>
              <input
                aria-label="酒馆频率惩罚"
                type="range"
                min="-2"
                max="2"
                step="0.05"
                value={generationConfig.frequencyPenalty ?? 0.35}
                onChange={(event) => updateGenerationValue('frequencyPenalty', Number(event.target.value))}
                className="mt-2 w-full accent-pink-500 cursor-pointer"
              />
              <p className="mt-1 text-[10px] text-slate-500">支持完整 `-2.0 ~ +2.0` 范围：正值抑制高频复读，负值鼓励复用特定术语/口癖。</p>
            </div>

            <div>
              <div className="flex items-center justify-between text-xs">
                <span className="font-semibold text-slate-700">存在感惩罚 Presence Penalty</span>
                <span className="rounded-lg border border-pink-200 bg-white px-2 py-0.5 font-mono text-[11px] font-bold text-pink-600 shadow-xs">
                  {(generationConfig.presencePenalty ?? 0.25).toFixed(2)}
                </span>
              </div>
              <input
                aria-label="酒馆存在感惩罚"
                type="range"
                min="-2"
                max="2"
                step="0.05"
                value={generationConfig.presencePenalty ?? 0.25}
                onChange={(event) => updateGenerationValue('presencePenalty', Number(event.target.value))}
                className="mt-2 w-full accent-pink-500 cursor-pointer"
              />
              <p className="mt-1 text-[10px] text-slate-500">支持完整 `-2.0 ~ +2.0` 范围：正值促使模型引入新话题与细节，负值保持聚焦当前主题。</p>
            </div>

            <details className="rounded-xl border border-rose-200/80 bg-rose-50/40 p-2.5">
              <summary className="cursor-pointer select-none text-xs font-bold text-rose-700">
                🧪 高级采样器与路由（DRY / XTC / Adaptive-P / OpenRouter / 工具上限）
              </summary>
              <div className="mt-2.5 space-y-2.5 text-[11px]">
                <p className="text-[10px] leading-relaxed text-slate-500">
                  对齐 SillyTavern 1.16–1.18 现代采样器；设为 0 或留空则不下发（遇不支持扩展参数的接口会自动降级剔除）。
                </p>
                <div className="grid grid-cols-3 gap-2">
                  <label className="block">
                    <span className="font-semibold text-slate-700">Top-K (0=关)</span>
                    <input
                      type="number"
                      min={0}
                      max={500}
                      step={1}
                      value={generationConfig.topK ?? 0}
                      onChange={(e) => {
                        const v = Number(e.target.value);
                        setGenerationConfig((prev) => ({ ...prev, presetId: 'custom', topK: v >= 1 ? Math.min(500, Math.round(v)) : undefined }));
                      }}
                      className="mt-1 w-full rounded-lg border border-rose-200 bg-white px-2 py-1 font-mono text-xs text-slate-800"
                    />
                  </label>
                  <label className="block">
                    <span className="font-semibold text-slate-700">Min-P (0–1)</span>
                    <input
                      type="number"
                      min={0}
                      max={1}
                      step={0.01}
                      value={generationConfig.minP ?? 0}
                      onChange={(e) => {
                        const v = Number(e.target.value);
                        setGenerationConfig((prev) => ({ ...prev, presetId: 'custom', minP: v > 0 ? Math.min(1, v) : undefined }));
                      }}
                      className="mt-1 w-full rounded-lg border border-rose-200 bg-white px-2 py-1 font-mono text-xs text-slate-800"
                    />
                  </label>
                  <label className="block">
                    <span className="font-semibold text-slate-700">Rep Penalty</span>
                    <input
                      type="number"
                      min={0.5}
                      max={2}
                      step={0.02}
                      value={generationConfig.repetitionPenalty ?? 1}
                      onChange={(e) => {
                        const v = Number(e.target.value);
                        setGenerationConfig((prev) => ({ ...prev, presetId: 'custom', repetitionPenalty: v >= 0.5 && v !== 1 ? Math.min(2, v) : undefined }));
                      }}
                      className="mt-1 w-full rounded-lg border border-rose-200 bg-white px-2 py-1 font-mono text-xs text-slate-800"
                    />
                  </label>
                </div>

                <div className="rounded-lg border border-rose-100 bg-white/80 p-2">
                  <div className="font-semibold text-slate-700">DRY 防复读惩罚（Don't Repeat Yourself）</div>
                  <div className="mt-1.5 grid grid-cols-4 gap-1.5">
                    <label className="block">
                      <span className="text-[10px] text-slate-500">倍率 (0=关)</span>
                      <input
                        type="number"
                        min={0}
                        max={5}
                        step={0.05}
                        value={generationConfig.dryMultiplier ?? 0}
                        onChange={(e) => {
                          const v = Number(e.target.value);
                          setGenerationConfig((prev) => ({ ...prev, presetId: 'custom', dryMultiplier: v > 0 ? Math.min(5, v) : undefined }));
                        }}
                        className="mt-0.5 w-full rounded border border-slate-200 bg-white px-1.5 py-1 font-mono text-[11px]"
                      />
                    </label>
                    <label className="block">
                      <span className="text-[10px] text-slate-500">底数 Base</span>
                      <input
                        type="number"
                        min={1}
                        max={4}
                        step={0.05}
                        value={generationConfig.dryBase ?? 1.75}
                        onChange={(e) => {
                          const v = Number(e.target.value);
                          setGenerationConfig((prev) => ({ ...prev, presetId: 'custom', dryBase: v >= 1 ? Math.min(4, v) : undefined }));
                        }}
                        className="mt-0.5 w-full rounded border border-slate-200 bg-white px-1.5 py-1 font-mono text-[11px]"
                      />
                    </label>
                    <label className="block">
                      <span className="text-[10px] text-slate-500">起罚长度</span>
                      <input
                        type="number"
                        min={1}
                        max={20}
                        step={1}
                        value={generationConfig.dryAllowedLength ?? 2}
                        onChange={(e) => {
                          const v = Number(e.target.value);
                          setGenerationConfig((prev) => ({ ...prev, presetId: 'custom', dryAllowedLength: v >= 1 ? Math.min(20, Math.round(v)) : undefined }));
                        }}
                        className="mt-0.5 w-full rounded border border-slate-200 bg-white px-1.5 py-1 font-mono text-[11px]"
                      />
                    </label>
                    <label className="block">
                      <span className="text-[10px] text-slate-500">回看窗口</span>
                      <input
                        type="number"
                        min={0}
                        max={8192}
                        step={64}
                        value={generationConfig.dryPenaltyLastN ?? 0}
                        onChange={(e) => {
                          const v = Number(e.target.value);
                          setGenerationConfig((prev) => ({ ...prev, presetId: 'custom', dryPenaltyLastN: v > 0 ? Math.min(8192, Math.round(v)) : undefined }));
                        }}
                        className="mt-0.5 w-full rounded border border-slate-200 bg-white px-1.5 py-1 font-mono text-[11px]"
                      />
                    </label>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <div className="rounded-lg border border-rose-100 bg-white/80 p-2">
                    <div className="font-semibold text-slate-700">XTC 去套话采样</div>
                    <div className="mt-1 grid grid-cols-2 gap-1.5">
                      <label className="block">
                        <span className="text-[10px] text-slate-500">概率 (0=关)</span>
                        <input
                          type="number"
                          min={0}
                          max={1}
                          step={0.05}
                          value={generationConfig.xtcProbability ?? 0}
                          onChange={(e) => {
                            const v = Number(e.target.value);
                            setGenerationConfig((prev) => ({ ...prev, presetId: 'custom', xtcProbability: v > 0 ? Math.min(1, v) : undefined }));
                          }}
                          className="mt-0.5 w-full rounded border border-slate-200 bg-white px-1.5 py-1 font-mono text-[11px]"
                        />
                      </label>
                      <label className="block">
                        <span className="text-[10px] text-slate-500">阈值</span>
                        <input
                          type="number"
                          min={0}
                          max={0.5}
                          step={0.02}
                          value={generationConfig.xtcThreshold ?? 0.1}
                          onChange={(e) => {
                            const v = Number(e.target.value);
                            setGenerationConfig((prev) => ({ ...prev, presetId: 'custom', xtcThreshold: Number.isFinite(v) ? Math.min(0.5, Math.max(0, v)) : undefined }));
                          }}
                          className="mt-0.5 w-full rounded border border-slate-200 bg-white px-1.5 py-1 font-mono text-[11px]"
                        />
                      </label>
                    </div>
                  </div>

                  <div className="rounded-lg border border-rose-100 bg-white/80 p-2">
                    <div className="font-semibold text-slate-700">Adaptive-P（ST 1.16）</div>
                    <div className="mt-1 grid grid-cols-2 gap-1.5">
                      <label className="block">
                        <span className="text-[10px] text-slate-500">Target (0=关)</span>
                        <input
                          type="number"
                          min={0}
                          max={0.99}
                          step={0.05}
                          value={generationConfig.adaptiveTarget ?? 0}
                          onChange={(e) => {
                            const v = Number(e.target.value);
                            setGenerationConfig((prev) => ({ ...prev, presetId: 'custom', adaptiveTarget: v > 0 && v < 1 ? v : undefined }));
                          }}
                          className="mt-0.5 w-full rounded border border-slate-200 bg-white px-1.5 py-1 font-mono text-[11px]"
                        />
                      </label>
                      <label className="block">
                        <span className="text-[10px] text-slate-500">Decay</span>
                        <input
                          type="number"
                          min={0}
                          max={0.99}
                          step={0.05}
                          value={generationConfig.adaptiveDecay ?? 0.9}
                          onChange={(e) => {
                            const v = Number(e.target.value);
                            setGenerationConfig((prev) => ({ ...prev, presetId: 'custom', adaptiveDecay: Number.isFinite(v) ? Math.min(0.99, Math.max(0, v)) : undefined }));
                          }}
                          className="mt-0.5 w-full rounded border border-slate-200 bg-white px-1.5 py-1 font-mono text-[11px]"
                        />
                      </label>
                    </div>
                  </div>
                </div>

                <div className="rounded-lg border border-rose-100 bg-white/80 p-2 space-y-1.5">
                  <div className="font-semibold text-slate-700">OpenRouter 供应商过滤（ST 1.17，逗号分隔）</div>
                  <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
                    <label className="block">
                      <span className="text-[10px] text-slate-500">优先供应商白名单（order）</span>
                      <input
                        type="text"
                        value={(generationConfig.openRouterProviders || []).join(', ')}
                        onChange={(e) => {
                          const list = e.target.value.split(/[,，]+/).map((s) => s.trim()).filter(Boolean);
                          setGenerationConfig((prev) => ({ ...prev, openRouterProviders: list.length ? list : undefined }));
                        }}
                        placeholder="如 Anthropic, DeepInfra, Fireworks"
                        className="mt-0.5 w-full rounded border border-slate-200 bg-white px-2 py-1 text-[11px]"
                      />
                    </label>
                    <label className="block">
                      <span className="text-[10px] text-slate-500">屏蔽供应商黑名单（ignore）</span>
                      <input
                        type="text"
                        value={(generationConfig.openRouterIgnoreProviders || []).join(', ')}
                        onChange={(e) => {
                          const list = e.target.value.split(/[,，]+/).map((s) => s.trim()).filter(Boolean);
                          setGenerationConfig((prev) => ({ ...prev, openRouterIgnoreProviders: list.length ? list : undefined }));
                        }}
                        placeholder="如 Azure, Novita"
                        className="mt-0.5 w-full rounded border border-slate-200 bg-white px-2 py-1 text-[11px]"
                      />
                    </label>
                  </div>
                  <label className="flex items-center gap-2 text-[10px] text-slate-600 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={generationConfig.openRouterAllowFallbacks !== false}
                      onChange={(e) => setGenerationConfig((prev) => ({ ...prev, openRouterAllowFallbacks: e.target.checked ? undefined : false }))}
                      className="rounded accent-rose-500"
                    />
                    允许指定节点不可用时自动回退其他节点（allow_fallbacks）
                  </label>
                </div>

                <div className="flex items-center justify-between gap-2 rounded-lg border border-rose-100 bg-white/80 p-2">
                  <div>
                    <div className="font-semibold text-slate-700">工具调用最大递归轮次（ST 1.18）</div>
                    <div className="text-[10px] text-slate-500">限制单回合 MCP / 硬件工具连续调用上限，防止死循环。</div>
                  </div>
                  <input
                    type="number"
                    min={1}
                    max={10}
                    step={1}
                    value={generationConfig.toolCallingMaxRounds ?? 5}
                    onChange={(e) => {
                      const v = Math.min(10, Math.max(1, Math.round(Number(e.target.value) || 5)));
                      setGenerationConfig((prev) => ({ ...prev, toolCallingMaxRounds: v }));
                    }}
                    className="w-16 rounded-lg border border-rose-200 bg-white px-2 py-1 text-center font-mono text-xs font-bold text-rose-600"
                  />
                </div>
              </div>
            </details>

            <div>
              <div className="flex items-center justify-between text-xs">
                <span className="font-semibold text-slate-700">最大输出 Tokens</span>
                <span className="rounded-lg border border-pink-200 bg-white px-2 py-0.5 font-mono text-[11px] font-bold text-pink-600 shadow-xs">
                  {generationConfig.maxTokens} tokens
                </span>
              </div>
              <input
                aria-label="酒馆最大输出 Tokens"
                type="range"
                min="128"
                max="65536"
                step="64"
                value={generationConfig.maxTokens}
                onChange={(event) => updateGenerationValue('maxTokens', Number(event.target.value))}
                className="mt-2 w-full accent-pink-500 cursor-pointer"
              />
              <div className="mt-1.5 flex flex-wrap gap-1">
                {[2048, 4096, 8192, 16384, 32768, 65536].map((presetTok) => (
                  <button
                    key={presetTok}
                    type="button"
                    onClick={() => updateGenerationValue('maxTokens', presetTok)}
                    className={`rounded-md px-1.5 py-0.5 font-mono text-[9.5px] font-bold transition ${
                      generationConfig.maxTokens === presetTok
                        ? 'bg-pink-500 text-white'
                        : 'border border-pink-200 bg-white text-pink-700 hover:bg-pink-50'
                    }`}
                  >
                    {presetTok >= 1024 ? `${Math.round(presetTok / 1024)}K` : presetTok}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <label htmlFor="tavern-context-window" className="block text-xs font-semibold text-slate-700">模型上下文上限</label>
              <select
                id="tavern-context-window"
                aria-label="酒馆模型上下文上限"
                value={generationConfig.contextWindowTokens}
                onChange={(event) => updateGenerationValue('contextWindowTokens', Number(event.target.value))}
                className="mt-1.5 w-full rounded-xl border border-pink-100 bg-white px-3 py-2 text-xs text-slate-800 outline-none focus:border-pink-400 focus:ring-2 focus:ring-pink-200/50 transition"
              >
                {[8192, 16384, 32768, 65536, 131072, 262144, 524288, 1048576].map((tokens) => (
                  <option key={tokens} value={tokens}>
                    {tokens >= 1048576 ? '1,048,576 tokens (1M 上下文)' : `${tokens.toLocaleString()} tokens (${(tokens / 1024).toFixed(0)}K)`}
                  </option>
                ))}
              </select>
              <p className="mt-1 text-[10px] text-slate-500">选择当前模型支持的上下文长度（如 DeepSeek/Claude/Qwen 支持 64K~128K+），系统会自动预留输出空间并按需容纳更多历史消息与世界书。</p>
            </div>

            <div>
              <div className="flex items-center justify-between text-xs">
                <span className="font-semibold text-slate-700">历史消息安全扫描上限</span>
                <span className="rounded-lg border border-pink-200 bg-white px-2 py-0.5 font-mono text-[11px] font-bold text-pink-600 shadow-xs">
                  {generationConfig.historyMessages} 条
                </span>
              </div>
              <input
                aria-label="酒馆历史消息安全上限"
                type="range"
                min="20"
                max="2000"
                step="20"
                value={generationConfig.historyMessages}
                onChange={(event) => updateGenerationValue('historyMessages', Number(event.target.value))}
                className="mt-2 w-full accent-pink-500 cursor-pointer"
              />
              <p className="mt-1 text-[10px] text-slate-500">结合 128K~1M 长上下文模型（如火山豆包 1M、Kimi 1M），可安全容纳上千条历史对话，让长剧本超强连贯不失忆。</p>
            </div>
            <div className="space-y-2 rounded-xl border border-pink-100/80 bg-pink-50/30 p-3">
              <div className="text-[11px] font-bold text-slate-700">SillyTavern 1.19 输出与思维链控制</div>
              <label className="flex items-center gap-2 text-[10.5px] font-semibold text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={generationConfig.trimIncompleteSentences === true}
                  onChange={(event) => setGenerationConfig((prev) => ({
                    ...prev,
                    trimIncompleteSentences: event.target.checked || undefined,
                  }))}
                  className="h-3.5 w-3.5 rounded accent-pink-500"
                />
                自动修剪截断半句（trim_sentences：输出撞到 maxTokens 时回退到上一个完整句号）
              </label>
              <label className="flex items-center gap-2 text-[10.5px] font-semibold text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={generationConfig.reasoningAddToPrompts === true}
                  onChange={(event) => setGenerationConfig((prev) => ({
                    ...prev,
                    reasoningAddToPrompts: event.target.checked || undefined,
                  }))}
                  className="h-3.5 w-3.5 rounded accent-purple-500"
                />
                思维链回传 Prompt（将最近 N 轮助手 &lt;think&gt; 带回上下文，增强推理连贯性）
              </label>
              {generationConfig.reasoningAddToPrompts && (
                <div className="flex items-center gap-2 pl-5 text-[10px] text-slate-600">
                  <span>回传最近轮数：</span>
                  <input
                    type="number"
                    min={1}
                    max={10}
                    value={generationConfig.reasoningMaxAdditions ?? 1}
                    onChange={(event) => setGenerationConfig((prev) => ({
                      ...prev,
                      reasoningMaxAdditions: Math.min(10, Math.max(1, Math.round(Number(event.target.value) || 1))),
                    }))}
                    className="w-16 rounded-lg border border-purple-200 bg-white px-2 py-0.5 text-center font-mono text-xs text-slate-800"
                  />
                  <span className="text-slate-400">轮（1-10）</span>
                </div>
              )}
              <label className="flex items-center gap-2 text-[10.5px] font-semibold text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={generationConfig.autoContinueEnabled === true}
                  onChange={(event) => setGenerationConfig((prev) => ({
                    ...prev,
                    autoContinueEnabled: event.target.checked || undefined,
                  }))}
                  className="h-3.5 w-3.5 rounded accent-rose-500"
                />
                长文自动续写（auto_continue：输出截断或低于目标字数时自动无缝续写）
              </label>
              {generationConfig.autoContinueEnabled && (
                <div className="flex flex-wrap items-center gap-3 pl-5 text-[10px] text-slate-600">
                  <label className="flex items-center gap-1">
                    <span>目标字数：</span>
                    <input
                      type="number"
                      min={0}
                      max={4000}
                      step={100}
                      value={generationConfig.autoContinueTargetChars ?? 0}
                      onChange={(event) => setGenerationConfig((prev) => ({
                        ...prev,
                        autoContinueTargetChars: Math.min(4000, Math.max(0, Math.round(Number(event.target.value) || 0))),
                      }))}
                      className="w-20 rounded-lg border border-rose-200 bg-white px-2 py-0.5 text-center font-mono text-xs text-slate-800"
                    />
                    <span className="text-slate-400">（0=仅截断时）</span>
                  </label>
                  <label className="flex items-center gap-1">
                    <span>最多续写：</span>
                    <input
                      type="number"
                      min={1}
                      max={3}
                      value={generationConfig.autoContinueMaxSteps ?? 2}
                      onChange={(event) => setGenerationConfig((prev) => ({
                        ...prev,
                        autoContinueMaxSteps: Math.min(3, Math.max(1, Math.round(Number(event.target.value) || 2))),
                      }))}
                      className="w-14 rounded-lg border border-rose-200 bg-white px-2 py-0.5 text-center font-mono text-xs text-slate-800"
                    />
                    <span className="text-slate-400">轮</span>
                  </label>
                </div>
              )}

              <div className="mt-2 space-y-2 border-t border-rose-200/70 pt-2">
                <span className="block text-[10px] font-black text-rose-800">续写、空发送与阅读体验（ST 1.19）</span>
                <label className="flex items-center gap-2 text-[10.5px] font-semibold text-slate-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={generationConfig.continuePrefill === true}
                    onChange={(event) => setGenerationConfig((prev) => ({
                      ...prev,
                      continuePrefill: event.target.checked || undefined,
                    }))}
                    className="h-3.5 w-3.5 rounded accent-rose-500"
                  />
                  续写使用末尾预填（continue_prefill：直接将未完成回复作为 assistant 预填，不额外追加催促消息）
                </label>
                <div className="flex flex-wrap items-center gap-3 text-[10px] text-slate-600">
                  <label className="flex items-center gap-1.5">
                    <span>续写拼接分隔符：</span>
                    <select
                      value={generationConfig.continuePostfix || 'none'}
                      onChange={(event) => setGenerationConfig((prev) => ({
                        ...prev,
                        continuePostfix: event.target.value as TavernGenerationConfig['continuePostfix'],
                      }))}
                      className="rounded-lg border border-rose-200 bg-white px-2 py-0.5 text-[10px] font-semibold text-slate-800"
                    >
                      <option value="none">紧接无缝拼接</option>
                      <option value="space">空格</option>
                      <option value="newline">单换行 (\n)</option>
                      <option value="double_newline">分段双换行 (\n\n)</option>
                    </select>
                  </label>
                </div>
                <div className="flex flex-wrap items-center gap-2 text-[10px] text-slate-600">
                  <label className="flex items-center gap-1.5">
                    <span>空输入框点击发送：</span>
                    <select
                      value={generationConfig.sendIfEmptyMode || 'off'}
                      onChange={(event) => setGenerationConfig((prev) => ({
                        ...prev,
                        sendIfEmptyMode: event.target.value as TavernGenerationConfig['sendIfEmptyMode'],
                      }))}
                      className="rounded-lg border border-rose-200 bg-white px-2 py-0.5 text-[10px] font-semibold text-slate-800"
                    >
                      <option value="off">关闭（默认）</option>
                      <option value="nudge">发送自定义推进语</option>
                      <option value="silent">静默推进剧情（不插用户气泡）</option>
                      <option value="continue">续写最后一条 AI 回复（continue_on_send）</option>
                    </select>
                  </label>
                  {generationConfig.sendIfEmptyMode === 'nudge' && (
                    <input
                      type="text"
                      value={generationConfig.sendIfEmptyText ?? '[Continue]'}
                      onChange={(event) => setGenerationConfig((prev) => ({
                        ...prev,
                        sendIfEmptyText: event.target.value,
                      }))}
                      placeholder="[Continue]"
                      className="w-36 rounded-lg border border-rose-200 bg-white px-2 py-0.5 text-[10px] text-slate-800"
                    />
                  )}
                </div>
                <div className="grid grid-cols-1 gap-2 pt-0.5 sm:grid-cols-2">
                  <label className="block text-[10px] text-slate-600">
                    <span className="font-semibold text-slate-700">全局默认续写指令（预设未配时兜底）</span>
                    <input
                      type="text"
                      maxLength={1500}
                      value={generationConfig.customContinuePrompt ?? ''}
                      onChange={(event) => setGenerationConfig((prev) => ({
                        ...prev,
                        customContinuePrompt: event.target.value || undefined,
                      }))}
                      placeholder="留空用内置默认；支持 {{char}} / {{user}}"
                      className="mt-1 w-full rounded-lg border border-rose-200 bg-white px-2.5 py-1 text-[10px] text-slate-800 placeholder-slate-400"
                    />
                  </label>
                  <label className="block text-[10px] text-slate-600">
                    <span className="font-semibold text-slate-700">全局默认「代我回复」指令（Impersonate 兜底）</span>
                    <input
                      type="text"
                      maxLength={1500}
                      value={generationConfig.customImpersonationPrompt ?? ''}
                      onChange={(event) => setGenerationConfig((prev) => ({
                        ...prev,
                        customImpersonationPrompt: event.target.value || undefined,
                      }))}
                      placeholder="留空用内置默认；支持 {{char}} / {{user}}"
                      className="mt-1 w-full rounded-lg border border-rose-200 bg-white px-2.5 py-1 text-[10px] text-slate-800 placeholder-slate-400"
                    />
                  </label>
                  <label className="block text-[10px] text-slate-600 sm:col-span-2">
                    <span className="font-semibold text-slate-700">「代我回复」开头预填（ST 1.19 assistant_impersonation）</span>
                    <input
                      type="text"
                      maxLength={1000}
                      value={generationConfig.assistantImpersonationPrefill ?? ''}
                      onChange={(event) => setGenerationConfig((prev) => ({
                        ...prev,
                        assistantImpersonationPrefill: event.target.value || undefined,
                      }))}
                      placeholder="例如：*我微微一笑，看着{{char}}说：“  （留空则自由发挥）"
                      className="mt-1 w-full rounded-lg border border-rose-200 bg-white px-2.5 py-1 text-[10px] text-slate-800 placeholder-slate-400"
                    />
                  </label>
                  <label className="flex items-center gap-2 text-[10px] text-slate-600 sm:col-span-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={generationConfig.impersonateLastUserPrefix === true}
                      onChange={(event) => setGenerationConfig((prev) => ({
                        ...prev,
                        impersonateLastUserPrefix: event.target.checked ? true : undefined,
                      }))}
                      className="rounded accent-rose-500"
                    />
                    <span className="font-semibold text-slate-700">代写保留草稿前缀（ST 1.18 Last User Message Prefix）</span>
                    <span className="text-slate-400">输入框已有半句时，代写自动接着往下续写</span>
                  </label>
                </div>
                <div className="grid grid-cols-1 gap-2 rounded-xl border border-rose-100/80 bg-white/80 p-2.5 sm:grid-cols-2">
                  <div className="space-y-1">
                    <div className="flex items-center justify-between text-[10px] font-semibold text-slate-700">
                      <span>单次并行生成候选数（ST n）</span>
                      <span className="font-mono text-rose-600">{generationConfig.candidateCount ?? 1} 条</span>
                    </div>
                    <div className="grid grid-cols-4 gap-1">
                      {[1, 2, 3, 4].map((count) => {
                        const active = (generationConfig.candidateCount ?? 1) === count;
                        return (
                          <button
                            key={count}
                            type="button"
                            onClick={() => setGenerationConfig((prev) => ({
                              ...prev,
                              candidateCount: count > 1 ? count : undefined,
                            }))}
                            className={`rounded-lg border py-1 text-[10px] font-black transition ${
                              active
                                ? 'border-rose-400 bg-rose-500 text-white'
                                : 'border-rose-100 bg-white text-slate-600 hover:border-rose-300'
                            }`}
                          >
                            {count === 1 ? '1 (默认)' : `${count} 条`}
                          </button>
                        );
                      })}
                    </div>
                    <div className="text-[8.5px] text-slate-400">设为 2~4 时每次发送自动并行生成多条 Swipe 候选取用（附魔硬件卡除外）</div>
                  </div>
                  <label className="block space-y-1 text-[10px] text-slate-600">
                    <div className="flex items-center justify-between font-semibold text-slate-700">
                      <span>首屏默认渲染楼层（chat_truncation）</span>
                      <span className="font-mono text-rose-600">{generationConfig.chatDisplayTruncation ?? 50} 层</span>
                    </div>
                    <input
                      type="range"
                      min={20}
                      max={500}
                      step={10}
                      value={generationConfig.chatDisplayTruncation ?? 50}
                      onChange={(event) => setGenerationConfig((prev) => ({
                        ...prev,
                        chatDisplayTruncation: Number(event.target.value),
                      }))}
                      className="w-full accent-rose-500"
                    />
                    <div className="text-[8.5px] text-slate-400">数值越小长对话越省内存流畅，更早消息可点顶部按钮随时展开</div>
                  </label>
                  <label className="block space-y-1 text-[10px] text-slate-600 sm:col-span-2">
                    <div className="flex items-center justify-between font-semibold text-slate-700">
                      <span>多世界书全局总预算封顶（ST world_info_budget_cap）</span>
                      <span className="font-mono text-rose-600">
                        {generationConfig.worldbookGlobalTokenCap ? `${generationConfig.worldbookGlobalTokenCap} Tokens` : '不限（按各书独立预算）'}
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={16384}
                      step={512}
                      value={generationConfig.worldbookGlobalTokenCap ?? 0}
                      onChange={(event) => {
                        const v = Number(event.target.value);
                        setGenerationConfig((prev) => ({
                          ...prev,
                          worldbookGlobalTokenCap: v > 0 ? v : undefined,
                        }));
                      }}
                      className="w-full accent-rose-500"
                    />
                    <div className="text-[8.5px] text-slate-400">同时启用多本共享世界书时防止设定挤爆对话历史（标有「免预算」的核心条目仍受保护）</div>
                  </label>
                  <label className="block space-y-1 text-[10px] text-slate-600">
                    <span className="font-semibold text-slate-700">立绘情绪识别引擎（ST expressions）</span>
                    <select
                      value={generationConfig.emotionClassifierMode || 'local'}
                      onChange={(event) => setGenerationConfig((prev) => ({
                        ...prev,
                        emotionClassifierMode: event.target.value === 'llm' ? 'llm' : undefined,
                      }))}
                      className="w-full rounded-lg border border-rose-200 bg-white px-2 py-1 text-[10px] font-semibold text-slate-700"
                    >
                      <option value="local">本地关键词/标签极速识别（默认，零额外消耗）</option>
                      <option value="llm">AI 语义单字精准分类（适合文言/含蓄描写）</option>
                    </select>
                  </label>
                  <label className="block space-y-1 text-[10px] text-slate-600">
                    <span className="font-semibold text-slate-700">默认兜底表情（fallback_expression）</span>
                    <select
                      value={generationConfig.fallbackEmotion || 'neutral'}
                      onChange={(event) => setGenerationConfig((prev) => ({
                        ...prev,
                        fallbackEmotion: event.target.value === 'neutral' ? undefined : event.target.value as TavernGenerationConfig['fallbackEmotion'],
                      }))}
                      className="w-full rounded-lg border border-rose-200 bg-white px-2 py-1 text-[10px] font-semibold text-slate-700"
                    >
                      <option value="neutral">😐 平静 / 默认</option>
                      <option value="smile">😊 微笑 / 愉悦</option>
                      <option value="blush">😳 害羞 / 脸红</option>
                      <option value="smug">😏 戏谑 / 坏笑</option>
                      <option value="sad">🥺 委屈 / 泪光</option>
                      <option value="angry">😠 薄怒 / 严厉</option>
                      <option value="shocked">😲 震惊 / 错愕</option>
                      <option value="aroused">🥵 动情 / 沉沦</option>
                    </select>
                  </label>
                </div>
                <div className="grid grid-cols-1 gap-1.5 pt-0.5 sm:grid-cols-2">
                  <label className="flex items-center gap-2 text-[10.5px] font-semibold text-slate-700 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={generationConfig.quickContinue === true}
                      onChange={(event) => setGenerationConfig((prev) => ({
                        ...prev,
                        quickContinue: event.target.checked || undefined,
                      }))}
                      className="h-3.5 w-3.5 rounded accent-rose-500"
                    />
                    输入栏常驻一键「续写」按钮（quick_continue）
                  </label>
                  <label className="flex items-center gap-2 text-[10.5px] font-semibold text-slate-700 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={generationConfig.quickImpersonate === true}
                      onChange={(event) => setGenerationConfig((prev) => ({
                        ...prev,
                        quickImpersonate: event.target.checked || undefined,
                      }))}
                      className="h-3.5 w-3.5 rounded accent-rose-500"
                    />
                    输入栏常驻一键「代写」按钮（quick_impersonate）
                  </label>
                  <label className="flex items-center gap-2 text-[10.5px] font-semibold text-slate-700 cursor-pointer sm:col-span-2">
                    <input
                      type="checkbox"
                      checked={generationConfig.continueOnSend === true}
                      onChange={(event) => setGenerationConfig((prev) => ({
                        ...prev,
                        continueOnSend: event.target.checked || undefined,
                      }))}
                      className="h-3.5 w-3.5 rounded accent-rose-500"
                    />
                    空输入框发送/回车自动触发「继续续写」（ST continue_on_send，单手追更）
                  </label>
                  <label className="flex items-center gap-2 text-[10.5px] font-semibold text-slate-700 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={generationConfig.enableMdHotkeys !== false}
                      onChange={(event) => setGenerationConfig((prev) => ({
                        ...prev,
                        enableMdHotkeys: event.target.checked ? undefined : false,
                      }))}
                      className="h-3.5 w-3.5 rounded accent-rose-500"
                    />
                    输入框 Markdown 快捷键（Ctrl+B/I/U/K/Shift+~）
                  </label>
                  <label className="flex items-center gap-2 text-[10.5px] font-semibold text-slate-700 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={generationConfig.reasoningAutoExpand === true}
                      onChange={(event) => setGenerationConfig((prev) => ({
                        ...prev,
                        reasoningAutoExpand: event.target.checked || undefined,
                      }))}
                      className="h-3.5 w-3.5 rounded accent-rose-500"
                    />
                    思维链思考块默认展开（reasoning.auto_expand）
                  </label>
                  <div className="sm:col-span-2 rounded-2xl border border-indigo-100 bg-indigo-50/45 p-2.5 space-y-2">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-[10.5px] font-black text-indigo-800">🧠 思考链自定义模板与上下文回灌（ST staging）</span>
                      <label className="inline-flex items-center gap-1 text-[10px] font-bold text-slate-600">
                        <span>回灌轮数</span>
                        <select
                          value={reasoningTemplate.includeInContextDepth}
                          onChange={(e) => setReasoningTemplate(saveTavernReasoningTemplateConfig({ includeInContextDepth: Number(e.target.value) }))}
                          className="rounded-lg border border-indigo-200 bg-white px-1.5 py-0.5 text-[10px] font-mono text-indigo-700"
                        >
                          <option value={0}>不回灌</option>
                          <option value={1}>最近 1 轮</option>
                          <option value={2}>最近 2 轮</option>
                          <option value={3}>最近 3 轮</option>
                        </select>
                      </label>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <select
                        value={reasoningTemplate.presetId}
                        onChange={(e) => setReasoningTemplate(saveTavernReasoningTemplateConfig({ presetId: e.target.value as TavernReasoningPresetId }))}
                        className="rounded-xl border border-indigo-200 bg-white px-2.5 py-1 text-[10px] font-bold text-slate-700 outline-none"
                      >
                        <option value="auto">自动按模型匹配（DeepSeek/Qwen/Gemini/Claude/Gemma 4/Harmony）</option>
                        <option value="think_xml">XML &lt;think&gt;...&lt;/think&gt;</option>
                        <option value="thought_xml">XML &lt;thought&gt;...&lt;/thought&gt;</option>
                        <option value="gemma4">Gemma 4 (&lt;|channel&gt;thought...&lt;channel|&gt;)</option>
                        <option value="openai_harmony">OpenAI Harmony (&lt;|channel|&gt;analysis → final)</option>
                        <option value="zh_bracket">中文方括号 [思考]...[/思考]</option>
                        <option value="custom">自定义起止标签</option>
                      </select>
                      {reasoningTemplate.presetId === 'custom' && (
                        <div className="flex items-center gap-1.5">
                          <input
                            type="text"
                            value={reasoningTemplate.prefix}
                            onChange={(e) => setReasoningTemplate(saveTavernReasoningTemplateConfig({ prefix: e.target.value }))}
                            placeholder="起始标签"
                            className="w-24 rounded-lg border border-indigo-200 bg-white px-2 py-1 font-mono text-[10px]"
                          />
                          <span className="text-[10px] text-slate-400">~</span>
                          <input
                            type="text"
                            value={reasoningTemplate.suffix}
                            onChange={(e) => setReasoningTemplate(saveTavernReasoningTemplateConfig({ suffix: e.target.value }))}
                            placeholder="结束标签"
                            className="w-24 rounded-lg border border-indigo-200 bg-white px-2 py-1 font-mono text-[10px]"
                          />
                        </div>
                      )}
                    </div>
                  </div>
                  <label className="flex items-center gap-2 text-[10.5px] font-semibold text-slate-700 cursor-pointer sm:col-span-2">
                    <input
                      type="checkbox"
                      checked={generationConfig.showMessageTokenCount !== false}
                      onChange={(event) => setGenerationConfig((prev) => ({
                        ...prev,
                        showMessageTokenCount: event.target.checked ? undefined : false,
                      }))}
                      className="h-3.5 w-3.5 rounded accent-rose-500"
                    />
                    消息底部显示估算 Token 数与生成耗时（message_token_count_enabled）
                  </label>
                  <label className="flex items-center gap-2 text-[10.5px] font-semibold text-slate-700 cursor-pointer sm:col-span-2">
                    <input
                      type="checkbox"
                      checked={generationConfig.touchSwipeGestures !== false}
                      onChange={(event) => setGenerationConfig((prev) => ({
                        ...prev,
                        touchSwipeGestures: event.target.checked ? undefined : false,
                      }))}
                      className="h-3.5 w-3.5 rounded accent-rose-500"
                    />
                    最后一条 AI 气泡左右滑动切换候选回复 / 左滑触发重生成（Touch Swipe Gestures）
                  </label>
                  <label className="flex items-center gap-2 text-[10.5px] font-semibold text-slate-700 cursor-pointer sm:col-span-2">
                    <input
                      type="checkbox"
                      checked={generationConfig.doubleTapEditMessage !== false}
                      onChange={(event) => setGenerationConfig((prev) => ({
                        ...prev,
                        doubleTapEditMessage: event.target.checked ? undefined : false,
                      }))}
                      className="h-3.5 w-3.5 rounded accent-rose-500"
                    />
                    双击消息气泡正文直接进入编辑模式（Double-Tap Quick Edit）
                  </label>
                  <label className="flex items-center gap-2 text-[10.5px] font-semibold text-slate-700 cursor-pointer sm:col-span-2">
                    <input
                      type="checkbox"
                      checked={generationConfig.collapseLongOldMessages !== false}
                      onChange={(event) => setGenerationConfig((prev) => ({
                        ...prev,
                        collapseLongOldMessages: event.target.checked ? undefined : false,
                      }))}
                      className="h-3.5 w-3.5 rounded accent-rose-500"
                    />
                    自动折叠历史超长楼层（&gt;1200 字的普通／沉浸正文可一键展开；HTML 沙盒卡除外）
                  </label>
                  <label className="flex items-center gap-2 text-[10.5px] font-semibold text-slate-700 cursor-pointer sm:col-span-2">
                    <input
                      type="checkbox"
                      checked={generationConfig.collapseCodeBlocks === true}
                      onChange={(event) => setGenerationConfig((prev) => ({
                        ...prev,
                        collapseCodeBlocks: event.target.checked || undefined,
                      }))}
                      className="h-3.5 w-3.5 rounded accent-rose-500"
                    />
                    长代码块默认折叠（ST collapse_code_blocks：超过 6 行的代码/JSON 块自带展开与复制栏）
                  </label>
                  <label className="flex items-center gap-2 text-[10.5px] font-semibold text-slate-700 cursor-pointer sm:col-span-2">
                    <input
                      type="checkbox"
                      checked={generationConfig.expandMessageActions === true}
                      onChange={(event) => setGenerationConfig((prev) => ({
                        ...prev,
                        expandMessageActions: event.target.checked || undefined,
                      }))}
                      className="h-3.5 w-3.5 rounded accent-rose-500"
                    />
                    常驻展开气泡扩展操作栏（ST expand_message_actions：免点 ⋯ 直达编辑/收藏/分支等）
                  </label>
                  <label className="flex items-center gap-2 text-[10.5px] font-semibold text-slate-700 cursor-pointer sm:col-span-2">
                    <input
                      type="checkbox"
                      checked={generationConfig.streamFadeIn === true}
                      onChange={(event) => setGenerationConfig((prev) => ({
                        ...prev,
                        streamFadeIn: event.target.checked || undefined,
                      }))}
                      className="h-3.5 w-3.5 rounded accent-rose-500"
                    />
                    流式回复柔和淡入动效（stream_fade_in，自动尊重系统减弱动画偏好）
                  </label>
                  <label className="flex items-center gap-2 text-[10.5px] font-semibold text-slate-700 cursor-pointer sm:col-span-2">
                    <input
                      type="checkbox"
                      defaultChecked={isTavernHapticsEnabled()}
                      onChange={(event) => {
                        setTavernHapticsEnabled(event.target.checked);
                        if (event.target.checked) HapticEngine.light();
                      }}
                      className="h-3.5 w-3.5 rounded accent-rose-500"
                    />
                    手机机身触觉震动反馈（滑动切 Swipe、急停重击、微脉冲同步震动）
                  </label>
                  <label className="flex items-center gap-2 text-[10.5px] font-semibold text-slate-700 cursor-pointer sm:col-span-2">
                    <input
                      type="checkbox"
                      checked={generationConfig.worldInfoOverflowAlert !== false}
                      onChange={(event) => setGenerationConfig((prev) => ({
                        ...prev,
                        worldInfoOverflowAlert: event.target.checked ? undefined : false,
                      }))}
                      className="h-3.5 w-3.5 rounded accent-rose-500"
                    />
                    世界书预算溢出告警条（条目超出 Token 预算被裁切时弹出提醒，ST world_info_overflow_alert）
                  </label>
                  <label className="flex items-center gap-2 text-[10.5px] font-semibold text-slate-700 cursor-pointer sm:col-span-2">
                    <input
                      type="checkbox"
                      checked={generationConfig.multiBubbleImMode === true}
                      onChange={(event) => setGenerationConfig((prev) => ({
                        ...prev,
                        multiBubbleImMode: event.target.checked || undefined,
                      }))}
                      className="h-3.5 w-3.5 rounded accent-rose-500"
                    />
                    💬 即时聊天连发多气泡展示（按空行将 AI 普通多段回复拆为连续短气泡，不改动历史）
                  </label>
                  <label className="flex items-center gap-2 text-[10.5px] font-semibold text-slate-700 cursor-pointer sm:col-span-2">
                    <input
                      type="checkbox"
                      checked={generationConfig.autoGenerateInlineSceneImages === true}
                      onChange={(event) => setGenerationConfig((prev) => ({
                        ...prev,
                        autoGenerateInlineSceneImages: event.target.checked || undefined,
                      }))}
                      className="h-3.5 w-3.5 rounded accent-rose-500"
                    />
                    🎨 检测到 AI 正文内嵌 [IMG: ...] / &lt;scene_img&gt; 标签时自动调用生图（关闭时仍可手点卡片生图）
                  </label>

                  <div className="sm:col-span-2 grid grid-cols-1 gap-2 sm:grid-cols-2 rounded-2xl border border-pink-100 bg-pink-50/35 p-2.5">
                    <label className="text-[10px] font-bold text-slate-700">
                      玩家发言宏展开（ST replace_macro_in_input）
                      <select
                        value={generationConfig.expandUserInputMacros || 'off'}
                        onChange={(e) => {
                          const v = e.target.value as 'off' | 'prompt_only' | 'display_and_prompt';
                          setGenerationConfig((prev) => ({ ...prev, expandUserInputMacros: v === 'off' ? undefined : v }));
                        }}
                        className="mt-1 w-full rounded-xl border border-pink-200 bg-white px-2.5 py-1.5 text-[10.5px] text-slate-800"
                      >
                        <option value="off">关闭（玩家消息保持原文）</option>
                        <option value="prompt_only">仅发送给模型时展开（界面保留原宏）</option>
                        <option value="display_and_prompt">展示与发送同步展开（如 {'{{roll::1d20}}'}）</option>
                      </select>
                    </label>
                    <label className="text-[10px] font-bold text-slate-700">
                      🚩 定时无感检查点间隔（Auto-Checkpoint）
                      <select
                        value={generationConfig.autoCheckpointInterval ?? 0}
                        onChange={(e) => {
                          const v = Number(e.target.value);
                          setGenerationConfig((prev) => ({ ...prev, autoCheckpointInterval: v >= 5 ? v : undefined }));
                        }}
                        className="mt-1 w-full rounded-xl border border-pink-200 bg-white px-2.5 py-1.5 text-[10.5px] text-slate-800"
                      >
                        <option value={0}>关闭（仅手动打存档点）</option>
                        <option value={10}>每 10 轮自动保存检查点</option>
                        <option value={15}>每 15 轮自动保存检查点</option>
                        <option value={20}>每 20 轮自动保存检查点</option>
                        <option value={30}>每 30 轮自动保存检查点</option>
                      </select>
                    </label>
                    <label className="text-[10px] font-bold text-slate-700 sm:col-span-2">
                      📜 Story String / Context Template 角色设定拼装模板
                      <select
                        value={generationConfig.storyStringTemplateId || 'default'}
                        onChange={(e) => {
                          const v = e.target.value as TavernStoryStringTemplateId;
                          setGenerationConfig((prev) => ({ ...prev, storyStringTemplateId: v === 'default' ? undefined : v }));
                        }}
                        className="mt-1 w-full rounded-xl border border-pink-200 bg-white px-2.5 py-1.5 text-[10.5px] text-slate-800"
                      >
                        {TAVERN_STORY_STRING_PRESETS.map((tpl) => (
                          <option key={tpl.id} value={tpl.id}>{tpl.name} — {tpl.description}</option>
                        ))}
                        <option value="custom">自定义 Story String 模板…</option>
                      </select>
                    </label>
                    {generationConfig.storyStringTemplateId === 'custom' && (
                      <textarea
                        rows={4}
                        value={generationConfig.customStoryStringTemplate || TAVERN_STORY_STRING_PRESETS[0].template}
                        onChange={(e) => setGenerationConfig((prev) => ({
                          ...prev,
                          customStoryStringTemplate: e.target.value.slice(0, 3000),
                        }))}
                        placeholder="支持 {{#if description}}...{{/if}}、{{char}}、{{user}}、{{personality}}、{{scenario}}、{{persona}}、{{mesExamples}}"
                        className="sm:col-span-2 w-full rounded-xl border border-pink-200 bg-white p-2 font-mono text-[10px] text-slate-800 outline-none focus:border-pink-400"
                      />
                    )}
                  </div>
                  {/* Wave 33: ST 1.19 官方系统提示词 & 采样器一键预设库 */}
                  <div className="sm:col-span-2 rounded-2xl border border-indigo-200/80 bg-indigo-50/40 p-3 space-y-2" data-st-official-presets-panel="true">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[10.5px] font-black text-indigo-900">📚 ST 1.19 官方采样器 &amp; 系统提示词一键模板库</span>
                      <span className="text-[9px] font-bold text-indigo-500">一键应用</span>
                    </div>
                    <div className="space-y-1">
                      <div className="text-[9.5px] font-bold text-slate-500">采样器预设（textgen 官方）</div>
                      <div className="flex flex-wrap gap-1.5">
                        {ST_OFFICIAL_SAMPLER_PRESETS.map((sp) => (
                          <button
                            key={sp.id}
                            type="button"
                            title={sp.description}
                            onClick={() => {
                              setGenerationConfig((prev) => ({
                                ...prev,
                                presetId: 'custom',
                                temperature: sp.temperature,
                                topP: sp.topP,
                                frequencyPenalty: sp.frequencyPenalty,
                                presencePenalty: sp.presencePenalty,
                              }));
                              HapticEngine.light();
                            }}
                            className="rounded-xl border border-indigo-200 bg-white px-2.5 py-1 text-[9.5px] font-bold text-indigo-800 hover:bg-indigo-100 active:scale-95 transition"
                          >
                            {sp.name} ({sp.temperature})
                          </button>
                        ))}
                      </div>
                    </div>
                    <div className="space-y-1">
                      <div className="text-[9.5px] font-bold text-slate-500">系统提示词预设（sysprompt 官方，一键写入并启用破甲预设库）</div>
                      <div className="flex flex-wrap gap-1.5">
                        {ST_OFFICIAL_SYSPROMPT_PRESETS.map((sys) => (
                          <button
                            key={sys.id}
                            type="button"
                            title={sys.description}
                            onClick={() => {
                              const jb = loadTavernJailbreakConfig();
                              const presetId = `st_official_${sys.id}`;
                              const nextPreset = {
                                id: presetId,
                                name: `ST 官方 · ${sys.name}`,
                                description: sys.description,
                                enabled: true,
                                postProcessing: 'semi_strict' as const,
                                entries: [{
                                  id: `${presetId}_main`,
                                  name: sys.name,
                                  enabled: true,
                                  role: 'system' as const,
                                  position: 'before_system' as const,
                                  depth: 0,
                                  order: 1,
                                  content: sys.content,
                                }],
                              };
                              const exists = jb.presets.some((p) => p.id === presetId);
                              const nextPresets = exists
                                ? jb.presets.map((p) => (p.id === presetId ? nextPreset : p))
                                : [nextPreset, ...jb.presets];
                              saveTavernJailbreakConfig({
                                ...jb,
                                enabled: true,
                                activePresetId: presetId,
                                presets: nextPresets,
                              });
                              HapticEngine.successTada();
                              alert(`已启用 ST 官方系统提示词模板「${sys.name}」（可在「预设」页进一步微调）`);
                            }}
                            className="rounded-xl border border-pink-200 bg-white px-2.5 py-1 text-[9.5px] font-bold text-pink-700 hover:bg-pink-50 active:scale-95 transition"
                          >
                            {sys.badge} · {sys.name.split(' (')[0]}
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>
                  {/* Wave 38: ST Master Import / Export 调教组合包 */}
                  <details className="sm:col-span-2 rounded-2xl border border-violet-200/80 bg-violet-50/40 px-3 py-2.5">
                    <summary className="cursor-pointer list-none flex items-center justify-between gap-2 text-[11px] font-black text-violet-900">
                      <span>📦 ST Master 调教组合包（一键打包导出 / 勾选合并导入）</span>
                      <span className="text-[9.5px] font-semibold text-violet-500">采样 + 破甲 + 思维链 + 全局正则 + QR</span>
                    </summary>
                    <div className="mt-2.5 space-y-2.5">
                      <p className="text-[10px] text-slate-600">
                        将当前酒馆全部核心调教配置打包为单份 <code>.json</code>，支持分享或跨设备迁移；导入前可逐项预览并只勾选需要合并的模块，未勾选项完全保留原状。
                      </p>
                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          onClick={async () => {
                            try {
                              const bundle = buildTavernMasterBundle({
                                generation: generationConfig,
                                jailbreak: loadTavernJailbreakConfig(),
                                reasoning: loadTavernReasoningTemplateConfig(),
                                regex: loadGlobalStRegexScripts(),
                                quickReplies: loadTavernQuickReplySets(),
                              });
                              const json = serializeTavernMasterBundle(bundle);
                              await exportTextFile(`phantouch-master-bundle-${new Date().toISOString().slice(0, 10)}.json`, json, {
                                dialogTitle: '导出 ST Master 调教组合包',
                              });
                              setMasterBundleNotice('🎉 已导出 ST Master 调教组合包（含采样、破甲、思维链、全局正则与 Quick Replies）');
                              HapticEngine.successTada();
                            } catch (err) {
                              setMasterBundleNotice(err instanceof Error ? err.message : '组合包导出失败');
                            }
                          }}
                          className="rounded-xl bg-violet-600 px-3 py-1.5 text-[10px] font-black text-white shadow-xs hover:bg-violet-700 active:scale-95 transition"
                        >
                          ⬇️ 一键导出 Master 组合包 (.json)
                        </button>
                        <label className="cursor-pointer rounded-xl border border-violet-200 bg-white px-3 py-1.5 text-[10px] font-black text-violet-700 hover:bg-violet-50 transition">
                          ⬆️ 选择组合包文件预览导入
                          <input
                            type="file"
                            accept=".json,application/json"
                            className="hidden"
                            onChange={async (e) => {
                              const file = e.target.files?.[0];
                              if (!file) return;
                              try {
                                const text = await file.text();
                                const parsed = parseTavernMasterBundle(text);
                                if (!parsed.ok) {
                                  setMasterBundlePreview(null);
                                  setMasterBundleNotice(`❌ ${parsed.error}`);
                                  return;
                                }
                                setMasterBundlePreview(parsed);
                                setMasterBundleSelection({
                                  generation: parsed.availableSections.includes('generation'),
                                  jailbreak: parsed.availableSections.includes('jailbreak'),
                                  reasoning: parsed.availableSections.includes('reasoning'),
                                  regex: parsed.availableSections.includes('regex'),
                                  quickReplies: parsed.availableSections.includes('quickReplies'),
                                });
                                setMasterBundleNotice(`已解析组合包「${parsed.bundle.name}」，请勾选要合并的模块后点击确认`);
                              } catch (err) {
                                setMasterBundleNotice(err instanceof Error ? err.message : '读取组合包文件失败');
                              } finally {
                                e.target.value = '';
                              }
                            }}
                          />
                        </label>
                      </div>
                      <div className="flex items-center gap-1.5">
                        <input
                          type="text"
                          value={masterBundlePaste}
                          onChange={(e) => setMasterBundlePaste(e.target.value)}
                          placeholder="或直接粘贴 Master 组合包 JSON 文本后点击解析…"
                          className="min-w-0 flex-1 rounded-xl border border-violet-200 bg-white px-2.5 py-1.5 text-[10px] text-slate-700 outline-none focus:border-violet-400"
                        />
                        <button
                          type="button"
                          onClick={() => {
                            const parsed = parseTavernMasterBundle(masterBundlePaste);
                            if (!parsed.ok) {
                              setMasterBundlePreview(null);
                              setMasterBundleNotice(`❌ ${parsed.error}`);
                              return;
                            }
                            setMasterBundlePreview(parsed);
                            setMasterBundleSelection({
                              generation: parsed.availableSections.includes('generation'),
                              jailbreak: parsed.availableSections.includes('jailbreak'),
                              reasoning: parsed.availableSections.includes('reasoning'),
                              regex: parsed.availableSections.includes('regex'),
                              quickReplies: parsed.availableSections.includes('quickReplies'),
                            });
                            setMasterBundleNotice(`已解析组合包「${parsed.bundle.name}」，请勾选要合并的模块后点击确认`);
                          }}
                          disabled={!masterBundlePaste.trim()}
                          className="shrink-0 rounded-xl border border-violet-200 bg-white px-2.5 py-1.5 text-[10px] font-bold text-violet-700 hover:bg-violet-50 disabled:opacity-40"
                        >
                          解析粘贴
                        </button>
                      </div>
                      {masterBundlePreview && (
                        <div className="rounded-xl border border-violet-200 bg-white p-2.5 space-y-2">
                          <div className="text-[10.5px] font-black text-slate-800">
                            待导入组合包：{masterBundlePreview.bundle.name}
                          </div>
                          <div className="flex flex-wrap gap-2 text-[10px]">
                            {([
                              ['generation', '🎛️ 采样与生成参数', masterBundlePreview.summary.hasGeneration],
                              ['jailbreak', `🛡️ 破甲预设 (${masterBundlePreview.summary.jailbreakPresetCount})`, masterBundlePreview.availableSections.includes('jailbreak')],
                              ['reasoning', '🧠 思维链模板', masterBundlePreview.summary.hasReasoning],
                              ['regex', `🧩 全局正则 (${masterBundlePreview.summary.regexCount} 条)`, masterBundlePreview.availableSections.includes('regex')],
                              ['quickReplies', `⚡ Quick Replies (${masterBundlePreview.summary.quickReplySetCount} 组)`, masterBundlePreview.availableSections.includes('quickReplies')],
                            ] as const).map(([key, label, available]) => (
                              <label
                                key={key}
                                className={`inline-flex items-center gap-1 rounded-lg border px-2 py-1 ${
                                  available
                                    ? 'cursor-pointer border-violet-200 bg-violet-50/50 text-slate-800'
                                    : 'opacity-40 border-slate-200 bg-slate-50 text-slate-400'
                                }`}
                              >
                                <input
                                  type="checkbox"
                                  disabled={!available}
                                  checked={available && masterBundleSelection[key]}
                                  onChange={(e) => setMasterBundleSelection((prev) => ({ ...prev, [key]: e.target.checked }))}
                                  className="h-3 w-3 accent-violet-600"
                                />
                                <span className="font-bold">{label}</span>
                              </label>
                            ))}
                          </div>
                          <div className="flex items-center gap-2">
                            <button
                              type="button"
                              onClick={() => {
                                const b = masterBundlePreview.bundle;
                                const applied: string[] = [];
                                if (masterBundleSelection.generation && b.generation) {
                                  const nextGen = { ...generationConfig, ...b.generation };
                                  setGenerationConfig(nextGen);
                                  store.saveGenerationConfig(nextGen);
                                  applied.push('采样参数');
                                }
                                if (masterBundleSelection.jailbreak && b.jailbreak) {
                                  const curJb = loadTavernJailbreakConfig();
                                  const incomingIds = new Set((b.jailbreak.presets || []).map((p) => p.id));
                                  const mergedPresets = [
                                    ...(b.jailbreak.presets || []),
                                    ...curJb.presets.filter((p) => !incomingIds.has(p.id)),
                                  ];
                                  saveTavernJailbreakConfig({
                                    ...curJb,
                                    ...b.jailbreak,
                                    presets: mergedPresets,
                                  });
                                  applied.push(`破甲预设 ${b.jailbreak.presets?.length || 0} 套`);
                                }
                                if (masterBundleSelection.reasoning && b.reasoning) {
                                  saveTavernReasoningTemplateConfig(b.reasoning);
                                  applied.push('思维链模板');
                                }
                                if (masterBundleSelection.regex && Array.isArray(b.regex)) {
                                  const merged = mergeMasterBundleRegexScripts(loadGlobalStRegexScripts(), b.regex);
                                  saveGlobalStRegexScripts(merged);
                                  applied.push(`全局正则 ${b.regex.length} 条`);
                                }
                                if (masterBundleSelection.quickReplies && Array.isArray(b.quickReplies)) {
                                  const merged = mergeMasterBundleQuickReplySets(loadTavernQuickReplySets(), b.quickReplies);
                                  saveTavernQuickReplySets(merged);
                                  applied.push(`Quick Replies ${b.quickReplies.length} 组`);
                                }
                                setMasterBundlePreview(null);
                                setMasterBundlePaste('');
                                setMasterBundleNotice(applied.length > 0
                                  ? `✅ 已按勾选合并导入：${applied.join('、')}`
                                  : '未勾选任何模块，未做修改');
                                HapticEngine.successTada();
                              }}
                              className="rounded-xl bg-emerald-600 px-3 py-1 text-[10px] font-black text-white hover:bg-emerald-700"
                            >
                              确认按勾选合并
                            </button>
                            <button
                              type="button"
                              onClick={() => setMasterBundlePreview(null)}
                              className="rounded-xl border border-slate-200 px-2.5 py-1 text-[10px] font-bold text-slate-500 hover:bg-slate-50"
                            >
                              取消
                            </button>
                          </div>
                        </div>
                      )}
                      {masterBundleNotice && (
                        <div className="rounded-xl border border-violet-200 bg-white/90 px-2.5 py-1.5 text-[10px] font-bold text-violet-800">
                          {masterBundleNotice}
                        </div>
                      )}
                    </div>
                  </details>
                  {/* Wave 42: ST User Settings Snapshots 全栈工作区快照 */}
                  <details className="sm:col-span-2 rounded-2xl border border-teal-200/80 bg-teal-50/40 px-3 py-2.5">
                    <summary className="cursor-pointer list-none flex items-center justify-between gap-2 text-[11px] font-black text-teal-900">
                      <span>🎛️ 全栈工作区快照（ST Settings Snapshots · {workspaceSnapshots.length} 套）</span>
                      <span className="text-[9.5px] font-semibold text-teal-600">破甲 + 采样 + 叙事格式 + 翻译 一键切换</span>
                    </summary>
                    <div className="mt-2.5 space-y-2.5 text-[10px]">
                      <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-[1fr_1fr_auto]">
                        <input
                          type="text"
                          value={wsNameDraft}
                          onChange={(e) => setWsNameDraft(e.target.value)}
                          placeholder="快照名（如 日系Gal / 暗黑长篇 / 英语润色）"
                          className="rounded-xl border border-teal-200 bg-white px-2.5 py-1.5 text-[10px] text-slate-800 outline-none focus:border-teal-400"
                        />
                        <input
                          type="text"
                          value={wsNoteDraft}
                          onChange={(e) => setWsNoteDraft(e.target.value)}
                          placeholder="备注（可选）"
                          className="rounded-xl border border-teal-200 bg-white px-2.5 py-1.5 text-[10px] text-slate-800 outline-none focus:border-teal-400"
                        />
                        <button
                          type="button"
                          disabled={!wsNameDraft.trim()}
                          onClick={() => {
                            const jb = loadTavernJailbreakConfig();
                            const tr = loadTavernTranslationConfig();
                            const next = upsertTavernWorkspaceSnapshot(workspaceSnapshots, {
                              name: wsNameDraft.trim(),
                              note: wsNoteDraft.trim() || undefined,
                              jailbreakEnabled: jb.enabled,
                              jailbreakActivePresetId: jb.activePresetId,
                              generationConfig: { ...generationConfig },
                              translationConfig: tr,
                            });
                            setWorkspaceSnapshots(next);
                            setWsNotice(`✅ 已保存工作区快照「${wsNameDraft.trim()}」（含当前破甲、采样、Story String 与翻译配置）`);
                            setWsNameDraft('');
                            setWsNoteDraft('');
                            HapticEngine.successTada();
                          }}
                          className="rounded-xl bg-teal-600 px-3 py-1.5 text-[10px] font-black text-white shadow-xs hover:bg-teal-700 disabled:opacity-40 active:scale-95"
                        >
                          保存当前状态
                        </button>
                      </div>
                      {workspaceSnapshots.length > 0 && (
                        <div className="space-y-1.5">
                          {workspaceSnapshots.map((snap) => (
                            <div
                              key={snap.id}
                              className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-teal-200/80 bg-white px-2.5 py-1.5"
                            >
                              <div className="min-w-0">
                                <div className="font-black text-slate-800">{snap.name}</div>
                                <div className="text-[9px] text-slate-500">
                                  {snap.note ? `${snap.note} · ` : ''}
                                  破甲:{snap.jailbreakEnabled ? '开' : '关'} · 翻译:{snap.translationConfig.enabled ? '开' : '关'} · {new Date(snap.savedAt).toLocaleDateString()}
                                </div>
                              </div>
                              <div className="flex items-center gap-1.5">
                                <button
                                  type="button"
                                  onClick={() => {
                                    const nextGen = store.saveGenerationConfig({ ...generationConfig, ...snap.generationConfig }) || { ...generationConfig, ...snap.generationConfig };
                                    setGenerationConfig(nextGen);
                                    const curJb = loadTavernJailbreakConfig();
                                    saveTavernJailbreakConfig({
                                      ...curJb,
                                      enabled: snap.jailbreakEnabled,
                                      ...(snap.jailbreakActivePresetId && curJb.presets.some((p) => p.id === snap.jailbreakActivePresetId)
                                        ? { activePresetId: snap.jailbreakActivePresetId }
                                        : {}),
                                    });
                                    saveTavernTranslationConfig(snap.translationConfig);
                                    setWsNotice(`🎛️ 已切换至工作区快照「${snap.name}」`);
                                    HapticEngine.successTada();
                                  }}
                                  className="rounded-lg bg-teal-600 px-2.5 py-1 text-[9.5px] font-black text-white hover:bg-teal-700"
                                >
                                  一键切换
                                </button>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setWorkspaceSnapshots(deleteTavernWorkspaceSnapshot(workspaceSnapshots, snap.id));
                                    setWsNotice(`已删除快照「${snap.name}」`);
                                  }}
                                  className="rounded-lg border border-rose-200 bg-rose-50 px-2 py-1 text-[9.5px] font-bold text-rose-600 hover:bg-rose-100"
                                >
                                  删除
                                </button>
                              </div>
                            </div>
                          ))}
                        </div>
                      )}
                      <div className="flex flex-wrap items-center gap-1.5">
                        <button
                          type="button"
                          disabled={workspaceSnapshots.length === 0}
                          onClick={async () => {
                            try {
                              await navigator.clipboard?.writeText(exportWorkspaceSnapshotsJson(workspaceSnapshots));
                              setWsNotice(`📋 已复制全部 ${workspaceSnapshots.length} 套工作区快照 JSON`);
                            } catch {
                              setWsNotice('复制失败，请检查剪贴板权限');
                            }
                          }}
                          className="rounded-lg border border-teal-200 bg-white px-2.5 py-1 text-[9.5px] font-bold text-teal-700 hover:bg-teal-50 disabled:opacity-40"
                        >
                          📋 复制快照备份 JSON
                        </button>
                        <button
                          type="button"
                          onClick={() => setShowWsImport((v) => !v)}
                          className="rounded-lg border border-teal-200 bg-white px-2.5 py-1 text-[9.5px] font-bold text-teal-700 hover:bg-teal-50"
                        >
                          📥 粘贴导入 JSON
                        </button>
                      </div>
                      {showWsImport && (
                        <div className="space-y-1.5">
                          <textarea
                            rows={3}
                            value={wsImportDraft}
                            onChange={(e) => setWsImportDraft(e.target.value)}
                            placeholder="粘贴工作区快照 JSON..."
                            className="w-full rounded-xl border border-teal-200 bg-white p-2 font-mono text-[9.5px] text-slate-700 outline-none focus:border-teal-400"
                          />
                          <button
                            type="button"
                            disabled={!wsImportDraft.trim()}
                            onClick={() => {
                              const res = importWorkspaceSnapshotsJson(workspaceSnapshots, wsImportDraft);
                              if (!res.ok) {
                                setWsNotice(`❌ ${res.error}`);
                                return;
                              }
                              setWorkspaceSnapshots(res.snapshots);
                              setWsImportDraft('');
                              setShowWsImport(false);
                              setWsNotice(`✅ 已导入 ${res.importedCount} 套工作区快照`);
                            }}
                            className="rounded-lg bg-teal-600 px-3 py-1 text-[9.5px] font-black text-white disabled:opacity-40"
                          >
                            确认导入
                          </button>
                        </div>
                      )}
                      {wsNotice && (
                        <div className="rounded-xl border border-teal-200 bg-white/90 px-2.5 py-1.5 text-[10px] font-bold text-teal-800">
                          {wsNotice}
                        </div>
                      )}
                    </div>
                  </details>
                  <label className="flex items-center gap-2 text-[10.5px] font-semibold text-slate-700 cursor-pointer sm:col-span-2">
                    <input
                      type="checkbox"
                      checked={generationConfig.requestInlineImages === true}
                      onChange={(event) => setGenerationConfig((prev) => ({
                        ...prev,
                        requestInlineImages: event.target.checked || undefined,
                      }))}
                      className="h-3.5 w-3.5 rounded accent-rose-500"
                    />
                    允许支持原生出图的模型返回内联插图（Gemini / OpenAI Image Modalities）
                  </label>
                  {/* Wave 42: 动态回复篇幅与节奏目标 */}
                  <div className="sm:col-span-2 space-y-1.5 rounded-2xl border border-sky-200/80 bg-sky-50/40 px-3 py-2.5 text-[10px]">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[11px] font-black text-sky-900">📏 动态回复篇幅与节奏目标（/length · @D1 软引导）</span>
                      <span className="text-[9px] text-sky-600">不破坏 Prefix 缓存</span>
                    </div>
                    <div className="grid grid-cols-4 gap-1.5">
                      {(['off', 'short', 'medium', 'long'] as TavernReplyLengthTarget[]).map((target) => {
                        const meta = TAVERN_REPLY_LENGTH_META[target];
                        const active = (generationConfig.replyLengthTarget || 'off') === target;
                        return (
                          <button
                            key={target}
                            type="button"
                            onClick={() => setGenerationConfig((prev) => ({
                              ...prev,
                              replyLengthTarget: target === 'off' ? undefined : target,
                            }))}
                            className={`rounded-xl border px-2 py-1.5 text-center transition ${
                              active
                                ? 'border-sky-500 bg-sky-600 font-black text-white shadow-xs'
                                : 'border-sky-200 bg-white font-bold text-slate-700 hover:bg-sky-50'
                            }`}
                          >
                            <div className="text-[10px]">{meta.label}</div>
                            <div className={`text-[8.5px] ${active ? 'text-sky-100' : 'text-slate-400'}`}>{meta.hint}</div>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                  {/* Wave 42: 回复质检与拒答自动重摇护栏 */}
                  {(() => {
                    const qg = normalizeTavernQualityGuard(generationConfig.qualityGuard);
                    const updateQg = (patch: Partial<typeof DEFAULT_TAVERN_QUALITY_GUARD>) => {
                      setGenerationConfig((prev) => ({
                        ...prev,
                        qualityGuard: normalizeTavernQualityGuard({ ...qg, ...patch }),
                      }));
                    };
                    return (
                      <div className="sm:col-span-2 space-y-2 rounded-2xl border border-amber-200/80 bg-amber-50/40 px-3 py-2.5 text-[10px]">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <label className="flex items-center gap-1.5 text-[11px] font-black text-amber-900 cursor-pointer">
                            <input
                              type="checkbox"
                              checked={qg.enabled}
                              onChange={(e) => updateQg({ enabled: e.target.checked })}
                              className="h-3.5 w-3.5 rounded accent-amber-600"
                            />
                            🛡️ 回复质检与拒答自动重摇护栏（Quality Guard）
                          </label>
                          <span className="text-[9px] text-amber-700">命中空回复/过短/拒答自动重摇并留档 Swipe</span>
                        </div>
                        {qg.enabled && (
                          <div className="space-y-2">
                            <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                              <label className="block text-[9.5px] font-bold text-slate-600">
                                最短正文字符数
                                <input
                                  type="number"
                                  min={0}
                                  max={400}
                                  value={qg.minReplyChars}
                                  onChange={(e) => updateQg({ minReplyChars: Math.max(0, Math.min(400, Number(e.target.value) || 0)) })}
                                  className="mt-1 w-full rounded-lg border border-amber-200 bg-white px-2 py-1 text-[10px] text-slate-800"
                                />
                              </label>
                              <label className="block text-[9.5px] font-bold text-slate-600">
                                最多自动重摇次数
                                <input
                                  type="number"
                                  min={1}
                                  max={3}
                                  value={qg.maxAutoRerolls}
                                  onChange={(e) => updateQg({ maxAutoRerolls: Math.max(1, Math.min(3, Number(e.target.value) || 1)) })}
                                  className="mt-1 w-full rounded-lg border border-amber-200 bg-white px-2 py-1 text-[10px] text-slate-800"
                                />
                              </label>
                              <label className="flex items-center gap-1.5 self-end pb-1 text-[9.5px] font-bold text-slate-700 cursor-pointer">
                                <input
                                  type="checkbox"
                                  checked={qg.detectRefusals}
                                  onChange={(e) => updateQg({ detectRefusals: e.target.checked })}
                                  className="h-3.5 w-3.5 rounded accent-amber-600"
                                />
                                识别常见中英拒答模板
                              </label>
                            </div>
                            <label className="block text-[9.5px] font-bold text-slate-600">
                              自定义拦截短语（每行一个，命中即触发重摇）
                              <textarea
                                rows={2}
                                value={(qg.customBlockPhrases || []).join('\n')}
                                onChange={(e) => updateQg({
                                  customBlockPhrases: e.target.value.split('\n').map((s) => s.trim()).filter(Boolean).slice(0, 24),
                                })}
                                placeholder="例如：作为一个人工智能&#10;无法满足该请求"
                                className="mt-1 w-full rounded-xl border border-amber-200 bg-white p-2 text-[10px] text-slate-700 outline-none focus:border-amber-400"
                              />
                            </label>
                          </div>
                        )}
                      </div>
                    );
                  })()}
                  <label className="flex items-center gap-2 text-[10.5px] font-semibold text-slate-700 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={generationConfig.showHotswapBar === true}
                      onChange={(event) => setGenerationConfig((prev) => ({
                        ...prev,
                        showHotswapBar: event.target.checked || undefined,
                      }))}
                      className="h-3.5 w-3.5 rounded accent-rose-500"
                    />
                    聊天顶部显示星标角色快切栏（ST Hotswap）
                  </label>
                  <label className="flex items-center gap-2 text-[10.5px] font-semibold text-slate-700 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={generationConfig.dataBankVectorRag === true}
                      onChange={(event) => setGenerationConfig((prev) => ({
                        ...prev,
                        dataBankVectorRag: event.target.checked || undefined,
                      }))}
                      className="h-3.5 w-3.5 rounded accent-rose-500"
                    />
                    知识库 Data Bank 启用混合语义向量检索
                  </label>
                  <label className="flex items-center gap-2 text-[10.5px] font-semibold text-slate-700 cursor-pointer sm:col-span-2">
                    <input
                      type="checkbox"
                      checked={generationConfig.swipeRightToGenerate !== false}
                      onChange={(event) => setGenerationConfig((prev) => ({
                        ...prev,
                        swipeRightToGenerate: event.target.checked ? undefined : false,
                      }))}
                      className="h-3.5 w-3.5 rounded accent-rose-500"
                    />
                    在最新 AI 回复末尾右切候选时自动生成新候选（ST Swipe-to-Generate）
                  </label>
                  <label className="flex items-center gap-2 text-[10.5px] font-semibold text-slate-700 cursor-pointer sm:col-span-2">
                    <input
                      type="checkbox"
                      checked={generationConfig.shockTagFallbackEnabled !== false}
                      onChange={(event) => setGenerationConfig((prev) => ({
                        ...prev,
                        shockTagFallbackEnabled: event.target.checked ? undefined : false,
                      }))}
                      className="h-3.5 w-3.5 rounded accent-rose-500"
                    />
                    无 Function Calling 模型启用 {'<shock>JSON</shock>'} 标签硬件联动兜底（兼容 Anthropic / Gemini / DeepSeek R1 / DZMM，安全限幅自动停机）
                  </label>
                  {generationConfig.shockTagFallbackEnabled !== false && (
                    <div className="sm:col-span-2 rounded-xl border border-pink-200/80 bg-pink-50/55 p-2.5 space-y-2">
                      <div className="flex flex-wrap items-center justify-between gap-2 text-[10px]">
                        <label className="flex items-center gap-1.5 font-bold text-pink-900">
                          <span>⚡ {'<shock>'} 协议注入深度：</span>
                          <select
                            value={generationConfig.shockTagPromptDepth ?? 1}
                            onChange={(e) => setGenerationConfig((prev) => ({
                              ...prev,
                              shockTagPromptDepth: Number(e.target.value),
                            }))}
                            className="rounded-lg border border-pink-200 bg-white px-2 py-0.5 text-[10px] font-bold text-slate-700"
                          >
                            <option value={1}>@D1 贴近最新回复（推荐 · 防长对话遗忘）</option>
                            <option value={0}>@D0 系统提示词顶部</option>
                            <option value={2}>@D2 倒数第 2 轮</option>
                            <option value={3}>@D3 倒数第 3 轮</option>
                            <option value={4}>@D4 倒数第 4 轮</option>
                          </select>
                        </label>
                      </div>
                      <Suspense fallback={null}>
                        <TavernHardwareDiagCard compact />
                      </Suspense>
                    </div>
                  )}
                </div>
                <div className="mt-2 rounded-xl border border-amber-200/70 bg-amber-50/45 p-2.5 space-y-2">
                  <div className="text-[10px] font-black text-amber-900">📚 ST 1.19 世界书全局扫描策略（world-info.js）</div>
                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                    <label className="block space-y-0.5 text-[9.5px] text-slate-600">
                      <span className="font-semibold text-slate-700">最少激活条数 (min_activations)</span>
                      <input
                        type="number"
                        min={0}
                        max={10}
                        value={generationConfig.worldbookMinActivations ?? 0}
                        onChange={(e) => setGenerationConfig((prev) => ({
                          ...prev,
                          worldbookMinActivations: Number(e.target.value) > 0 ? Number(e.target.value) : undefined,
                        }))}
                        className="w-full rounded-lg border border-amber-200 bg-white px-2 py-1 font-mono text-[10px] text-slate-700"
                      />
                    </label>
                    <label className="block space-y-0.5 text-[9.5px] text-slate-600">
                      <span className="font-semibold text-slate-700">兜底最大深度 (depth_max)</span>
                      <input
                        type="number"
                        min={0}
                        max={200}
                        value={generationConfig.worldbookMinActivationsDepthMax ?? 0}
                        onChange={(e) => setGenerationConfig((prev) => ({
                          ...prev,
                          worldbookMinActivationsDepthMax: Number(e.target.value) > 0 ? Number(e.target.value) : undefined,
                        }))}
                        className="w-full rounded-lg border border-amber-200 bg-white px-2 py-1 font-mono text-[10px] text-slate-700"
                      />
                    </label>
                    <label className="block space-y-0.5 text-[9.5px] text-slate-600">
                      <span className="font-semibold text-slate-700">上下文占比预算 (budget %)</span>
                      <input
                        type="number"
                        min={0}
                        max={80}
                        step={5}
                        value={generationConfig.worldbookContextPercent ?? 0}
                        onChange={(e) => {
                          const v = Number(e.target.value);
                          setGenerationConfig((prev) => ({
                            ...prev,
                            worldbookContextPercent: v >= 5 ? Math.min(80, Math.round(v)) : undefined,
                          }));
                        }}
                        className="w-full rounded-lg border border-amber-200 bg-white px-2 py-1 font-mono text-[10px] text-slate-700"
                      />
                    </label>
                    <label className="block space-y-0.5 text-[9.5px] text-slate-600">
                      <span className="font-semibold text-slate-700">最大递归层数 (1..5)</span>
                      <input
                        type="number"
                        min={1}
                        max={5}
                        value={generationConfig.worldbookMaxRecursionSteps ?? 3}
                        onChange={(e) => setGenerationConfig((prev) => ({
                          ...prev,
                          worldbookMaxRecursionSteps: Number(e.target.value) || 3,
                        }))}
                        className="w-full rounded-lg border border-amber-200 bg-white px-2 py-1 font-mono text-[10px] text-slate-700"
                      />
                    </label>
                    <label className="block space-y-0.5 text-[9.5px] text-slate-600">
                      <span className="font-semibold text-slate-700">多书插入优先级</span>
                      <select
                        value={generationConfig.worldbookInsertionStrategy || 'even'}
                        onChange={(e) => setGenerationConfig((prev) => ({
                          ...prev,
                          worldbookInsertionStrategy: e.target.value === 'even' ? undefined : e.target.value as TavernGenerationConfig['worldbookInsertionStrategy'],
                        }))}
                        className="w-full rounded-lg border border-amber-200 bg-white px-2 py-1 text-[10px] font-semibold text-slate-700"
                      >
                        <option value="even">均衡按权重 (even)</option>
                        <option value="character_first">角色书优先 (character_first)</option>
                        <option value="global_first">全局书优先 (global_first)</option>
                      </select>
                    </label>
                  </div>
                  <div className="flex flex-wrap gap-3 pt-0.5 text-[10px] font-semibold text-slate-700">
                    <label className="flex items-center gap-1.5 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={generationConfig.worldbookDefaultCaseSensitive === true}
                        onChange={(e) => setGenerationConfig((prev) => ({ ...prev, worldbookDefaultCaseSensitive: e.target.checked || undefined }))}
                        className="h-3.5 w-3.5 accent-amber-600"
                      />
                      全局默认区分大小写
                    </label>
                    <label className="flex items-center gap-1.5 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={generationConfig.worldbookDefaultMatchWholeWords === true}
                        onChange={(e) => setGenerationConfig((prev) => ({ ...prev, worldbookDefaultMatchWholeWords: e.target.checked || undefined }))}
                        className="h-3.5 w-3.5 accent-amber-600"
                      />
                      全局默认整词匹配
                    </label>
                    <label className="flex items-center gap-1.5 text-[10px] font-bold text-slate-700 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={generationConfig.worldbookDefaultRecursiveScan === true}
                        onChange={(e) => setGenerationConfig((prev) => ({ ...prev, worldbookDefaultRecursiveScan: e.target.checked || undefined }))}
                        className="h-3.5 w-3.5 accent-amber-600"
                      />
                      全局默认递归扫描
                    </label>
                  </div>
                </div>
                <label className="flex items-center gap-2 text-[10.5px] font-semibold text-slate-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={generationConfig.smoothStreaming === true}
                    onChange={(event) => setGenerationConfig((prev) => ({
                      ...prev,
                      smoothStreaming: event.target.checked || undefined,
                    }))}
                    className="h-3.5 w-3.5 rounded accent-rose-500"
                  />
                  平滑打字机流式渲染（smooth_streaming：缓冲 SSE 块抖动，按帧平滑吐字）
                </label>
                {generationConfig.smoothStreaming && (
                  <div className="space-y-1.5 pl-5">
                    <label className="flex items-center gap-2 text-[10px] font-semibold text-slate-600">
                      <span>吐字速度 ({generationConfig.smoothStreamingSpeed ?? 4}/10)</span>
                      <input
                        type="range"
                        min={1}
                        max={10}
                        step={1}
                        value={generationConfig.smoothStreamingSpeed ?? 4}
                        onChange={(event) => setGenerationConfig((prev) => ({
                          ...prev,
                          smoothStreamingSpeed: Number(event.target.value),
                        }))}
                        className="w-32 accent-rose-500"
                      />
                    </label>
                    <label className="flex items-center gap-2 text-[10px] font-semibold text-slate-600 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={generationConfig.smoothStreamingNoThink === true}
                        onChange={(event) => setGenerationConfig((prev) => ({
                          ...prev,
                          smoothStreamingNoThink: event.target.checked || undefined,
                        }))}
                        className="h-3.5 w-3.5 rounded accent-rose-500"
                      />
                      思考过程零延迟直出，仅对正文启用平滑缓吐（smooth_streaming_no_think）
                    </label>
                  </div>
                )}
                <label className="flex items-center gap-2 text-[10.5px] font-semibold text-slate-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={generationConfig.autoScrollToBottom !== false}
                    onChange={(event) => setGenerationConfig((prev) => ({
                      ...prev,
                      autoScrollToBottom: event.target.checked ? undefined : false,
                    }))}
                    className="h-3.5 w-3.5 rounded accent-rose-500"
                  />
                  流式输出时自动滚动到底部（auto_scroll_chat_to_bottom：关闭后手动翻阅不抢屏）
                </label>
                <label className="flex items-center gap-2 text-[10.5px] font-semibold text-slate-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={generationConfig.quoteHighlight === true}
                    onChange={(event) => setGenerationConfig((prev) => ({
                      ...prev,
                      quoteHighlight: event.target.checked || undefined,
                    }))}
                    className="h-3.5 w-3.5 rounded accent-rose-500"
                  />
                  对话引文高亮排版（“台词”提亮着色，*旁白/动作*柔化斜体区分）
                </label>
                <label className="flex items-center gap-2 text-[10.5px] font-semibold text-slate-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={generationConfig.autoCaptionEnabled === true}
                    onChange={(event) => setGenerationConfig((prev) => ({
                      ...prev,
                      autoCaptionEnabled: event.target.checked || undefined,
                    }))}
                    className="h-3.5 w-3.5 rounded accent-rose-500"
                  />
                  上传图片自动 AI 识图描述（Auto-Caption：让纯文本模型与长历史持久记住图片内容）
                </label>
                <label className="flex items-center gap-2 text-[10.5px] font-semibold text-slate-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={generationConfig.wrapInQuotes === true}
                    onChange={(event) => setGenerationConfig((prev) => ({
                      ...prev,
                      wrapInQuotes: event.target.checked || undefined,
                    }))}
                    className="h-3.5 w-3.5 rounded accent-rose-500"
                  />
                  玩家纯台词自动加引号（wrap_in_quotes：自动包裹中文双引号“...”，含动作星号/斜杠命令时智能跳过）
                </label>
                <label className="flex items-center gap-2 text-[10.5px] font-semibold text-slate-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={generationConfig.collapseNewlines === true}
                    onChange={(event) => setGenerationConfig((prev) => ({
                      ...prev,
                      collapseNewlines: event.target.checked || undefined,
                    }))}
                    className="h-3.5 w-3.5 rounded accent-rose-500"
                  />
                  折叠多余空行（collapse_newlines：将连续 3 个以上换行压成标准分段空行）
                </label>
                <div className="rounded-xl border border-rose-100/80 bg-rose-50/30 p-2 space-y-2">
                  <label className="flex items-center gap-2 text-[10.5px] font-semibold text-slate-700 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={generationConfig.autoSwipeEnabled === true}
                      onChange={(event) => setGenerationConfig((prev) => ({
                        ...prev,
                        autoSwipeEnabled: event.target.checked || undefined,
                      }))}
                      className="h-3.5 w-3.5 rounded accent-rose-500"
                    />
                    拒答 / 过短自动重摇（auto_swipe：命中拒答词或低于最短字数时自动重新生成，最多 2 次）
                  </label>
                  {generationConfig.autoSwipeEnabled && (
                    <div className="space-y-1.5 pl-5">
                      <label className="flex items-center gap-2 text-[10px] font-semibold text-slate-600">
                        <span>最低有效字数阈值（0 = 不限制）</span>
                        <input
                          type="number"
                          min={0}
                          max={2000}
                          value={generationConfig.autoSwipeMinChars ?? 0}
                          onChange={(event) => setGenerationConfig((prev) => ({
                            ...prev,
                            autoSwipeMinChars: Math.max(0, Math.min(2000, Math.round(Number(event.target.value) || 0))),
                          }))}
                          className="w-20 rounded-lg border border-pink-200 bg-white px-2 py-0.5 text-[10px] font-mono text-slate-800 outline-none focus:border-pink-400"
                        />
                      </label>
                      <label className="block text-[10px] font-semibold text-slate-600">
                        <span>自定义拒答黑名单（每行或逗号分隔，留空使用内置中英拒答词库）</span>
                        <textarea
                          rows={2}
                          value={autoSwipeBlacklistText}
                          onChange={(event) => {
                            const raw = event.target.value;
                            setAutoSwipeBlacklistText(raw);
                            const list = raw
                              .split(/[\n,，]+/)
                              .map((item) => item.trim())
                              .filter(Boolean)
                              .slice(0, 40);
                            setGenerationConfig((prev) => ({
                              ...prev,
                              autoSwipeBlacklist: list.length > 0 ? list : undefined,
                            }));
                          }}
                          onBlur={() => setAutoSwipeBlacklistText((generationConfig.autoSwipeBlacklist || []).join('\n'))}
                          placeholder={DEFAULT_AUTO_SWIPE_BLACKLIST.slice(0, 4).join(' / ')}
                          className="mt-1 w-full rounded-lg border border-pink-200 bg-white p-1.5 text-[10px] text-slate-700 outline-none focus:border-pink-400"
                        />
                      </label>
                    </div>
                  )}
                </div>

                {/* ST 1.19：对话范例策略、Markdown 修复、新对话随机开场白、开头引导 Bias、全局停止词 */}
                <div className="rounded-xl border border-indigo-100/90 bg-indigo-50/30 p-2.5 space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <div className="text-[10.5px] font-black text-indigo-800">对话策略与 Markdown 自动修复</div>
                    <button
                      type="button"
                      onClick={() => setActiveSection('appearance')}
                      className="rounded-full border border-indigo-200 bg-white px-2 py-0.5 text-[9px] font-bold text-indigo-600 hover:bg-indigo-50"
                    >
                      排版 / 语音 / CSS 已迁至「外观语音」↗
                    </button>
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <label className="text-[10px] font-semibold text-slate-600">
                      对话范例策略 (mes_example)
                      <select
                        value={generationConfig.exampleDialogueMode || 'normal'}
                        onChange={(event) => setGenerationConfig((prev) => ({
                          ...prev,
                          exampleDialogueMode: event.target.value as TavernExampleDialogueMode,
                        }))}
                        className="mt-1 w-full rounded-lg border border-indigo-200 bg-white px-2 py-1 text-[10px] text-slate-800 outline-none focus:border-indigo-400"
                      >
                        <option value="normal">标准预算裁剪（默认）</option>
                        <option value="pin">置顶完整保留 (pin_examples)</option>
                        <option value="strip">长对话自动剔除省 Token (strip)</option>
                      </select>
                    </label>
                    <label className="text-[10px] font-semibold text-slate-600">
                      思维链解析模板（ST reasoning.js）
                      <select
                        value={generationConfig.reasoningTemplateId || 'auto'}
                        onChange={(event) => setGenerationConfig((prev) => ({
                          ...prev,
                          reasoningTemplateId: event.target.value === 'auto' ? undefined : event.target.value as TavernGenerationConfig['reasoningTemplateId'],
                        }))}
                        className="mt-1 w-full rounded-lg border border-indigo-200 bg-white px-2 py-1 text-[10px] text-slate-800 outline-none focus:border-indigo-400"
                      >
                        <option value="auto">自动识别全部常见标签（推荐）</option>
                        <option value="think_xml">DeepSeek / Qwen (&lt;think&gt;...&lt;/think&gt;)</option>
                        <option value="thinking_xml">Claude (&lt;thinking&gt;...&lt;/thinking&gt;)</option>
                        <option value="thought_xml">Gemini (&lt;thought&gt;...&lt;/thought&gt;)</option>
                        <option value="bracket_thought">方括号 ([Thought]...[/Thought])</option>
                        <option value="thinking_process">纯文本段落 (Thinking Process: ...)</option>
                        <option value="custom">自定义起止分隔符</option>
                      </select>
                    </label>
                  </div>
                  <div className="flex flex-wrap gap-x-4 gap-y-1.5">
                    <label className="flex items-center gap-1.5 text-[10px] font-semibold text-slate-700 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={generationConfig.autoFixMarkdown !== false}
                        onChange={(event) => setGenerationConfig((prev) => ({
                          ...prev,
                          autoFixMarkdown: event.target.checked ? undefined : false,
                        }))}
                        className="h-3.5 w-3.5 rounded accent-indigo-500"
                      />
                      自动修复 Markdown 错位与未闭合符号
                    </label>
                    <label className="flex items-center gap-1.5 text-[10px] font-semibold text-slate-700 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={generationConfig.preferCharacterPrompt !== false}
                        onChange={(event) => setGenerationConfig((prev) => ({
                          ...prev,
                          preferCharacterPrompt: event.target.checked ? undefined : false,
                        }))}
                        className="h-3.5 w-3.5 rounded accent-indigo-500"
                      />
                      优先保留角色卡内置指令
                    </label>
                    <label className="flex items-center gap-1.5 text-[10px] font-semibold text-slate-700 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={generationConfig.randomGreeting === true}
                        onChange={(event) => setGenerationConfig((prev) => ({
                          ...prev,
                          randomGreeting: event.target.checked || undefined,
                        }))}
                        className="h-3.5 w-3.5 rounded accent-indigo-500"
                      />
                      🎲 新对话随机开场白 (random_greeting)
                    </label>
                  </div>
                </div>

                <div className="rounded-xl border border-amber-100/90 bg-amber-50/30 p-2.5 space-y-2">
                  <div className="text-[10.5px] font-black text-amber-800">回复开头引导 (Bias) & 全局停止词</div>
                  <label className="block text-[10px] font-semibold text-slate-600">
                    <span>全局回复开头引导（user_prompt_bias，支持 {'{{char}}'} / {'{{user}}'} 宏）</span>
                    <input
                      type="text"
                      maxLength={300}
                      value={generationConfig.userPromptBias || ''}
                      onChange={(event) => setGenerationConfig((prev) => ({
                        ...prev,
                        userPromptBias: event.target.value || undefined,
                      }))}
                      placeholder="例如：*{{char}}轻声叹了口气，*"
                      className="mt-1 w-full rounded-lg border border-amber-200 bg-white px-2 py-1 text-[10px] text-slate-800 outline-none focus:border-amber-400"
                    />
                  </label>
                  {Boolean(generationConfig.userPromptBias?.trim()) && (
                    <label className="flex items-center gap-1.5 text-[10px] font-semibold text-slate-700 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={generationConfig.showUserPromptBias !== false}
                        onChange={(event) => setGenerationConfig((prev) => ({
                          ...prev,
                          showUserPromptBias: event.target.checked ? undefined : false,
                        }))}
                        className="h-3.5 w-3.5 rounded accent-amber-500"
                      />
                      在最终回复中显示引导开头（show_user_prompt_bias）
                    </label>
                  )}
                  <label className="block text-[10px] font-semibold text-slate-600">
                    <span>全局自定义停止词（custom_stopping_strings，每行一条，支持 \n 与宏，最多 4 条生效）</span>
                    <textarea
                      rows={2}
                      value={customStoppingStringsText}
                      onChange={(event) => {
                        const raw = event.target.value;
                        setCustomStoppingStringsText(raw);
                        const list = raw
                          .split('\n')
                          .map((s) => s.trimEnd())
                          .filter((s) => s.length > 0)
                          .slice(0, 8);
                        setGenerationConfig((prev) => ({
                          ...prev,
                          customStoppingStrings: list.length > 0 ? list : undefined,
                        }));
                      }}
                      onBlur={() => setCustomStoppingStringsText((generationConfig.customStoppingStrings || []).join('\n'))}
                      placeholder={'\\n{{user}}:\n</reply>'}
                      className="mt-1 w-full rounded-lg border border-amber-200 bg-white p-1.5 font-mono text-[10px] text-slate-700 outline-none focus:border-amber-400"
                    />
                  </label>
                </div>

                {/* Prompt 压缩、发言人前缀、交互习惯与 Markdown 转义 */}
                <div className="rounded-xl border border-emerald-100/90 bg-emerald-50/30 p-2.5 space-y-2">
                  <div className="text-[10.5px] font-black text-emerald-800">Prompt 压缩、发言人前缀与输入习惯</div>
                  <div className="grid grid-cols-2 gap-2">
                    <label className="text-[10px] font-semibold text-slate-600">
                      角色名前缀模式 (names_behavior)
                      <select
                        value={generationConfig.namesBehaviorOverride === undefined ? '' : String(generationConfig.namesBehaviorOverride)}
                        onChange={(event) => {
                          const v = event.target.value;
                          setGenerationConfig((prev) => ({
                            ...prev,
                            namesBehaviorOverride: v === '' ? undefined : (Number(v) as -1 | 0 | 1 | 2),
                          }));
                        }}
                        className="mt-1 w-full rounded-lg border border-emerald-200 bg-white px-2 py-1 text-[10px] text-slate-800 outline-none focus:border-emerald-400"
                      >
                        <option value="">跟随当前预设（默认）</option>
                        <option value="-1">不附加名称 (-1 None)</option>
                        <option value="0">默认 (0 Default)</option>
                        <option value="1">API name 字段 (1 Completion)</option>
                        <option value="2">正文前缀“角色名: ” (2 Content)</option>
                      </select>
                    </label>
                    <label className="text-[10px] font-semibold text-slate-600">
                      回车发送策略 (send_on_enter)
                      <select
                        value={generationConfig.sendOnEnter || 'auto'}
                        onChange={(event) => setGenerationConfig((prev) => ({
                          ...prev,
                          sendOnEnter: event.target.value as TavernSendOnEnterMode,
                        }))}
                        className="mt-1 w-full rounded-lg border border-emerald-200 bg-white px-2 py-1 text-[10px] text-slate-800 outline-none focus:border-emerald-400"
                      >
                        <option value="auto">智能默认（桌面回车发送，Shift+Enter 换行）</option>
                        <option value="enabled">总是回车发送</option>
                        <option value="disabled">回车仅换行（防长文误发送）</option>
                      </select>
                    </label>
                  </div>
                  <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5">
                    <label className="flex items-center gap-1.5 text-[10px] font-semibold text-slate-700 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={generationConfig.squashSystemMessages === true}
                        onChange={(event) => setGenerationConfig((prev) => ({
                          ...prev,
                          squashSystemMessages: event.target.checked || undefined,
                        }))}
                        className="h-3.5 w-3.5 rounded accent-emerald-600"
                      />
                      连续 System 提示词压扁合并 (squash_system_messages)
                    </label>
                    <label className="flex items-center gap-1.5 text-[10px] font-semibold text-slate-700 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={generationConfig.confirmMessageDelete !== false}
                        onChange={(event) => setGenerationConfig((prev) => ({
                          ...prev,
                          confirmMessageDelete: event.target.checked ? undefined : false,
                        }))}
                        className="h-3.5 w-3.5 rounded accent-emerald-600"
                      />
                      删除单条消息前二次确认
                    </label>
                  </div>
                  <label className="block text-[10px] font-semibold text-slate-600">
                    <span>Markdown 转义保护符号（markdown_escape_strings，逗号分隔，如 ~, _，防误触发删除线/斜体）</span>
                    <input
                      type="text"
                      maxLength={200}
                      value={generationConfig.markdownEscapeStrings || ''}
                      onChange={(event) => setGenerationConfig((prev) => ({
                        ...prev,
                        markdownEscapeStrings: event.target.value || undefined,
                      }))}
                      placeholder="例如：~, _"
                      className="mt-1 w-full rounded-lg border border-emerald-200 bg-white px-2 py-1 font-mono text-[10px] text-slate-800 outline-none focus:border-emerald-400"
                    />
                  </label>
                </div>
              </div>
            </div>
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <h5 className="text-xs font-bold text-slate-800">Prompt 片段装配顺序</h5>
              <span className="text-[10px] text-slate-500">勾选启用 · 顺序自上而下注入</span>
            </div>
            <div className="space-y-1.5">
              {generationConfig.promptOrder.map((section, index) => {
                const enabled = generationConfig.enabledPromptSections.includes(section);
                return (
                  <div
                    key={section}
                    className={`flex items-center gap-2.5 rounded-xl border px-3 py-2 transition ${
                      enabled
                        ? 'border-pink-200 bg-white text-slate-800 shadow-xs'
                        : 'border-pink-100/60 bg-pink-50/20 text-slate-400 opacity-60'
                    }`}
                  >
                    <input
                      aria-label={`启用 ${TAVERN_PROMPT_SECTION_LABELS[section]}`}
                      type="checkbox"
                      checked={enabled}
                      onChange={() => togglePromptSection(section)}
                      className="h-4 w-4 rounded accent-pink-500"
                    />
                    <span className="min-w-0 flex-1 text-xs font-semibold">
                      <span className="text-pink-500 font-mono mr-1.5">{index + 1}.</span>
                      {TAVERN_PROMPT_SECTION_LABELS[section]}
                    </span>
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        disabled={index === 0}
                        onClick={() => movePromptSection(section, -1)}
                        aria-label={`上移 ${TAVERN_PROMPT_SECTION_LABELS[section]}`}
                        className="rounded-lg border border-pink-200 bg-pink-50/60 p-1 text-slate-600 hover:text-pink-600 hover:bg-white disabled:opacity-30 transition"
                      >
                        <ChevronUp className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        disabled={index === TAVERN_PROMPT_SECTION_IDS.length - 1}
                        onClick={() => movePromptSection(section, 1)}
                        aria-label={`下移 ${TAVERN_PROMPT_SECTION_LABELS[section]}`}
                        className="rounded-lg border border-pink-200 bg-pink-50/60 p-1 text-slate-600 hover:text-pink-600 hover:bg-white disabled:opacity-30 transition"
                      >
                        <ChevronDown className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          <button
            type="button"
            onClick={handleGenerationConfigSave}
            className="mt-2 flex w-full items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-pink-500 via-rose-500 to-pink-600 py-3 text-xs font-bold text-white shadow-md shadow-pink-500/25 transition active:scale-[0.98] hover:brightness-105"
          >
            {generationSavedToast ? <Check className="h-4 w-4" /> : <SlidersHorizontal className="h-4 w-4" />}
            {generationSavedToast ? '生成设置已保存' : '保存生成与 Prompt 设置'}
          </button>
        </section>
        </div>
      )}

      {/* 2.5 外观排版与语音交互 */}
      {activeSection === 'appearance' && (
        <section className="rounded-3xl border border-pink-100/90 bg-white p-4 sm:p-5 shadow-[0_4px_20px_rgba(233,104,146,0.06)] text-slate-800 space-y-4">
          <div className="flex items-start gap-3">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-2xl bg-pink-50 border border-pink-200 text-pink-600 shadow-sm">
              <Sparkles className="h-5 w-5" />
            </div>
            <div>
              <h4 className="text-sm font-black text-slate-800">外观排版与语音交互</h4>
              <p className="mt-0.5 text-[10.5px] leading-relaxed text-slate-500">
                集中管理聊天阅读布局、无代码视觉字号/气泡/头像样式、自定义 CSS、TTS 朗读过滤、动态场景音效与免提语音输入。
              </p>
            </div>
          </div>

          {/* 卡片 1：聊天布局与无代码视觉定制 */}
          <div className="space-y-3 rounded-2xl border border-emerald-200/80 bg-emerald-50/35 p-3">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] font-black text-emerald-900">🎨 聊天布局与无代码视觉定制</span>
              <button
                type="button"
                onClick={() => setGenerationConfig((prev) => ({
                  ...prev,
                  chatFontSize: undefined,
                  chatLineHeight: undefined,
                  avatarShape: undefined,
                  bubbleOpacity: undefined,
                  bubbleBlur: undefined,
                }))}
                className="rounded-md border border-emerald-200 bg-white px-2 py-0.5 text-[9.5px] font-bold text-emerald-700 hover:bg-emerald-50"
              >
                恢复默认排版
              </button>
            </div>

            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              <label className="text-[10px] font-semibold text-slate-600">
                聊天布局模式 (chat_display)
                <select
                  value={generationConfig.chatDisplayMode || 'bubbles'}
                  onChange={(event) => setGenerationConfig((prev) => ({
                    ...prev,
                    chatDisplayMode: event.target.value as TavernChatDisplayMode,
                  }))}
                  className="mt-1 w-full rounded-lg border border-emerald-200 bg-white px-2 py-1.5 text-[10.5px] text-slate-800 outline-none focus:border-emerald-400"
                >
                  <option value="bubbles">聊天气泡模式（默认）</option>
                  <option value="document">小说文档平铺模式 (Document)</option>
                  <option value="single">纯享单页聚焦模式 (Single · 隐藏头像)</option>
                </select>
              </label>
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 pt-1 sm:pt-4">
                <label className="flex items-center gap-1.5 text-[10px] font-semibold text-slate-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={generationConfig.showMessageIds === true}
                    onChange={(event) => setGenerationConfig((prev) => ({
                      ...prev,
                      showMessageIds: event.target.checked || undefined,
                    }))}
                    className="h-3.5 w-3.5 rounded accent-emerald-600"
                  />
                  楼层号 (#0/#1)
                </label>
                <label className="flex items-center gap-1.5 text-[10px] font-semibold text-slate-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={generationConfig.hideChatAvatars === true}
                    onChange={(event) => setGenerationConfig((prev) => ({
                      ...prev,
                      hideChatAvatars: event.target.checked || undefined,
                    }))}
                    className="h-3.5 w-3.5 rounded accent-emerald-600"
                  />
                  隐藏头像
                </label>
                <label className="flex items-center gap-1.5 text-[10px] font-semibold text-slate-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={generationConfig.showTimestamps === true}
                    onChange={(event) => setGenerationConfig((prev) => ({
                      ...prev,
                      showTimestamps: event.target.checked || undefined,
                    }))}
                    className="h-3.5 w-3.5 rounded accent-emerald-600"
                  />
                  时间戳 (HH:mm)
                </label>
              </div>
            </div>

            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3 text-[10px]">
              <label className="space-y-0.5">
                <span className="flex justify-between font-bold text-slate-600">
                  <span>正文字号</span>
                  <span className="font-mono text-emerald-700">{generationConfig.chatFontSize ?? 14}px</span>
                </span>
                <input
                  type="range"
                  min={12}
                  max={20}
                  step={1}
                  value={generationConfig.chatFontSize ?? 14}
                  onChange={(e) => setGenerationConfig((prev) => ({ ...prev, chatFontSize: Number(e.target.value) }))}
                  className="w-full accent-emerald-600"
                />
              </label>
              <label className="space-y-0.5">
                <span className="flex justify-between font-bold text-slate-600">
                  <span>正文行高</span>
                  <span className="font-mono text-emerald-700">{(generationConfig.chatLineHeight ?? 1.7).toFixed(2)}</span>
                </span>
                <input
                  type="range"
                  min={1.4}
                  max={2.2}
                  step={0.05}
                  value={generationConfig.chatLineHeight ?? 1.7}
                  onChange={(e) => setGenerationConfig((prev) => ({ ...prev, chatLineHeight: Number(e.target.value) }))}
                  className="w-full accent-emerald-600"
                />
              </label>
              <label className="space-y-0.5">
                <span className="flex justify-between font-bold text-slate-600">
                  <span>气泡不透明度</span>
                  <span className="font-mono text-emerald-700">{generationConfig.bubbleOpacity ?? 100}%</span>
                </span>
                <input
                  type="range"
                  min={60}
                  max={100}
                  step={5}
                  value={generationConfig.bubbleOpacity ?? 100}
                  onChange={(e) => setGenerationConfig((prev) => ({ ...prev, bubbleOpacity: Number(e.target.value) }))}
                  className="w-full accent-emerald-600"
                />
              </label>
              <label className="space-y-0.5">
                <span className="flex justify-between font-bold text-slate-600">
                  <span>画布宽度（平板/宽屏）</span>
                  <span className="font-mono text-emerald-700">{generationConfig.chatWidthPercent ?? 100}%</span>
                </span>
                <input
                  type="range"
                  min={60}
                  max={100}
                  step={5}
                  value={generationConfig.chatWidthPercent ?? 100}
                  onChange={(e) => {
                    const v = Number(e.target.value);
                    setGenerationConfig((prev) => ({ ...prev, chatWidthPercent: v >= 100 ? undefined : v }));
                  }}
                  className="w-full accent-emerald-600"
                />
              </label>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 text-[10px]">
              <div className="flex items-center gap-1.5">
                <span className="font-bold text-slate-600">正文字体:</span>
                {([
                  ['system', '无衬线'],
                  ['serif', '文学衬线'],
                  ['mono', '等宽极客'],
                ] as const).map(([fam, label]) => (
                  <button
                    key={fam}
                    type="button"
                    onClick={() => setGenerationConfig((prev) => ({ ...prev, chatFontFamily: fam === 'system' ? undefined : fam }))}
                    className={`rounded-lg px-2 py-0.5 font-bold transition ${
                      (generationConfig.chatFontFamily || 'system') === fam
                        ? 'bg-emerald-600 text-white'
                        : 'border border-emerald-200 bg-white text-slate-600 hover:bg-emerald-50'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
              <label className="flex items-center gap-1.5 font-bold text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={generationConfig.reduceBlurEffects === true}
                  onChange={(e) => setGenerationConfig((prev) => ({ ...prev, reduceBlurEffects: e.target.checked || undefined }))}
                  className="h-3.5 w-3.5 rounded accent-emerald-600"
                />
                ⚡ 去毛玻璃提帧（No Blur）
              </label>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 text-[10px]">
              <div className="flex items-center gap-1.5">
                <span className="font-bold text-slate-600">头像形状:</span>
                {([
                  ['circle', '圆形'],
                  ['rounded', '圆角方'],
                  ['portrait', '竖幅卡'],
                ] as const).map(([shape, label]) => (
                  <button
                    key={shape}
                    type="button"
                    onClick={() => setGenerationConfig((prev) => ({ ...prev, avatarShape: shape }))}
                    className={`rounded-lg px-2 py-0.5 font-bold transition ${
                      (generationConfig.avatarShape || 'circle') === shape
                        ? 'bg-emerald-600 text-white'
                        : 'border border-emerald-200 bg-white text-slate-600 hover:bg-emerald-50'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
              <label className="inline-flex items-center gap-1.5 font-bold text-slate-600 cursor-pointer">
                <input
                  type="checkbox"
                  checked={generationConfig.bubbleBlur !== false}
                  onChange={(e) => setGenerationConfig((prev) => ({ ...prev, bubbleBlur: e.target.checked ? undefined : false }))}
                  className="accent-emerald-600"
                />
                <span>气泡毛玻璃质感</span>
              </label>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-emerald-200/60 pt-2 text-[10px]">
              <div className="flex items-center gap-1.5">
                <span className="font-bold text-slate-600">阅读宽度:</span>
                {([
                  ['compact', '紧凑'],
                  ['standard', '标准'],
                  ['wide', '宽屏'],
                  ['full', '全宽'],
                ] as const).map(([widthMode, label]) => (
                  <button
                    key={widthMode}
                    type="button"
                    onClick={() => setGenerationConfig((prev) => ({
                      ...prev,
                      chatMaxWidth: widthMode === 'standard' ? undefined : widthMode,
                    }))}
                    className={`rounded-lg px-2 py-0.5 font-bold transition ${
                      (generationConfig.chatMaxWidth || 'standard') === widthMode
                        ? 'bg-emerald-600 text-white'
                        : 'border border-emerald-200 bg-white text-slate-600 hover:bg-emerald-50'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
              <div className="flex flex-wrap items-center gap-3">
                <label className="inline-flex items-center gap-1.5 font-bold text-slate-600 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={generationConfig.reducedMotion === true}
                    onChange={(e) => setGenerationConfig((prev) => ({ ...prev, reducedMotion: e.target.checked || undefined }))}
                    className="accent-emerald-600"
                  />
                  <span>减弱动效 (A11y)</span>
                </label>
                <label className="inline-flex items-center gap-1.5 font-bold text-slate-600 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={generationConfig.highContrast === true}
                    onChange={(e) => setGenerationConfig((prev) => ({ ...prev, highContrast: e.target.checked || undefined }))}
                    className="accent-emerald-600"
                  />
                  <span>高对比度阅读</span>
                </label>
                <label className="inline-flex items-center gap-1.5 font-bold text-slate-600 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={generationConfig.fastUiMode === true}
                    onChange={(e) => setGenerationConfig((prev) => ({ ...prev, fastUiMode: e.target.checked || undefined }))}
                    className="accent-emerald-600"
                  />
                  <span>⚡ 极速流畅模式 (Fast UI)</span>
                </label>
                <label className="inline-flex items-center gap-1.5 font-bold text-slate-600 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={generationConfig.spoilerFreeMode === true}
                    onChange={(e) => setGenerationConfig((prev) => ({ ...prev, spoilerFreeMode: e.target.checked || undefined }))}
                    className="accent-emerald-600"
                  />
                  <span>🙈 角色库防剧透 (Spoiler-Free)</span>
                </label>
                <label className="inline-flex items-center gap-1.5 font-bold text-slate-600 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={externalMediaPolicy.forbidExternalMedia}
                    onChange={(e) => {
                      const next = saveTavernExternalMediaPolicy({
                        ...externalMediaPolicy,
                        forbidExternalMedia: e.target.checked,
                      });
                      setExternalMediaPolicy(next);
                    }}
                    className="accent-emerald-600"
                  />
                  <span>🔒 拦截正文外链图片防 IP 泄露 (forbid_external_media)</span>
                </label>
                {externalMediaPolicy.allowedCardIds.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setExternalMediaPolicy(saveTavernExternalMediaPolicy({ ...externalMediaPolicy, allowedCardIds: [] }))}
                    className="rounded-lg border border-amber-200 bg-amber-50 px-2 py-0.5 text-[9.5px] font-bold text-amber-700 hover:bg-amber-100"
                  >
                    清空已信任外链卡（{externalMediaPolicy.allowedCardIds.length}）
                  </button>
                )}
              </div>
              <div className="grid grid-cols-1 gap-2 pt-2 border-t border-emerald-200/60 sm:grid-cols-2">
                <div className="flex items-center justify-between gap-2 rounded-xl border border-emerald-200/70 bg-white/90 px-2.5 py-1.5">
                  <span className="text-[10px] font-bold text-slate-700">🎨 台词引号色 (Dialogue)</span>
                  <div className="flex items-center gap-1.5">
                    <input
                      type="color"
                      aria-label="台词引号颜色"
                      value={generationConfig.dialogueColor || '#c0265f'}
                      onChange={(e) => setGenerationConfig((prev) => ({ ...prev, dialogueColor: e.target.value }))}
                      className="h-5 w-6 cursor-pointer rounded border border-slate-200 bg-transparent p-0"
                    />
                    {generationConfig.dialogueColor && (
                      <button
                        type="button"
                        onClick={() => setGenerationConfig((prev) => ({ ...prev, dialogueColor: undefined }))}
                        className="text-[9px] font-bold text-slate-400 hover:text-rose-500"
                      >
                        重置
                      </button>
                    )}
                  </div>
                </div>
                <div className="flex items-center justify-between gap-2 rounded-xl border border-emerald-200/70 bg-white/90 px-2.5 py-1.5">
                  <span className="text-[10px] font-bold text-slate-700">🪶 旁白动作斜体色 (Italics)</span>
                  <div className="flex items-center gap-1.5">
                    <input
                      type="color"
                      aria-label="旁白斜体颜色"
                      value={generationConfig.italicsColor || '#4a6f94'}
                      onChange={(e) => setGenerationConfig((prev) => ({ ...prev, italicsColor: e.target.value }))}
                      className="h-5 w-6 cursor-pointer rounded border border-slate-200 bg-transparent p-0"
                    />
                    {generationConfig.italicsColor && (
                      <button
                        type="button"
                        onClick={() => setGenerationConfig((prev) => ({ ...prev, italicsColor: undefined }))}
                        className="text-[9px] font-bold text-slate-400 hover:text-rose-500"
                      >
                        重置
                      </button>
                    )}
                  </div>
                </div>
              </div>
            </div>

            <div className="space-y-1 pt-1 border-t border-emerald-200/60">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[10px] font-semibold text-slate-600">酒馆自定义 CSS（custom_css，安全净化，仅作用于酒馆界面）</span>
                <div className="flex gap-1.5">
                  <button
                    type="button"
                    onClick={() => setGenerationConfig((prev) => ({
                      ...prev,
                      customCss: '.tavern-chat-root .liquid-bubble-ai {\n  line-height: 1.85;\n  letter-spacing: 0.02em;\n}',
                    }))}
                    className="rounded-md border border-emerald-200 bg-white px-1.5 py-0.5 text-[9px] font-bold text-emerald-700 hover:bg-emerald-50"
                  >
                    填入阅读示例
                  </button>
                  {generationConfig.customCss && (
                    <button
                      type="button"
                      onClick={() => setGenerationConfig((prev) => ({ ...prev, customCss: undefined }))}
                      className="rounded-md border border-rose-200 bg-white px-1.5 py-0.5 text-[9px] font-bold text-rose-600 hover:bg-rose-50"
                    >
                      清空
                    </button>
                  )}
                </div>
              </div>
              <textarea
                rows={3}
                maxLength={8000}
                value={generationConfig.customCss || ''}
                onChange={(event) => setGenerationConfig((prev) => ({
                  ...prev,
                  customCss: event.target.value || undefined,
                }))}
                placeholder=".tavern-chat-root .liquid-bubble-ai { line-height: 1.85; }"
                className="w-full rounded-lg border border-emerald-200 bg-white p-1.5 font-mono text-[10px] text-slate-700 outline-none focus:border-emerald-400"
              />
            </div>
          </div>

          {/* 卡片 2：TTS 语音朗读与动态场景音效 */}
          <div className="space-y-2.5 rounded-2xl border border-indigo-200/80 bg-indigo-50/35 p-3">
            <div className="text-[11px] font-black text-indigo-900">🔊 语音朗读（TTS）与动态场景音效</div>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              <label className="text-[10px] font-semibold text-slate-600">
                TTS 语音朗读过滤（extensions/tts）
                <select
                  value={generationConfig.ttsNarrateMode || 'all'}
                  onChange={(event) => setGenerationConfig((prev) => ({
                    ...prev,
                    ttsNarrateMode: event.target.value as TavernTtsNarrateMode,
                  }))}
                  className="mt-1 w-full rounded-lg border border-indigo-200 bg-white px-2 py-1.5 text-[10px] text-slate-800 outline-none focus:border-indigo-400"
                >
                  <option value="all">朗读全文剧情与对白（默认）</option>
                  <option value="dialogues_only">跳过 *动作旁白* 与括号描写</option>
                  <option value="quoted_only">仅朗读引号内台词（“...” / 「...」）</option>
                </select>
              </label>
              <label className="text-[10px] font-semibold text-slate-600">
                语音朗读倍速 ({(generationConfig.ttsPlaybackRate ?? 1).toFixed(2)}x)
                <input
                  type="range"
                  min={0.7}
                  max={1.8}
                  step={0.05}
                  value={generationConfig.ttsPlaybackRate ?? 1}
                  onChange={(event) => {
                    const v = Number(event.target.value);
                    setGenerationConfig((prev) => ({
                      ...prev,
                      ttsPlaybackRate: Math.abs(v - 1) < 0.01 ? undefined : v,
                    }));
                  }}
                  className="mt-2 w-full accent-indigo-600"
                />
              </label>
            </div>
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5">
              <label className="flex items-center gap-1.5 text-[10px] font-semibold text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={generationConfig.ttsSkipCodeblocks !== false}
                  onChange={(event) => setGenerationConfig((prev) => ({
                    ...prev,
                    ttsSkipCodeblocks: event.target.checked ? undefined : false,
                  }))}
                  className="h-3.5 w-3.5 rounded accent-indigo-600"
                />
                跳过代码块
              </label>
              <label className="flex items-center gap-1.5 text-[10px] font-semibold text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={generationConfig.ttsNarrateTranslatedOnly === true}
                  onChange={(event) => setGenerationConfig((prev) => ({
                    ...prev,
                    ttsNarrateTranslatedOnly: event.target.checked || undefined,
                  }))}
                  className="h-3.5 w-3.5 rounded accent-indigo-600"
                />
                有译文时优先读译文
              </label>
              <label className="flex items-center gap-1.5 text-[10px] font-semibold text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={generationConfig.ttsIgnoreBrackets === true}
                  onChange={(event) => setGenerationConfig((prev) => ({
                    ...prev,
                    ttsIgnoreBrackets: event.target.checked || undefined,
                  }))}
                  className="h-3.5 w-3.5 rounded accent-indigo-600"
                />
                跳过括号心理/旁白
              </label>
              <label className="flex items-center gap-1.5 text-[10px] font-semibold text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={generationConfig.ttsNarrateByParagraphs === true}
                  onChange={(event) => setGenerationConfig((prev) => ({
                    ...prev,
                    ttsNarrateByParagraphs: event.target.checked || undefined,
                  }))}
                  className="h-3.5 w-3.5 rounded accent-indigo-600"
                />
                逐段流式播报（首段秒出声）
              </label>
              <label className="flex items-center gap-1.5 text-[10px] font-semibold text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={generationConfig.ttsApplyRegex === true}
                  onChange={(event) => setGenerationConfig((prev) => ({
                    ...prev,
                    ttsApplyRegex: event.target.checked || undefined,
                  }))}
                  className="h-3.5 w-3.5 rounded accent-indigo-600"
                />
                朗读前正则净化
              </label>
              {generationConfig.ttsApplyRegex && (
                <input
                  type="text"
                  value={generationConfig.ttsRegexPattern || ''}
                  onChange={(event) => setGenerationConfig((prev) => ({
                    ...prev,
                    ttsRegexPattern: event.target.value.slice(0, 300) || undefined,
                  }))}
                  placeholder="剔除正则（如 /【[^】]+】|\\[[^\\]]+\\]/g，不改聊天正文）"
                  className="w-full rounded-xl border border-indigo-200 bg-white px-2.5 py-1.5 font-mono text-[10px] text-slate-700 outline-none focus:border-indigo-400"
                />
              )}
              <label className="flex items-center gap-1.5 text-[10px] font-semibold text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={generationConfig.ttsDualVoiceEnabled === true}
                  onChange={(event) => setGenerationConfig((prev) => ({
                    ...prev,
                    ttsDualVoiceEnabled: event.target.checked || undefined,
                  }))}
                  className="h-3.5 w-3.5 rounded accent-indigo-600"
                />
                旁白 / 台词双音色分轨朗读
              </label>
              <span className="inline-flex items-center gap-1.5">
                <label className="flex items-center gap-1.5 text-[10px] font-semibold text-slate-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={generationConfig.playMessageSound === true}
                    onChange={(event) => setGenerationConfig((prev) => ({
                      ...prev,
                      playMessageSound: event.target.checked || undefined,
                    }))}
                    className="h-3.5 w-3.5 rounded accent-indigo-600"
                  />
                  回复完成轻提示音
                </label>
                <button
                  type="button"
                  onClick={() => { playTavernReplyChime(); }}
                  className="rounded-md border border-indigo-200 bg-white px-1.5 py-0.5 text-[9px] font-bold text-indigo-700 hover:bg-indigo-50"
                >
                  试听
                </button>
                {generationConfig.playMessageSound === true && (
                  <label className="flex items-center gap-1 text-[9.5px] font-semibold text-slate-600 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={generationConfig.playSoundUnfocused === true}
                      onChange={(event) => setGenerationConfig((prev) => ({
                        ...prev,
                        playSoundUnfocused: event.target.checked || undefined,
                      }))}
                      className="h-3 w-3 rounded accent-indigo-600"
                    />
                    仅后台/失焦响铃
                  </label>
                )}
              </span>
            </div>

            {(() => {
              const ttsVoiceOptions = getTavernTtsVoiceOptions(systemTtsEngine);
              const speakerMapEntries = Object.entries(generationConfig.ttsSpeakerVoiceMap || {});
              return (
                <div className="space-y-2 rounded-xl border border-indigo-200/70 bg-white/85 p-2.5">
                  {generationConfig.ttsDualVoiceEnabled && (
                    <label className="block text-[10px] font-semibold text-slate-700">
                      🎙️ 旁白专属音色（引号外旁白使用此音色，引号内台词使用角色音色）
                      {ttsVoiceOptions.length > 0 ? (
                        <select
                          value={generationConfig.ttsNarratorVoiceId || ''}
                          onChange={(e) => setGenerationConfig((prev) => ({
                            ...prev,
                            ttsNarratorVoiceId: e.target.value || undefined,
                          }))}
                          className="mt-1 w-full rounded-xl border border-indigo-200 bg-white px-2.5 py-1.5 text-[10.5px] text-slate-800"
                        >
                          <option value="">默认系统音色（未指定旁白声优）</option>
                          {ttsVoiceOptions.map((opt) => (
                            <option key={opt.id} value={opt.id}>{opt.name} · {opt.gender}（{opt.detail}）</option>
                          ))}
                        </select>
                      ) : (
                        <input
                          type="text"
                          value={generationConfig.ttsNarratorVoiceId || ''}
                          onChange={(e) => setGenerationConfig((prev) => ({
                            ...prev,
                            ttsNarratorVoiceId: e.target.value.trim().slice(0, 120) || undefined,
                          }))}
                          placeholder="输入旁白音色 ID（切换硅基流动 / 火山 TTS 后可下拉选择）"
                          className="mt-1 w-full rounded-xl border border-indigo-200 bg-white px-2.5 py-1.5 text-[10.5px] text-slate-800"
                        />
                      )}
                    </label>
                  )}

                  <div className="space-y-1.5">
                    <div className="text-[10px] font-bold text-indigo-800">
                      🎭 群聊 / 多角色分声优映射（ST voiceMap，共 {speakerMapEntries.length} 条）
                    </div>
                    <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-[1fr_1fr_auto]">
                      <input
                        type="text"
                        value={speakerVoiceNameDraft}
                        onChange={(e) => setSpeakerVoiceNameDraft(e.target.value)}
                        placeholder="发言角色名（如 莲 / 林汐）"
                        className="rounded-lg border border-indigo-200 bg-white px-2 py-1 text-[10px] text-slate-800"
                      />
                      {ttsVoiceOptions.length > 0 ? (
                        <select
                          value={speakerVoiceIdDraft}
                          onChange={(e) => setSpeakerVoiceIdDraft(e.target.value)}
                          className="rounded-lg border border-indigo-200 bg-white px-2 py-1 text-[10px] text-slate-800"
                        >
                          <option value="">选择专属声优…</option>
                          {ttsVoiceOptions.map((opt) => (
                            <option key={opt.id} value={opt.id}>{opt.name} ({opt.gender})</option>
                          ))}
                        </select>
                      ) : (
                        <input
                          type="text"
                          value={speakerVoiceIdDraft}
                          onChange={(e) => setSpeakerVoiceIdDraft(e.target.value)}
                          placeholder="音色 ID"
                          className="rounded-lg border border-indigo-200 bg-white px-2 py-1 text-[10px] text-slate-800"
                        />
                      )}
                      <button
                        type="button"
                        disabled={!speakerVoiceNameDraft.trim() || !speakerVoiceIdDraft.trim()}
                        onClick={() => {
                          const name = speakerVoiceNameDraft.trim().slice(0, 60);
                          const voiceId = speakerVoiceIdDraft.trim().slice(0, 120);
                          if (!name || !voiceId) return;
                          setGenerationConfig((prev) => ({
                            ...prev,
                            ttsSpeakerVoiceMap: { ...(prev.ttsSpeakerVoiceMap || {}), [name]: voiceId },
                          }));
                          setSpeakerVoiceNameDraft('');
                          setSpeakerVoiceIdDraft('');
                        }}
                        className="rounded-lg bg-indigo-600 px-2.5 py-1 text-[10px] font-bold text-white disabled:opacity-40"
                      >
                        绑定
                      </button>
                    </div>
                    {speakerMapEntries.length > 0 && (
                      <div className="flex flex-wrap gap-1">
                        {speakerMapEntries.map(([spName, vId]) => {
                          const matchedOpt = ttsVoiceOptions.find((o) => o.id === vId);
                          return (
                            <span key={spName} className="inline-flex items-center gap-1 rounded-lg border border-indigo-200 bg-indigo-50/70 px-2 py-0.5 text-[9.5px] font-semibold text-indigo-800">
                              {spName} → {matchedOpt?.name || vId}
                              <button
                                type="button"
                                onClick={() => {
                                  setGenerationConfig((prev) => {
                                    const next = { ...(prev.ttsSpeakerVoiceMap || {}) };
                                    delete next[spName];
                                    return { ...prev, ttsSpeakerVoiceMap: Object.keys(next).length > 0 ? next : undefined };
                                  });
                                }}
                                className="text-indigo-400 hover:text-rose-600"
                                aria-label={`移除 ${spName} 声优绑定`}
                              >
                                ×
                              </button>
                            </span>
                          );
                        })}
                      </div>
                    )}
                  </div>
                </div>
              );
            })()}

            <div className="rounded-xl border border-indigo-200/70 bg-white/80 p-2.5 flex items-center justify-between gap-2">
              <div className="min-w-0">
                <div className="text-[10.5px] font-black text-indigo-900">🌧️ 动态场景音效联动（ST Dynamic Audio）</div>
                <div className="text-[9.5px] text-slate-500">
                  AI 回复出现雨夜、壁炉、咖啡馆、海边、森林等场景描写时自动切换环境白噪音
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  const next = setDynamicSceneAudioEnabled(!dynamicAudioEnabled);
                  setDynamicAudioEnabled(next);
                }}
                className={`shrink-0 rounded-full px-3 py-1 text-[10px] font-black transition ${
                  dynamicAudioEnabled
                    ? 'bg-indigo-600 text-white shadow-xs'
                    : 'border border-slate-200 bg-slate-100 text-slate-600'
                }`}
              >
                {dynamicAudioEnabled ? '已开启' : '已关闭'}
              </button>
            </div>
          </div>

          {/* 卡片 3：免提语音对话增强 */}
          <div className="space-y-2 rounded-2xl border border-sky-200/90 bg-sky-50/40 p-3 text-[10px]">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-[11px] font-black text-sky-900">🎙️ 免提语音对话增强（ST Speech Recognition）</span>
              <label className="inline-flex items-center gap-1.5 font-bold text-sky-800 cursor-pointer">
                <input
                  type="checkbox"
                  checked={sttHandsFree.autoSend}
                  onChange={(e) => setSttHandsFree(saveTavernSttConfig({ autoSend: e.target.checked }))}
                  className="accent-sky-600"
                />
                <span>识别后自动发送 (Auto-Send)</span>
              </label>
            </div>
            <label className="block font-semibold text-slate-600">
              <span>唤醒词过滤（逗号分隔，留空表示不过滤；如：小酒馆, 角色名）</span>
              <input
                type="text"
                value={sttWakeDraft}
                onChange={(e) => {
                  setSttWakeDraft(e.target.value);
                  const words = e.target.value.split(/[,，]+/).map((s) => s.trim()).filter(Boolean);
                  setSttHandsFree(saveTavernSttConfig({ wakeWords: words }));
                }}
                placeholder="留空则所有语音均生效；填写后仅以唤醒词开头的语音触发"
                className="mt-1 w-full rounded-lg border border-sky-200 bg-white px-2 py-1.5 text-[10px] text-slate-800 outline-none focus:border-sky-400"
              />
            </label>
            <p className="text-[9.5px] text-sky-800/80">
              内置语音口令：{sttHandsFree.commandMappings.map((m) => `「${m.phrase}」→ ${m.command}`).join(' · ')}
            </p>
          </div>

          <button
            type="button"
            onClick={handleGenerationConfigSave}
            className="flex w-full items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-pink-500 via-rose-500 to-pink-600 py-3 text-xs font-bold text-white shadow-md shadow-pink-500/25 transition active:scale-[0.98] hover:brightness-105"
          >
            {generationSavedToast ? <Check className="h-4 w-4" /> : <Sparkles className="h-4 w-4" />}
            {generationSavedToast ? '外观与语音设置已保存' : '保存外观与语音设置'}
          </button>
        </section>
      )}

      {/* 3. AI 生图通道 */}
      {activeSection === 'image' && (
        <section className="rounded-3xl border border-pink-100/90 bg-white p-4 sm:p-5 shadow-[0_4px_20px_rgba(233,104,146,0.06)] text-slate-800 space-y-4">
          <div className="flex items-start gap-3">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-2xl bg-pink-50 border border-pink-200 text-pink-600 shadow-sm">
              <ImageIcon className="h-5 w-5" />
            </div>
            <div>
              <h4 className="text-sm font-black text-slate-800">AI 生图通道</h4>
              <p className="mt-0.5 text-[10.5px] leading-relaxed text-slate-500">
                用于每条 AI 回复下方的小图片插图生成。底部六宫格仍生成免费本地图卡，两者互不影响。
              </p>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-1.5 rounded-2xl bg-pink-50/60 p-1.5 border border-pink-100">
            {([
              ['system', '复用系统设置'],
              ['siliconflow', '硅基流动生图'],
              ['volcengine_plan', '火山 Plan 生图'],
              ['local_sd', '本地 SD / ComfyUI'],
              ['custom', '专用生图 API'],
            ] as const).map(([provider, label]) => {
              const isSelected = imageConfig.provider === provider;
              return (
                <button
                  key={provider}
                  type="button"
                  aria-pressed={isSelected}
                  onClick={() => {
                    if (imageConfig.provider !== provider) resetLocalSdResources();
                    setImageConfig((current) => {
                      if (current.provider === provider) return current;
                      if (provider === 'siliconflow') return {
                        ...current,
                        provider,
                        baseUrl: SILICONFLOW_IMAGE_BASE_URL,
                        model: DEFAULT_SILICONFLOW_IMAGE_MODEL,
                        imageSize: DEFAULT_SILICONFLOW_IMAGE_SIZE,
                        numInferenceSteps: DEFAULT_SILICONFLOW_IMAGE_STEPS,
                        seed: undefined,
                        negativePrompt: '',
                        apiKey: '',
                        rememberApiKey: false,
                      };
                      if (provider === 'volcengine_plan') return {
                        ...current,
                        provider,
                        baseUrl: VOLCENGINE_PLAN_IMAGE_BASE_URL,
                        model: VOLCENGINE_PLAN_IMAGE_MODEL,
                        apiKey: '',
                        rememberApiKey: false,
                      };
                      if (provider === 'local_sd') return {
                        ...current,
                        provider,
                        baseUrl: LOCAL_SD_DEFAULT_BASE_URL,
                        model: '',
                        numInferenceSteps: LOCAL_SD_DEFAULT_STEPS,
                        seed: undefined,
                        negativePrompt: '',
                        localSdBackend: LOCAL_SD_DEFAULT_BACKEND,
                        sdSampler: LOCAL_SD_DEFAULT_SAMPLER,
                        sdScheduler: COMFYUI_DEFAULT_SCHEDULER,
                        sdCfgScale: LOCAL_SD_DEFAULT_CFG_SCALE,
                        sdWidth: LOCAL_SD_DEFAULT_WIDTH,
                        sdHeight: LOCAL_SD_DEFAULT_HEIGHT,
                        apiKey: '',
                        rememberApiKey: false,
                      };
                      if (provider === 'system') return {
                        ...current,
                        provider,
                        baseUrl: '',
                        model: 'Kwai-Kolors/Kolors',
                        apiKey: '',
                        rememberApiKey: false,
                      };
                      return {
                        ...current,
                        provider,
                        baseUrl: SILICONFLOW_IMAGE_BASE_URL,
                        model: 'Kwai-Kolors/Kolors',
                        apiKey: '',
                        rememberApiKey: false,
                      };
                    });
                  }}
                  className={`rounded-xl px-2.5 py-2 text-xs font-bold transition ${
                    isSelected
                      ? 'bg-gradient-to-r from-pink-500 to-rose-500 text-white shadow-sm'
                      : 'text-slate-600 hover:text-pink-600 hover:bg-white/60'
                  } ${provider === 'custom' ? 'col-span-2' : ''}`}
                >
                  {label}
                </button>
              );
            })}
          </div>

          {imageConfig.provider === 'siliconflow' ? (
            <div className="space-y-3.5">
              <div className="rounded-2xl border border-pink-200 bg-pink-50/70 p-3 text-xs leading-relaxed text-slate-700">
                固定调用 <span className="font-mono text-pink-600 font-bold">{SILICONFLOW_IMAGE_BASE_URL}/images/generations</span>。Image Edit 模型会自动将当前消息图片或角色立绘作为参考图。
              </div>
              <div>
                <label htmlFor="tavern-siliconflow-image-api-key" className="text-xs font-semibold text-slate-700">硅基流动 API Key</label>
                <input
                  id="tavern-siliconflow-image-api-key"
                  type="password"
                  autoComplete="off"
                  value={imageConfig.apiKey}
                  onChange={(event) => setImageConfig({ ...imageConfig, apiKey: event.target.value })}
                  placeholder="sk-..."
                  className="mt-1 w-full rounded-xl border border-pink-100 bg-pink-50/20 px-3 py-2 text-xs text-slate-800 placeholder-slate-400 outline-none focus:border-pink-400 focus:bg-white focus:ring-2 focus:ring-pink-200/50 transition"
                />
              </div>
              <label className="flex items-center gap-2 text-[11px] text-slate-600 cursor-pointer">
                <input
                  type="checkbox"
                  checked={imageConfig.rememberApiKey}
                  onChange={(event) => setImageConfig({ ...imageConfig, rememberApiKey: event.target.checked })}
                  className="h-3.5 w-3.5 rounded border-pink-200 bg-white accent-pink-500"
                />
                在此设备记住硅基流动生图 Key
              </label>
            </div>
          ) : imageConfig.provider === 'volcengine_plan' ? (
            <div className="rounded-2xl border border-amber-200 bg-amber-50/80 p-3.5 text-xs leading-relaxed text-amber-900">
              使用 <span className="font-mono text-amber-700 font-bold">{VOLCENGINE_PLAN_IMAGE_BASE_URL}/images/generations</span> 与 <span className="font-mono text-amber-700 font-bold">{VOLCENGINE_PLAN_IMAGE_MODEL}</span>。需系统设置当前为火山方舟通道并自动复用其 Key；若要保留其他文字模型，请改用专用生图 API。
            </div>
          ) : imageConfig.provider === 'local_sd' ? (
            <div className="space-y-3.5">
              <div className="rounded-2xl border border-sky-200 bg-sky-50/80 p-3.5 text-xs leading-relaxed text-sky-900">
                同时支持 ComfyUI 工作流 API 与 AUTOMATIC1111/Forge。电脑网页端使用 127.0.0.1；手机 App 请填写电脑的局域网 IP（例如 http://192.168.1.100:7860）。
              </div>
              <div>
                <p className="text-xs font-semibold text-slate-700">本地后端引擎</p>
                <div className="mt-1.5 grid grid-cols-3 gap-1 rounded-xl bg-pink-50/60 p-1 border border-pink-100">
                  {([['auto', '自动识别'], ['a1111', 'A1111/Forge'], ['comfyui', 'ComfyUI']] as const).map(([backend, label]) => (
                    <button
                      key={backend}
                      type="button"
                      aria-pressed={(imageConfig.localSdBackend || LOCAL_SD_DEFAULT_BACKEND) === backend}
                      onClick={() => {
                        resetLocalSdResources();
                        setImageConfig((current) => ({
                          ...current,
                          localSdBackend: backend,
                          sdSampler: backend === 'comfyui' ? COMFYUI_DEFAULT_SAMPLER : backend === 'a1111' ? LOCAL_SD_DEFAULT_SAMPLER : current.sdSampler,
                        }));
                      }}
                      className={`rounded-lg px-2 py-1.5 text-xs font-bold transition ${(imageConfig.localSdBackend || LOCAL_SD_DEFAULT_BACKEND) === backend ? 'bg-pink-500 text-white shadow-xs' : 'text-slate-600 hover:text-pink-600'}`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>
              <div>
                <label htmlFor="tavern-local-sd-base-url" className="text-xs font-semibold text-slate-700">本地 WebUI / ComfyUI 地址</label>
                <input
                  id="tavern-local-sd-base-url"
                  value={imageConfig.baseUrl}
                  onChange={(event) => {
                    resetLocalSdResources();
                    setImageConfig({ ...imageConfig, baseUrl: event.target.value });
                  }}
                  placeholder="http://192.168.1.100:7860"
                  className="mt-1 w-full rounded-xl border border-pink-100 bg-pink-50/20 px-3 py-2 font-mono text-xs text-slate-800 outline-none focus:border-pink-400 focus:bg-white focus:ring-2 focus:ring-pink-200/50 transition"
                />
              </div>
            </div>
          ) : imageConfig.provider === 'system' ? (
            <div className="space-y-2">
              <div className="rounded-2xl border border-emerald-200 bg-emerald-50/80 p-3.5 text-xs leading-relaxed text-emerald-900">
                复用“系统设置”的 API 地址与密钥，在此单独指定图片模型。当前端点必须支持 <span className="font-mono text-emerald-700 font-bold">/images/generations</span>。
              </div>
              <div className="rounded-2xl border border-amber-200 bg-amber-50/80 p-3.5 text-xs leading-relaxed text-amber-900">
                火山方舟 Plan 属于专属纯文本对话通道，不支持图片生成。如需生图请改用专用生图 API 或硅基流动。
              </div>
            </div>
          ) : (
            <div className="space-y-3.5">
              <div>
                <label htmlFor="tavern-image-api-key" className="text-xs font-semibold text-slate-700">生图 API Key</label>
                <input
                  id="tavern-image-api-key"
                  type="password"
                  autoComplete="off"
                  value={imageConfig.apiKey}
                  onChange={(event) => setImageConfig({ ...imageConfig, apiKey: event.target.value })}
                  placeholder="sk-..."
                  className="mt-1 w-full rounded-xl border border-pink-100 bg-pink-50/20 px-3 py-2 text-xs text-slate-800 placeholder-slate-400 outline-none focus:border-pink-400 focus:bg-white focus:ring-2 focus:ring-pink-200/50 transition"
                />
              </div>
              <div>
                <label htmlFor="tavern-image-base-url" className="text-xs font-semibold text-slate-700">生图 API Base URL</label>
                <input
                  id="tavern-image-base-url"
                  value={imageConfig.baseUrl}
                  onChange={(event) => setImageConfig((current) => {
                    const next = { ...current, baseUrl: event.target.value };
                    return getTavernImageCredentialScope(current) === getTavernImageCredentialScope(next)
                      ? next
                      : { ...next, apiKey: '', rememberApiKey: false };
                  })}
                  placeholder="https://api.siliconflow.cn/v1"
                  className="mt-1 w-full rounded-xl border border-pink-100 bg-pink-50/20 px-3 py-2 font-mono text-xs text-slate-800 outline-none focus:border-pink-400 focus:bg-white focus:ring-2 focus:ring-pink-200/50 transition"
                />
              </div>
              <label className="flex items-center gap-2 text-[11px] text-slate-600 cursor-pointer">
                <input
                  type="checkbox"
                  checked={imageConfig.rememberApiKey}
                  onChange={(event) => setImageConfig({ ...imageConfig, rememberApiKey: event.target.checked })}
                  className="h-3.5 w-3.5 rounded border-pink-200 bg-white accent-pink-500"
                />
                在此设备记住生图 API Key
              </label>
            </div>
          )}

          <div>
            <div className="flex items-center justify-between gap-2">
              <label htmlFor="tavern-image-model" className="text-xs font-semibold text-slate-700">
                {imageConfig.provider === 'local_sd' ? 'SD 大模型 / Checkpoint' : '图片模型 ID'}
              </label>
              {imageConfig.provider === 'local_sd' && (
                <button
                  type="button"
                  disabled={localSdResourcesLoading}
                  onClick={() => void refreshLocalSdResources()}
                  className="flex items-center gap-1 rounded-xl border border-pink-200 bg-pink-50 px-2.5 py-1 text-[10px] font-bold text-pink-700 hover:bg-pink-100 disabled:opacity-50 transition"
                >
                  <RefreshCw className={`h-3 w-3 ${localSdResourcesLoading ? 'animate-spin' : ''}`} />
                  {localSdResourcesLoading ? '读取中' : '读取 WebUI'}
                </button>
              )}
            </div>
            {imageConfig.provider === 'local_sd' && localSdModels.length > 0 ? (
              <select
                id="tavern-image-model"
                value={imageConfig.model}
                onChange={(event) => setImageConfig({ ...imageConfig, model: event.target.value })}
                className="mt-1.5 w-full rounded-xl border border-pink-100 bg-white px-3 py-2 font-mono text-xs text-slate-800 outline-none focus:border-pink-400 focus:ring-2 focus:ring-pink-200/50 transition"
              >
                <option value="">使用 WebUI 当前激活模型</option>
                {imageConfig.model && !localSdModels.includes(imageConfig.model) && <option value={imageConfig.model}>{imageConfig.model}</option>}
                {localSdModels.map((model) => <option key={model} value={model}>{model}</option>)}
              </select>
            ) : (
              <input
                id="tavern-image-model"
                value={imageConfig.model}
                readOnly={imageConfig.provider === 'siliconflow'}
                onChange={(event) => setImageConfig({ ...imageConfig, model: event.target.value })}
                placeholder={imageConfig.provider === 'local_sd' ? '留空使用 WebUI 当前模型，或点击右上角读取' : 'Kwai-Kolors/Kolors'}
                className="mt-1.5 w-full rounded-xl border border-pink-100 bg-pink-50/20 px-3 py-2 font-mono text-xs text-slate-800 placeholder-slate-400 outline-none focus:border-pink-400 focus:bg-white focus:ring-2 focus:ring-pink-200/50 read-only:opacity-80 transition"
              />
            )}
            {imageConfig.provider === 'local_sd' && localSdResourceMessage && (
              <p className={`mt-1.5 text-[10px] leading-4 ${localSdModels.length > 0 || localSdSamplers.length > 0 ? 'text-emerald-700 font-semibold' : 'text-amber-700 font-semibold'}`}>
                {localSdResourceMessage}
              </p>
            )}
            {imageConfig.provider !== 'local_sd' && (
              <div className="mt-2 flex flex-wrap gap-1.5">
                {(imageConfig.provider === 'siliconflow'
                  ? SILICONFLOW_IMAGE_MODELS.map((model) => model.id)
                  : ['Kwai-Kolors/Kolors', 'Qwen/Qwen-Image']
                ).map((model) => (
                  <button
                    key={model}
                    type="button"
                    onClick={() => setImageConfig({ ...imageConfig, model })}
                    className={`rounded-full border px-2.5 py-1 font-mono text-[9px] font-semibold transition ${
                      imageConfig.model === model
                        ? 'border-pink-400 bg-gradient-to-r from-pink-500 to-rose-500 text-white shadow-xs'
                        : 'border-pink-100 bg-pink-50/40 text-slate-600 hover:border-pink-200 hover:text-pink-700 hover:bg-white'
                    }`}
                  >
                    {model}
                  </button>
                ))}
              </div>
            )}
          </div>

          {imageConfig.provider === 'siliconflow' && (
            <div className="space-y-3.5 rounded-2xl border border-pink-100 bg-pink-50/30 p-3.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-bold text-slate-800">硅基流动生成参数</span>
                <span className="rounded-full border border-pink-200 bg-pink-50 px-2 py-0.5 text-[9px] font-bold text-pink-600">官方标准</span>
              </div>

              {!isSiliconflowImageEditModel(imageConfig.model) && (
                <div>
                  <label htmlFor="sf-image-size" className="block text-xs font-semibold text-slate-700">图片比例与分辨率</label>
                  <select
                    id="sf-image-size"
                    value={imageConfig.imageSize || DEFAULT_SILICONFLOW_IMAGE_SIZE}
                    onChange={(event) => setImageConfig({ ...imageConfig, imageSize: event.target.value })}
                    className="mt-1 w-full rounded-xl border border-pink-100 bg-white px-3 py-2 text-xs text-slate-800 outline-none focus:border-pink-400 focus:ring-2 focus:ring-pink-200/50 transition"
                  >
                    {SILICONFLOW_QWEN_IMAGE_SIZES.map((size) => (
                      <option key={size.id} value={size.id}>{size.label} · {size.id}</option>
                    ))}
                  </select>
                </div>
              )}

              {isSiliconflowImageEditModel(imageConfig.model) && (
                <div className="rounded-xl border border-amber-200 bg-amber-50/80 px-3 py-2 text-[10px] text-amber-800">
                  编辑模型自动以参考图片尺寸输出，无需设置固定分辨率。
                </div>
              )}

              <div>
                <div className="flex items-center justify-between text-xs">
                  <span className="font-semibold text-slate-700">推理步数 Steps</span>
                  <span className="rounded-md border border-pink-200 bg-white px-2 py-0.5 font-mono text-[11px] font-bold text-pink-600 shadow-xs">
                    {imageConfig.numInferenceSteps || DEFAULT_SILICONFLOW_IMAGE_STEPS}
                  </span>
                </div>
                <input
                  type="range"
                  min="1"
                  max="100"
                  step="1"
                  value={imageConfig.numInferenceSteps || DEFAULT_SILICONFLOW_IMAGE_STEPS}
                  onChange={(event) => setImageConfig({ ...imageConfig, numInferenceSteps: Number(event.target.value) })}
                  className="mt-2 w-full accent-pink-500 cursor-pointer"
                />
              </div>

              <div>
                <label htmlFor="sf-image-seed" className="block text-xs font-semibold text-slate-700">随机种子 Seed（留空随机）</label>
                <input
                  id="sf-image-seed"
                  type="number"
                  min="0"
                  max="9999999999"
                  step="1"
                  value={imageConfig.seed ?? ''}
                  onChange={(event) => setImageConfig({ ...imageConfig, seed: event.target.value === '' ? undefined : Number(event.target.value) })}
                  placeholder="0 - 9999999999"
                  className="mt-1 w-full rounded-xl border border-pink-100 bg-white px-3 py-2 font-mono text-xs text-slate-800 placeholder-slate-400 outline-none focus:border-pink-400 focus:ring-2 focus:ring-pink-200/50 transition"
                />
              </div>

              <div>
                <label htmlFor="sf-negative-prompt" className="block text-xs font-semibold text-slate-700">负面提示词 Negative Prompt</label>
                <textarea
                  id="sf-negative-prompt"
                  value={imageConfig.negativePrompt || ''}
                  onChange={(event) => setImageConfig({ ...imageConfig, negativePrompt: event.target.value })}
                  maxLength={2000}
                  rows={2}
                  placeholder="例如：模糊、低清晰度、多余手指、文字、水印"
                  className="mt-1 w-full resize-y rounded-xl border border-pink-100 bg-white px-3 py-2 text-xs leading-relaxed text-slate-800 placeholder-slate-400 outline-none focus:border-pink-400 focus:ring-2 focus:ring-pink-200/50 transition"
                />
                <span className="mt-0.5 block text-right text-[9px] text-slate-500">{(imageConfig.negativePrompt || '').length}/2000</span>
              </div>
            </div>
          )}

          {imageConfig.provider === 'local_sd' && (
            <div className="space-y-3.5 rounded-2xl border border-pink-100 bg-pink-50/30 p-3.5">
              <span className="text-xs font-bold text-slate-800">本地 SD / ComfyUI 生成参数</span>

              <div>
                <label htmlFor="sd-sampler" className="block text-xs font-semibold text-slate-700">采样器 Sampler</label>
                <select
                  id="sd-sampler"
                  value={imageConfig.sdSampler || LOCAL_SD_DEFAULT_SAMPLER}
                  onChange={(event) => setImageConfig({ ...imageConfig, sdSampler: event.target.value })}
                  className="mt-1 w-full rounded-xl border border-pink-100 bg-white px-3 py-2 text-xs text-slate-800 outline-none focus:border-pink-400 focus:ring-2 focus:ring-pink-200/50 transition"
                >
                  {[...new Set([
                    imageConfig.sdSampler || LOCAL_SD_DEFAULT_SAMPLER,
                    ...(localSdSamplers.length > 0 ? localSdSamplers : LOCAL_SD_SAMPLERS),
                  ])].map((sampler) => <option key={sampler} value={sampler}>{sampler}</option>)}
                </select>
              </div>

              {((imageConfig.localSdBackend === 'comfyui') || localSdSchedulers.length > 0) && (
                <div>
                  <label htmlFor="sd-scheduler" className="block text-xs font-semibold text-slate-700">ComfyUI 调度器 Scheduler</label>
                  <select
                    id="sd-scheduler"
                    value={imageConfig.sdScheduler || COMFYUI_DEFAULT_SCHEDULER}
                    onChange={(event) => setImageConfig({ ...imageConfig, sdScheduler: event.target.value })}
                    className="mt-1 w-full rounded-xl border border-pink-100 bg-white px-3 py-2 text-xs text-slate-800 outline-none focus:border-pink-400 focus:ring-2 focus:ring-pink-200/50 transition"
                  >
                    {[...new Set([imageConfig.sdScheduler || COMFYUI_DEFAULT_SCHEDULER, ...localSdSchedulers])].map((scheduler) => (
                      <option key={scheduler} value={scheduler}>{scheduler}</option>
                    ))}
                  </select>
                </div>
              )}

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label htmlFor="sd-width" className="block text-xs font-semibold text-slate-700">宽度 Width</label>
                  <input
                    id="sd-width"
                    type="number"
                    min="256"
                    max="2048"
                    step="8"
                    value={imageConfig.sdWidth || LOCAL_SD_DEFAULT_WIDTH}
                    onChange={(event) => setImageConfig({ ...imageConfig, sdWidth: Number(event.target.value) })}
                    className="mt-1 w-full rounded-xl border border-pink-100 bg-white px-3 py-2 font-mono text-xs text-slate-800 outline-none focus:border-pink-400 focus:ring-2 focus:ring-pink-200/50 transition"
                  />
                </div>
                <div>
                  <label htmlFor="sd-height" className="block text-xs font-semibold text-slate-700">高度 Height</label>
                  <input
                    id="sd-height"
                    type="number"
                    min="256"
                    max="2048"
                    step="8"
                    value={imageConfig.sdHeight || LOCAL_SD_DEFAULT_HEIGHT}
                    onChange={(event) => setImageConfig({ ...imageConfig, sdHeight: Number(event.target.value) })}
                    className="mt-1 w-full rounded-xl border border-pink-100 bg-white px-3 py-2 font-mono text-xs text-slate-800 outline-none focus:border-pink-400 focus:ring-2 focus:ring-pink-200/50 transition"
                  />
                </div>
              </div>

              <div>
                <div className="flex items-center justify-between text-xs">
                  <span className="font-semibold text-slate-700">推理步数 Steps</span>
                  <span className="rounded-md border border-pink-200 bg-white px-2 py-0.5 font-mono text-[11px] font-bold text-pink-600 shadow-xs">
                    {imageConfig.numInferenceSteps || LOCAL_SD_DEFAULT_STEPS}
                  </span>
                </div>
                <input
                  type="range"
                  min="1"
                  max="150"
                  step="1"
                  value={imageConfig.numInferenceSteps || LOCAL_SD_DEFAULT_STEPS}
                  onChange={(event) => setImageConfig({ ...imageConfig, numInferenceSteps: Number(event.target.value) })}
                  className="mt-2 w-full accent-pink-500 cursor-pointer"
                />
              </div>

              <div>
                <div className="flex items-center justify-between text-xs">
                  <span className="font-semibold text-slate-700">CFG Scale</span>
                  <span className="rounded-md border border-pink-200 bg-white px-2 py-0.5 font-mono text-[11px] font-bold text-pink-600 shadow-xs">
                    {imageConfig.sdCfgScale || LOCAL_SD_DEFAULT_CFG_SCALE}
                  </span>
                </div>
                <input
                  type="range"
                  min="1"
                  max="30"
                  step="0.5"
                  value={imageConfig.sdCfgScale || LOCAL_SD_DEFAULT_CFG_SCALE}
                  onChange={(event) => setImageConfig({ ...imageConfig, sdCfgScale: Number(event.target.value) })}
                  className="mt-2 w-full accent-pink-500 cursor-pointer"
                />
              </div>

              <div>
                <label htmlFor="sd-seed" className="block text-xs font-semibold text-slate-700">随机种子 Seed（留空随机）</label>
                <input
                  id="sd-seed"
                  type="number"
                  min="0"
                  max="9999999999"
                  step="1"
                  value={imageConfig.seed ?? ''}
                  onChange={(event) => setImageConfig({ ...imageConfig, seed: event.target.value === '' ? undefined : Number(event.target.value) })}
                  placeholder="-1 / 随机"
                  className="mt-1 w-full rounded-xl border border-pink-100 bg-white px-3 py-2 font-mono text-xs text-slate-800 placeholder-slate-400 outline-none focus:border-pink-400 focus:ring-2 focus:ring-pink-200/50 transition"
                />
              </div>

              <div>
                <label htmlFor="sd-negative-prompt" className="block text-xs font-semibold text-slate-700">负面提示词 Negative Prompt</label>
                <textarea
                  id="sd-negative-prompt"
                  value={imageConfig.negativePrompt || ''}
                  onChange={(event) => setImageConfig({ ...imageConfig, negativePrompt: event.target.value })}
                  maxLength={2000}
                  rows={2}
                  placeholder="例如：low quality, blurry, watermark, extra fingers"
                  className="mt-1 w-full resize-y rounded-xl border border-pink-100 bg-white px-3 py-2 text-xs leading-relaxed text-slate-800 placeholder-slate-400 outline-none focus:border-pink-400 focus:ring-2 focus:ring-pink-200/50 transition"
                />
              </div>
            </div>
          )}

          <button
            type="button"
            onClick={handleImageConfigSave}
            className="mt-2 flex w-full items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-pink-500 via-rose-500 to-pink-600 py-3 text-xs font-bold text-white shadow-md shadow-pink-500/25 transition active:scale-[0.98] hover:brightness-105"
          >
            {imageSavedToast ? <Check className="h-4 w-4" /> : <ImageIcon className="h-4 w-4" />}
            {imageSavedToast ? '生图设置已保存' : '保存 AI 生图通道'}
          </button>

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
    </div>
  );
};
