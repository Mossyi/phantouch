import type { SillyTavernRegexScript } from './tavernRegexScripts';

export interface TavernCharacterCard {
  id: string;
  name: string;
  /** CCv3 角色昵称：设置后在对话与 {{char}} 宏中优先使用昵称，卡片列表仍展示完整标题 */
  nickname?: string;
  avatar: string; // Emoji 或 Base64 图片
  tag: string;
  /** 角色卡多标签分组（便于筛选与归类） */
  tags?: string[];
  /** 是否置顶收藏 */
  pinned?: boolean;
  /** Wave 45: 角色卡 1–5 星个人评分 */
  rating?: number;
  /** Wave 45: 角色卡创建/导入时间戳 */
  createdAt?: number;
  /** 最近聊天时间戳（用于按最近聊天排序） */
  lastChattedAt?: number;
  description: string;
  personality: string;
  scenario: string;
  firstMessage: string;
  mesExamples?: string;
  systemPromptAddon?: string;
  postHistoryInstructions?: string;
  alternateGreetings?: string[];
  /** CCv3 群聊专属开场白（仅在群聊场景下可选用） */
  groupOnlyGreetings?: string[];
  creatorNotes?: string;
  worldBookEntries?: LorebookEntry[];
  /** 角色卡内置世界书名称（导入自 character_book.name） */
  worldBookName?: string;
  /** 角色卡内置世界书扫描深度（导入自 character_book.scan_depth） */
  worldBookScanDepth?: number;
  /** 角色卡内置世界书 Token 预算（导入自 character_book.token_budget） */
  worldBookTokenBudget?: number;
  /** 角色卡内置世界书是否开启递归扫描（对齐 ST character_book.recursive_scanning） */
  worldBookRecursiveScan?: boolean;
  /** 已同步导入至「世界书管理器」的关联世界书 ID（避免内置与共享重复注入） */
  linkedWorldbookId?: string;
  /** 角色卡自带深度提示词（对齐 SillyTavern V2/V3 extensions.depth_prompt） */
  depthPrompt?: {
    prompt: string;
    depth: number;
    role: 'system' | 'user' | 'assistant';
  };
  /** 角色卡内置 SillyTavern Regex 脚本（来自 extensions.regex_scripts） */
  regexScripts?: SillyTavernRegexScript[];
  /** 像素酒馆随卡推荐预设（来自 extensions.pixel_tavern_presets） */
  pixelTavernPresets?: TavernPixelPreset[];
  // DZMM Studio-compatible presentation fields. They never grant hardware access.
  introduction?: string;
  detailedDescription?: string;
  suggestedReplies?: string[];
  galleryImages?: string[];
  voiceSettings?: TavernVoiceSettings;
  // 角色专属场景背景壁纸与可调节暗色遮罩（防刺眼、保高对比度；支持静态/动态视频壁纸与适配/模糊度）
  sceneWallpaper?: string;
  sceneWallpaperOverlay?: number;
  sceneWallpaperFit?: 'cover' | 'contain';
  sceneWallpaperBlur?: number;
  /** Wave 50 (ST `/bg-lock`): 锁定角色场景壁纸，防误切换或随机轮换 */
  sceneWallpaperLocked?: boolean;
  /** Wave 50 (ST `CharacterLocks` / Connection Manager): 进入该角色聊天时自动切换的专属 API 连接方案 ID */
  preferredProfileId?: string;
  /** Wave 50 (ST `CharacterLocks`): 进入该角色聊天时自动切换的专属破甲/编排预设 ID */
  preferredPresetId?: string;
  // 角色表情立绘差分集合（8套标准情绪立绘）
  expressions?: TavernCharacterExpressions;
  /** .charx V3 内嵌额外资产（背景/CG/音频/BGM 等，键名为资产名称或路径） */
  v3Assets?: Record<string, string>;
  /** Wave 60: 保留每个 .charx V3 资产原始 CCv3 `type`（如 background / user_icon / audio / x-risu-asset） */
  v3AssetTypes?: Record<string, string>;
  /** Wave 60: CCv3 完整元数据无损往返字段 */
  ccv3CreationDate?: number;
  ccv3ModificationDate?: number;
  ccv3Sources?: string[];
  creatorNotesMultilingual?: Record<string, string>;
  /** ST `data.extensions.world` 主关联世界书名称 */
  primaryWorldName?: string;
  dzmmPublishMeta?: {
    visibility?: 'private' | 'unlisted' | 'public';
    category?: string;
  };
  hardwareEnchanted: boolean; // 是否开启“硬件支配附魔”
  /** 训练日程可用的角色卡转折，触发一次后记为已用。 */
  rpgTwists?: Array<{ id?: string; text: string }>;
  creator?: string;
  /** CCv2/CCv3 角色卡版本号（character_version），供 {{char_version}} 宏使用 */
  characterVersion?: string;
  /** ST 1.19 群聊默认健谈度（0..1，来自 extensions.talkativeness） */
  talkativeness?: number;
  source: 'preset' | 'imported_png' | 'imported_json' | 'dzmm_cloud' | 'ai_generated';
}

export type TavernEmotionKey =
  | 'neutral'   // 平静 / 默认
  | 'smile'     // 微笑 / 愉悦
  | 'blush'     // 害羞 / 脸红
  | 'aroused'   // 动情 / 沉沦 / 快感
  | 'angry'     // 薄怒 / 严厉
  | 'sad'       // 委屈 / 难过 / 哭泣
  | 'shocked'   // 震惊 / 错愕
  | 'smug';     // 戏谑 / 调侃 / 坏笑

export type TavernCharacterExpressions = Partial<Record<TavernEmotionKey, string>>;

export interface TavernVoiceSettings {
  enabled: boolean;
  engine?: 'siliconflow' | 'volcengine_tts';
  voiceId?: string;
  voiceName?: string;
  profileId?: string;
  speed?: number;
  pitch?: number;
  gain?: number;
}

export interface TavernPixelPresetPrompt {
  identifier?: string;
  name?: string;
  role?: 'system' | 'user' | 'assistant';
  content: string;
  enabled?: boolean;
}

export interface TavernPixelPreset {
  name: string;
  model?: string;
  temperature?: number;
  topP?: number;
  maxTokens?: number;
  frequencyPenalty?: number;
  presencePenalty?: number;
  systemPrompt?: string;
  postHistoryInstructions?: string;
  prompts?: TavernPixelPresetPrompt[];
}

export interface LorebookEntry {
  id: string;
  name?: string;
  keywords: string[];
  secondaryKeywords?: string[];
  content: string;
  /** SillyTavern 蓝灯常驻条目：为 true 时无需命中关键词每轮自动注入 */
  constant?: boolean;
  caseSensitive?: boolean | null;
  order?: number;
  position?: 'before_char' | 'after_char' | 'before_an' | 'after_an' | 'in_chat' | 'before_em' | 'after_em' | 'outlet';
  /** 仅当 position === 'outlet' 时生效，对应 ST 1.19 `{{outlet::name}}` 宏插槽 */
  outletName?: string;
  depth?: number;
  role?: 'system' | 'user' | 'assistant';
  selectiveLogic?: 'and_any' | 'and_all' | 'not_any' | 'not_all';
  matchWholeWords?: boolean | null;
  useRegex?: boolean;
  probability?: number;
  useProbability?: boolean;
  sticky?: number;
  cooldown?: number;
  delay?: number;
  excludeRecursion?: boolean;
  preventRecursion?: boolean;
  /** ST 1.19 延迟至递归层才允许触发（true=第1层递归，或指定 1..10 层） */
  delayUntilRecursion?: boolean | number;
  /** ST 1.19 单条目独立扫描深度（1..40） */
  scanDepth?: number;
  /** ST 1.19 互斥分组名（逗号分隔；同组内每轮仅命中 1 条） */
  group?: string;
  groupOverride?: boolean;
  groupWeight?: number;
  useGroupScoring?: boolean | null;
  /** ST 1.19 忽略单书 Token 预算限制（常用于核心状态栏/规则条目） */
  ignoreBudget?: boolean;
  /** ST 1.19/1.20 触发场景白名单 */
  triggers?: Array<'normal' | 'continue' | 'regenerate' | 'swipe' | 'impersonate' | 'quiet'>;
  /** ST 1.19/1.20 条目级角色过滤（支持三态 one_of / required / excluded） */
  characterFilter?: {
    isExclude?: boolean;
    names?: string[];
    tags?: string[];
    requiredNames?: string[];
    requiredTags?: string[];
    excludedNames?: string[];
    excludedTags?: string[];
  };
  /** ST 1.20 条目级玩家人设过滤 */
  personaFilter?: {
    isExclude?: boolean;
    names?: string[];
    requiredNames?: string[];
    excludedNames?: string[];
  };
  /** ST 1.19 扩展扫描源开关 */
  matchPersonaDescription?: boolean;
  matchCharacterDescription?: boolean;
  matchCharacterPersonality?: boolean;
  matchCharacterDepthPrompt?: boolean;
  matchScenario?: boolean;
  matchCreatorNotes?: boolean;
  /** CCv3 装饰器（如 @@activate / @@dont_activate） */
  decorators?: string[];
  /** ST 1.19 向量语义激活开关（命中语义相似度即可触发，无需字面关键词） */
  vectorized?: boolean;
  /** ST 1.19 自动化脚本/快捷回复触发 ID */
  automationId?: string;
  matchScope?: 'user' | 'assistant' | 'both';
  priority?: number;
  cooldownSec?: number;
  hardwareAction?: {
    type: 'ems_wave' | 'ems_strength' | 'toy_motor' | 'toy_pattern' | 'enema_fill' | 'enema_drain' | 'brake_stop';
    target?: string;
    value?: number;
    durationSec?: number;
    stopMode?: 'timed' | 'persistent';
  };
  enabled: boolean;
}

export interface TavernMessageUsage {
  promptTokens?: number;
  completionTokens?: number;
  totalTokens?: number;
  cachedTokens?: number;
  cacheCreationTokens?: number;
  reasoningTokens?: number;
  latencyMs?: number;
  tokensPerSec?: number;
  model?: string;
  finishReason?: 'stop' | 'length' | 'content_filter' | 'tool_calls';
}

export type TavernApiProtocol = 'openai' | 'anthropic' | 'gemini' | 'text_completion';
export type TavernReasoningEffort = 'none' | 'minimal' | 'low' | 'medium' | 'high' | 'xhigh' | 'max';
export type TavernVerbosityLevel = 'auto' | 'low' | 'medium' | 'high';
export type TavernImageResolution = 'auto' | 'low' | 'high';
export type TavernInstructTemplate =
  | 'off'
  | 'chatml'
  | 'llama3'
  | 'llama4'
  | 'deepseek'
  | 'gemma'
  | 'glm'
  | 'command_r'
  | 'alpaca'
  | 'vicuna'
  | 'mistral';

/** ST 1.19 `swipe_info`：按候选回复（Swipe）独立隔离思维链、耗时与表情，切 Swipe 不串台 */
export interface TavernSwipeMeta {
  speakerCardId?: string;
  thinking?: string;
  thinkingDurationMs?: number;
  usage?: TavernMessageUsage;
  emotion?: TavernEmotionKey;
  timestamp?: number;
  model?: string;
  /** ST 1.19 Swipe 收藏标星，方便在多候选中快速锁定最佳版本 */
  pinned?: boolean;
  /** 本条候选回复附带的内联生成图片 */
  images?: string[];
  /** Wave 65: Anthropic 扩展思考签名块（多轮/切候选无损回放） */
  anthropicThinkingBlocks?: Array<Record<string, unknown>>;
  /** Wave 65: OpenRouter/Gemini/DeepSeek 交错推理明细（多轮/切候选无损回放） */
  reasoningDetails?: unknown[];
}

export interface TavernMessageCitation {
  title: string;
  url: string;
}

export interface TavernMessageTokenLogprob {
  token: string;
  logprob: number;
  topLogprobs?: Array<{ token: string; logprob: number }>;
}

export interface TavernSession {
  characterId: string;
  /** ST 1.19 `chat_metadata.world_info`：当前会话独立绑定的世界书 ID 列表 */
  boundWorldbookIds?: string[];
  messages: Array<{
    id: string;
    role: 'user' | 'assistant' | 'system';
    content: string;
    timestamp: number;
    isOOC?: boolean; // 戏外发言标记
    /** 对 AI 隐藏（ST Hide Message）：保留在界面展示，但发送给模型、召回和总结时自动排除 */
    hiddenFromAi?: boolean;
    /** 折叠展示的模型思考过程（CoT / reasoning_content / Claude thinking） */
    thinking?: string;
    /** ST 1.19 思考耗时毫秒数（用于在思考块标题栏展示用时 X.Xs） */
    thinkingDurationMs?: number;
    /** Wave 65: Anthropic 扩展思考签名块（含 thinking + signature / redacted_thinking） */
    anthropicThinkingBlocks?: Array<Record<string, unknown>>;
    /** Wave 65: OpenRouter/Gemini/DeepSeek 交错推理明细（reasoning_details） */
    reasoningDetails?: unknown[];
    /** 真实耗时与 Token / 缓存命中统计 */
    usage?: TavernMessageUsage;
    /** 内置双语翻译译文（不污染原始消息与上下文） */
    translatedContent?: string;
    /** ST 1.19 `extensions/translate`: 思维链思考过程的独立译文 */
    translatedThinking?: string;
    /** ST 1.19 联网搜索引用来源（Gemini Grounding / Web Search） */
    citations?: TavernMessageCitation[];
    /** ST 1.19 逐词对数概率（OpenAI Logprobs） */
    logprobs?: TavernMessageTokenLogprob[];
    /** ST 1.19 AI 自动识图描述（纯文本模型及长对话回溯图片记忆） */
    imageCaptions?: string[];
    toolCalls?: any[];
    // Group scenes label each reply with the character that spoke it.
    speakerCardId?: string;
    /** ST 1.15 `/message-name`：单条消息自定义显示发言人名 */
    speakerName?: string;
    /** 单条消息私人导演批注（仅本地展示与备份，绝不发送给 AI） */
    privateNote?: string;
    /** ST 固定楼层常驻上下文（即使滚出历史滑窗，仍优先保留发给 AI） */
    pinnedToContext?: boolean;
    // A message-level regenerate keeps alternatives locally; switching never replays hardware output.
    candidateReplies?: string[];
    activeCandidateIndex?: number;
    /** 与 candidateReplies 一一对应的每条 Swipe 独立元数据（思维链、用量、表情） */
    swipeInfo?: Array<TavernSwipeMeta | undefined>;
    /** 单楼气泡编辑历史撤销栈（最多留存近 5 版，便于误改后一键撤销） */
    editHistory?: Array<{ content: string; editedAt: number }>;
    images?: string[];
    /** 仅用于展示本轮附带的音频文件名列表（大体积音频 base64 不落盘 localStorage） */
    audioLabels?: string[];
    emotion?: TavernEmotionKey;
  }>;
}

export interface TavernGroupScene {
  hostCardId: string;
  participantIds: string[];
}

export interface TavernModelConfig {
  provider: 'system' | 'dzmm' | 'custom';
  /** 自定义通道协议：OpenAI 兼容 / Claude 原生（含提示词缓存）/ Gemini 原生 */
  protocol?: TavernApiProtocol;
  activeProfileId?: string;
  /** 主力通道故障/限流时自动切换的备选连接方案 ID */
  fallbackProfileId?: string;
  apiKey: string;
  baseUrl: string;
  model: string;
  userName: string;
  rememberApiKey: boolean;
  reasoningEffort?: TavernReasoningEffort;
  /** ST 1.19 `openai.js: verbosity`：回复详略度（OpenAI GPT-5 / 推理系列） */
  verbosity?: TavernVerbosityLevel;
  /** ST 1.19 `openai.js: request_image_resolution`：多模态识图分辨率档位（low 可省 ~90% 图片 Token） */
  requestImageResolution?: TavernImageResolution;
  thinkingBudget?: number;
  enablePromptCache?: boolean;
  promptCacheTtl?: '5m' | '1h';
  /** Wave 59: ST 可配置 Prompt 缓存滚动深度（0..10，默认 2） */
  cachingAtDepth?: number;
  /** ST 1.19 联网搜索开关（Gemini google_search / Anthropic web_search / OpenRouter web） */
  enableWebSearch?: boolean;
  /** Wave 69 (ST 1.20+): OpenAI 官方服务层级（flex 省 50% 账单 / priority 低延迟） */
  openAiServiceTier?: 'auto' | 'default' | 'flex' | 'priority';
  /** Wave 70 (ST openai.js): 手动指定输出上限参数名（auto / max_tokens / max_completion_tokens） */
  openAiTokenLimitParameter?: 'auto' | 'max_tokens' | 'max_completion_tokens';
  /** Wave 71 (ST staging): OpenAI 官方 prompt_cache_key 缓存分片亲和键 */
  openAiPromptCacheKey?: string;
  /** Wave 69 (ST 1.20+): Gemini 2.5/3 原生 url_context 网页直读工具 */
  enableGeminiUrlContext?: boolean;
  /** Wave 69 (ST 1.20+): Gemini 多模态媒体分辨率档位（low 可省 ~70% 图片 Token） */
  geminiMediaResolution?: 'low' | 'medium' | 'high';
  /** Wave 70 (ST openai.js): Gemini 原生内联生图画幅比（1:1 / 16:9 / 9:16 / 4:3 / 3:4） */
  requestImageAspectRatio?: '1:1' | '16:9' | '9:16' | '4:3' | '3:4';
  /** ST 1.19 逐词 Logprobs 采样概率开关（OpenAI 兼容接口） */
  enableLogprobs?: boolean;
  /** ST 1.19 原生 Tool Calling 开关（掷骰/变量/资料库检索，纯文字安全隔离） */
  enableToolCalling?: boolean;
  /** ST 1.18 Tool Calling 最大递归轮次上限（1..10，默认 5） */
  toolRecursionLimit?: number;
  /** ST 1.19 请求体参数排除黑名单（逗号或数组，如 temperature, top_p, frequency_penalty） */
  excludeBodyParams?: string[];
  /** ST 1.19 OpenRouter 中间上下文自动压缩 (`transforms: ['middle-out']`) */
  openRouterMiddleOut?: 'auto' | 'on' | 'off';
  /** ST 1.19 OpenRouter 首选推理供应商顺序（如 ['Anthropic', 'Google']） */
  openRouterProviders?: string[];
  /** ST 1.19 OpenRouter 屏蔽推理供应商黑名单（provider.ignore） */
  openRouterIgnoreProviders?: string[];
  /** ST 1.19 OpenRouter 量化精度筛选（如 ['fp8', 'bf16', 'fp16']） */
  openRouterQuantizations?: string[];
  /** ST 1.19 OpenRouter 供应商不可用时是否允许自动回退（默认 true） */
  openRouterAllowFallbacks?: boolean;
  /** Wave 71 (ST staging): OpenRouter 供应商排序偏好（price / throughput / latency） */
  openRouterSort?: 'price' | 'throughput' | 'latency';
  /** Wave 71 (ST staging): OpenRouter 隐私数据留存控制（deny = ZDR 零数据留存） */
  openRouterDataCollection?: 'allow' | 'deny';
  /** Wave 71 (ST staging): OpenRouter 严格允许供应商白名单（provider.only） */
  openRouterOnlyProviders?: string[];
  /** Wave 71 (ST staging): OpenRouter 自动故障转移备选模型列表（top-level models） */
  openRouterFallbackModels?: string[];
  topK?: number;
  minP?: number;
  repetitionPenalty?: number;
  seed?: number;
  logitBias?: Record<string, number>;
  dryMultiplier?: number;
  dryBase?: number;
  dryAllowedLength?: number;
  drySequenceBreakers?: string;
  xtcProbability?: number;
  xtcThreshold?: number;
  topNSigma?: number;
  typicalP?: number;
  topA?: number;
  tfsZ?: number;
  smoothingFactor?: number;
  mirostatMode?: 0 | 1 | 2;
  mirostatTau?: number;
  mirostatEta?: number;
  banEosToken?: boolean;
  dynamicTemperature?: boolean;
  minTemp?: number;
  maxTemp?: number;
  cfgScale?: number;
  negativePrompt?: string;
  instructTemplate?: TavernInstructTemplate;
  customHeaders?: Record<string, string>;
  customBody?: Record<string, unknown>;
}

export interface TavernImageModelConfig {
  provider: 'system' | 'siliconflow' | 'volcengine_plan' | 'local_sd' | 'custom';
  apiKey: string;
  baseUrl: string;
  model: string;
  imageSize?: string;
  numInferenceSteps?: number;
  seed?: number;
  negativePrompt?: string;
  localSdBackend?: 'auto' | 'a1111' | 'comfyui';
  sdSampler?: string;
  sdScheduler?: string;
  sdCfgScale?: number;
  sdWidth?: number;
  sdHeight?: number;
  rememberApiKey: boolean;
}

export type TavernPersonaInjectionPosition = 'in_prompt' | 'before_char' | 'after_char' | 'before_an' | 'after_an' | 'at_depth';

export interface TavernPlayerPreset {
  id: string;
  name: string;
  description: string;
  prompt: string;
  enabled: boolean;
  /** 可选绑定角色卡 ID 列表（空数组或未设置表示对全部角色卡生效） */
  boundCardIds?: string[];
  /** Wave 47: ST `personas.js` 按角色标签自动绑定人设（角色卡任一标签命中即自动激活该人设） */
  boundTags?: string[];
  /** ST 1.19 人设绑定世界书（切换该玩家马甲时自动激活对应世界书） */
  boundWorldbookIds?: string[];
  /** ST 1.19 `persona_description_positions`：人设注入位置 */
  position?: TavernPersonaInjectionPosition;
  /** 当 position === 'at_depth' 时的对话深度（0..20，默认 2） */
  depth?: number;
  /** 当 position === 'at_depth' 时的消息角色 */
  role?: 'system' | 'user' | 'assistant';
  createdAt: number;
  updatedAt: number;
}

export interface TavernPlayerProfile {
  identity: string;
  presets: TavernPlayerPreset[];
}
