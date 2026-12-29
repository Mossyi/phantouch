import { expandTavernMacros, type TavernMacroContext } from './tavernMacros';
import { estimateTavernTokenCount } from './tavernMemory';
import { findUnclosedPrefillTag, stripCustomHiddenTags } from './tavernTextSanitizer';
import { importStRegexScripts, type SillyTavernRegexScript } from './tavernRegexScripts';
import { readParsedLargeTavernValue, writeLargeTavernValue } from './tavernLargeStorage';
import { isSuppressingSyncEcho, runWithoutSyncEcho } from './tavernSyncEvents';
import { loadGlobalTavernVariables, saveGlobalTavernVariables } from './tavernVariables';

export const TAVERN_JAILBREAK_STORAGE_KEY = 'ycy_tavern_jailbreak_config_v1';
export const TAVERN_JAILBREAK_EVENT = 'ycy:tavern-jailbreak-changed';
export const TAVERN_JAILBREAK_MAX_PRESETS = 60;
export const TAVERN_JAILBREAK_MAX_ENTRIES = 120;
export const TAVERN_JAILBREAK_MAX_NAME_LENGTH = 64;
export const TAVERN_JAILBREAK_MAX_FIELD_LENGTH = 50_000;
export const TAVERN_JAILBREAK_MAX_PREFILL_LENGTH = 4_000;
export const TAVERN_JAILBREAK_MAX_DEPTH = 20;
export const TAVERN_JAILBREAK_MAX_STOP_STRINGS = 12;

export type TavernJailbreakRole = 'system' | 'user' | 'assistant';
export type TavernJailbreakPostRole = 'system' | 'user';
export type TavernJailbreakPosition = 'before_system' | 'after_system' | 'in_chat' | 'prefill';
export type TavernJailbreakPostProcessing =
  | 'none'
  | 'merge'
  | 'merge_tools'
  | 'semi_strict'
  | 'semi_tools'
  | 'strict'
  | 'strict_tools'
  | 'single_user';
export type TavernJailbreakMarkerId =
  | 'worldbook'
  | 'worldbook_before'
  | 'worldbook_after'
  | 'char_card'
  | 'char_description'
  | 'char_personality'
  | 'scenario'
  | 'dialogue_examples'
  | 'player_profile'
  | 'memory'
  | 'chat_history';
export type TavernJailbreakTrigger = 'normal' | 'continue' | 'regenerate' | 'swipe' | 'group' | 'impersonate' | 'quiet';

export const TAVERN_JAILBREAK_POSITION_LABELS: Record<TavernJailbreakPosition, string> = {
  before_system: '前置系统（角色设定前）',
  after_system: '后置系统（设定后 / 历史前）',
  in_chat: '聊天内深度注入 (@D)',
  prefill: '末尾回复预填 (Prefill)',
};

export const TAVERN_JAILBREAK_MARKER_LABELS: Record<TavernJailbreakMarkerId, string> = {
  worldbook: '世界书（角色卡 + 共享）',
  worldbook_before: '世界书 · 角色设定前 (WI Before)',
  worldbook_after: '世界书 · 角色设定后 (WI After)',
  char_card: '角色卡主体设定',
  char_description: '角色描述 (Char Description)',
  char_personality: '角色性格 (Char Personality)',
  scenario: '当前场景 (Scenario)',
  dialogue_examples: '对话范例 (Dialogue Examples)',
  player_profile: '玩家身份设定',
  memory: '长期记忆 / 日记',
  chat_history: '聊天历史记录',
};

export const TAVERN_JAILBREAK_TRIGGER_LABELS: Record<TavernJailbreakTrigger, string> = {
  normal: '正常对话',
  continue: '续写',
  regenerate: '重生成',
  swipe: '抽卡 (Swipe)',
  group: '群聊',
  impersonate: '代写玩家',
  quiet: '静默生成',
};

export interface TavernJailbreakMarkerSlots {
  worldbook?: string;
  /** Wave 45: ST 精细化世界书前/后槽位（与 worldbook 兼容并存） */
  worldbook_before?: string;
  worldbook_after?: string;
  /** Wave 72: 独立承载 EM/AN 槽位世界书与 Data Bank RAG，避免细粒度 worldInfoBefore/After 启用时被跳过丢弃 */
  worldbook_extra?: string;
  /** 若调用方已在世界书组装阶段应用过 wiFormat，则置 true 防止编译阶段二次重复包裹 */
  worldbookFormatted?: boolean;
  char_card?: string;
  /** Wave 45: ST 精细化角色卡四大槽位（与 char_card 兼容并存） */
  char_description?: string;
  char_personality?: string;
  scenario?: string;
  dialogue_examples?: string;
  player_profile?: string;
  memory?: string;
  extra_system?: string;
}

export const TAVERN_JAILBREAK_POST_PROCESSING_META: Record<
  TavernJailbreakPostProcessing,
  { label: string; hint: string }
> = {
  none: { label: '原样发送', hint: '保留全部条目的原始角色与分段，不做合并' },
  merge: { label: '合并相邻同角色（推荐）', hint: '相邻同角色自动合并，兼容多数 OpenAI / 中转接口' },
  merge_tools: { label: '合并相邻 + 保护工具边界 (merge_tools)', hint: 'ST 1.19 工具安全合并：合并相邻同角色，同时保持 tool_calls / tool 消息独立不被压扁' },
  semi_strict: { label: '半严格（Claude / Gemini / DeepSeek）', hint: '仅顶部保留 1 条 system，历史中/末尾的 system 转为 user 再合并' },
  semi_tools: { label: '半严格 + 保护工具边界 (semi_tools)', hint: 'ST 1.19 Claude/Gemini/DeepSeek 工具调用推荐：中段 system 转 user，但完整保留工具调用序列' },
  strict: { label: '严格交替', hint: '半严格 + 确保首条对话为 user（开场白前自动补起始 user）' },
  strict_tools: { label: '严格交替 + 保护工具边界 (strict_tools)', hint: 'ST 1.19 严格交替 + 工具边界隔离，适配强约束推理与工具模型' },
  single_user: { label: '单 User 压扁', hint: '将所有历史与指令合并为单条 user 消息（兼容特殊接口）' },
};

export interface TavernJailbreakImportedSamplers {
  temperature?: number;
  topP?: number;
  maxTokens?: number;
  frequencyPenalty?: number;
  presencePenalty?: number;
  topK?: number;
  minP?: number;
  repetitionPenalty?: number;
  seed?: number;
  /** Wave 59: ST 1.15+ 预设回复详略度（verbosity） */
  verbosity?: 'auto' | 'low' | 'medium' | 'high';
  /** Wave 60: ST 预设额外请求体参数（custom_body / extra_body / additional_parameters） */
  customBody?: Record<string, unknown>;
  /** Wave 60: ST 预设续写预填开关与拼接后缀 */
  continuePrefill?: boolean;
  continuePostfix?: 'space' | 'newline' | 'double_newline' | 'none';
  /** Wave 60: ST 1.19+ Prompt 缓存 TTL（5m / 1h extended_ttl） */
  promptCacheTtl?: '5m' | '1h';
}

export interface TavernJailbreakEntry {
  id: string;
  name: string;
  enabled: boolean;
  role: TavernJailbreakRole;
  position: TavernJailbreakPosition;
  /** 仅 position === 'in_chat' 时生效：0 = 紧贴最新消息末尾，N = 从末尾往前数第 N 条 */
  depth: number;
  /** Wave 74 (ST 1.20.2): 精确区分相对位置 (0, Prompt Order 段末) 与显式聊天内深度注入 (1, @D0..@DN) */
  injectionPosition?: 0 | 1;
  /** 同深度下的注入顺序（对应 SillyTavern injection_order，升序，默认 100） */
  order?: number;
  /** 可选结构槽位标记（对应 SillyTavern marker）：把角色卡、世界书、记忆、历史当普通积木自由混排 */
  marker?: TavernJailbreakMarkerId;
  /** 可选触发场景白名单（留空表示全部回合触发）：normal / continue / regenerate / group */
  triggers?: TavernJailbreakTrigger[];
  /** ST 1.19 forbid_overrides：为 true 时禁止角色卡 system_prompt / post_history_instructions 覆写本条目 */
  forbidOverrides?: boolean;
  /** Wave 59: 显式 Prompt 缓存断点标记（Anthropic / OpenRouter Claude `cache_control`） */
  cacheBreakpoint?: boolean;
  content: string;
}

export interface TavernJailbreakPreset {
  id: string;
  name: string;
  /** 可选模型适配备注，如 Claude / Gemini / DeepSeek */
  modelHint: string;
  /** 可选模型关键词自动匹配（英文逗号分隔，如 claude, sonnet, opus）；启用自动匹配时命中当前模型会自动切到此方案 */
  modelMatch: string;
  /** 消息后处理策略（SillyTavern Prompt Post-Processing） */
  postProcessing: TavernJailbreakPostProcessing;
  /** 是否把末尾回复预填文本拼回显示在模型回复开头（若预填打开了隐藏思考标签则不会拼回） */
  prependPrefillToReply: boolean;
  /** 自定义输出隐藏 XML 标签名列表（如 cot、scratchpad、analysis），流式与成文均自动剔除 */
  stripTags: string[];
  /** 自定义停止词（最多 4 条，支持 \n 与 {{char}}/{{user}} 宏，对应 OpenAI stop 参数） */
  stopStrings: string[];
  /** 若从 SillyTavern 预设导入，保留其建议采样参数供用户一键同步 */
  importedSamplers?: TavernJailbreakImportedSamplers;
  /** ST 1.19 预设自带正则脚本（SCRIPT_TYPES.PRESET，来自 extensions.regex_scripts） */
  regexScripts?: SillyTavernRegexScript[];
  /** ST 1.19 世界书/场景/性格包装模板（如 `[Details: {0}]` 或 `<worldbook>{0}</worldbook>`） */
  wiFormat?: string;
  scenarioFormat?: string;
  personalityFormat?: string;
  /** ST 1.19 角色名行为：-1=不带名, 0=默认, 1=API name字段, 2=正文前缀 "Name: " */
  namesBehavior?: -1 | 0 | 1 | 2;
  /** ST 1.19 `squash_system_messages`：合并连续 system 提示词消息为单条 */
  squashSystemMessages?: boolean;
  /** ST 1.19 续写/代我回复/新对话/群聊引导提示词 */
  continueNudgePrompt?: string;
  impersonationPrompt?: string;
  newChatPrompt?: string;
  newGroupChatPrompt?: string;
  newExampleChatPrompt?: string;
  groupNudgePrompt?: string;
  /** 多条目有序提示词积木列表 */
  entries: TavernJailbreakEntry[];
  updatedAt: number;
}

export interface TavernJailbreakConfig {
  enabled: boolean;
  /** 是否按当前模型 ID 自动匹配设置了 modelMatch 关键词的方案（未命中时回落至手动选中的 activePresetId） */
  autoMatchByModel: boolean;
  /** 是否同时作用于 AI 伴侣主聊天（开启后酒馆与 AI 伴侣共享同一套自定义编排，不改写本地硬件安全上限） */
  applyToCompanion: boolean;
  activePresetId: string;
  presets: TavernJailbreakPreset[];
}

export interface TavernJailbreakMessage {
  id?: string;
  role: 'user' | 'assistant' | 'system';
  content: string;
  /** 可选发言人名称（ST 1.19 names_behavior=1 API name 字段 / names_behavior=2 正文前缀） */
  name?: string;
  images?: string[];
  audios?: Array<{ dataUrl: string; mimeType?: string; format?: string; name?: string }>;
  /** Wave 59: 显式 Prompt 缓存断点标记（供 Anthropic / OpenRouter 适配器挂载 cache_control） */
  cacheControl?: boolean;
  timestamp?: number;
}

export interface CompiledTavernJailbreakPayload<T extends TavernJailbreakMessage = TavernJailbreakMessage> {
  systemPrompt: string;
  messages: Array<T | (TavernJailbreakMessage & { id: string; timestamp: number })>;
  appliedEntryCount: number;
  activePresetName: string;
  matchedByModel: boolean;
  activePrefillText: string;
  prependPrefillToReply: boolean;
  stripTags: string[];
  stopStrings: string[];
  postProcessing: TavernJailbreakPostProcessing;
  interleavedMode: boolean;
}

export interface TavernJailbreakPreviewItem {
  role: TavernJailbreakRole;
  source: string;
  content: string;
  chars: number;
}

const DEFAULT_PRESET_ID = 'jb_default';
const SAFE_TAG_REGEX = /^[a-zA-Z][a-zA-Z0-9_-]{0,31}$/;

const sanitizeId = (value: unknown, fallback: string): string => {
  if (typeof value !== 'string') return fallback;
  const cleaned = value.trim().replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 64);
  return cleaned || fallback;
};

const sanitizeName = (value: unknown, fallback: string): string => {
  if (typeof value !== 'string') return fallback;
  const cleaned = value.trim().slice(0, TAVERN_JAILBREAK_MAX_NAME_LENGTH);
  return cleaned || fallback;
};

const sanitizeRole = (value: unknown, fallback: TavernJailbreakRole = 'system'): TavernJailbreakRole => {
  if (typeof value !== 'string') return fallback;
  const lower = value.trim().toLowerCase();
  if (lower === 'system' || lower === 'developer') return 'system';
  if (lower === 'user' || lower === 'human') return 'user';
  if (lower === 'assistant' || lower === 'bot' || lower === 'model' || lower === 'ai') return 'assistant';
  return fallback;
};

const sanitizePosition = (value: unknown, fallback: TavernJailbreakPosition = 'in_chat'): TavernJailbreakPosition => (
  value === 'before_system' || value === 'after_system' || value === 'in_chat' || value === 'prefill'
    ? value
    : fallback
);

const sanitizePostProcessing = (value: unknown): TavernJailbreakPostProcessing => {
  if (typeof value !== 'string') return 'merge';
  const lower = value.trim().toLowerCase();
  if (lower === 'none') return 'none';
  if (lower === 'merge') return 'merge';
  if (lower === 'merge_tools') return 'merge_tools';
  if (lower === 'semi' || lower === 'semi_strict') return 'semi_strict';
  if (lower === 'semi_tools' || lower === 'semi_strict_tools') return 'semi_tools';
  if (lower === 'strict') return 'strict';
  if (lower === 'strict_tools') return 'strict_tools';
  if (lower === 'single' || lower === 'single_user') return 'single_user';
  return 'merge';
};

const VALID_MARKER_SET = new Set<string>([
  'worldbook',
  'worldbook_before',
  'worldbook_after',
  'char_card',
  'char_description',
  'char_personality',
  'scenario',
  'dialogue_examples',
  'player_profile',
  'memory',
  'chat_history',
]);

const sanitizeMarker = (value: unknown): TavernJailbreakMarkerId | undefined => (
  typeof value === 'string' && VALID_MARKER_SET.has(value)
    ? value as TavernJailbreakMarkerId
    : undefined
);

export const sanitizeTriggers = (value: unknown): TavernJailbreakTrigger[] | undefined => {
  if (!Array.isArray(value) || value.length === 0) return undefined;
  const seen = new Set<TavernJailbreakTrigger>();
  const out: TavernJailbreakTrigger[] = [];
  for (const item of value) {
    const raw = String(item || '').trim().toLowerCase();
    const mapped: TavernJailbreakTrigger | null = raw === 'normal'
      ? 'normal'
      : raw === 'continue'
        ? 'continue'
        : raw === 'regenerate'
          ? 'regenerate'
          : raw === 'swipe'
            ? 'swipe'
            : raw === 'group'
              ? 'group'
              : raw === 'impersonate'
                ? 'impersonate'
                : raw === 'quiet'
                  ? 'quiet'
                  : null;
    if (!mapped || seen.has(mapped)) continue;
    seen.add(mapped);
    out.push(mapped);
  }
  return out.length > 0 && out.length < 7 ? out : undefined;
};

export const sanitizeStopStrings = (value: unknown): string[] => {
  let rawList: unknown[] = [];
  if (Array.isArray(value)) {
    rawList = value;
  } else if (typeof value === 'string') {
    const trimmed = value.trim();
    if (!trimmed) return [];
    if (trimmed.startsWith('[')) {
      try {
        const parsed = JSON.parse(trimmed);
        if (Array.isArray(parsed)) rawList = parsed;
      } catch {
        rawList = trimmed.split(/\r?\n/);
      }
    } else {
      rawList = trimmed.split(/\r?\n/);
    }
  }
  const seen = new Set<string>();
  const out: string[] = [];
  for (const item of rawList) {
    if (typeof item !== 'string') continue;
    const bounded = item.slice(0, 120);
    if (!bounded || seen.has(bounded)) continue;
    seen.add(bounded);
    out.push(bounded);
    if (out.length >= TAVERN_JAILBREAK_MAX_STOP_STRINGS) break;
  }
  return out;
};

const boundedDepth = (value: unknown, fallback = 0): number => {
  const parsed = Number(value);
  return Number.isFinite(parsed)
    ? Math.min(TAVERN_JAILBREAK_MAX_DEPTH, Math.max(0, Math.round(parsed)))
    : fallback;
};

const boundedOrder = (value: unknown, fallback = 100): number => {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? Math.min(10_000, Math.max(-10_000, Math.round(parsed))) : fallback;
};

export const sanitizeStripTags = (value: unknown): string[] => {
  const rawList = Array.isArray(value)
    ? value
    : typeof value === 'string'
      ? value.split(/[,，\s]+/)
      : [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const item of rawList) {
    const clean = String(item || '').trim().replace(/^<\/?|\s*>?$/g, '');
    if (!SAFE_TAG_REGEX.test(clean)) continue;
    const key = clean.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(clean);
    if (out.length >= 16) break;
  }
  return out;
};

const sanitizeImportedSamplers = (value: unknown): TavernJailbreakImportedSamplers | undefined => {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return undefined;
  const raw = value as Record<string, unknown>;
  const out: TavernJailbreakImportedSamplers = {};
  const bound = (v: unknown, min: number, max: number, decimals = 2): number | undefined => {
    if (v === null || v === undefined || v === '') return undefined;
    const n = Number(v);
    if (!Number.isFinite(n)) return undefined;
    const clamped = Math.min(max, Math.max(min, n));
    const scale = 10 ** decimals;
    return Math.round(clamped * scale) / scale;
  };
  const temperature = bound(raw.temperature, 0, 2);
  const topP = bound(raw.topP ?? raw.top_p, 0.05, 1);
  const maxTokens = bound(raw.maxTokens ?? raw.openai_max_tokens ?? raw.max_tokens, 128, 65_536, 0);
  const frequencyPenalty = bound(raw.frequencyPenalty ?? raw.frequency_penalty, -2, 2);
  const presencePenalty = bound(raw.presencePenalty ?? raw.presence_penalty, -2, 2);
  const topK = bound(raw.topK ?? raw.top_k, 1, 500, 0);
  const minP = bound(raw.minP ?? raw.min_p, 0, 1, 3);
  const repetitionPenalty = bound(raw.repetitionPenalty ?? raw.repetition_penalty, 0.5, 2, 3);
  const rawSeed = raw.seed;
  const seedNum = Number(rawSeed);
  const seed = rawSeed !== undefined && rawSeed !== null && rawSeed !== '' && Number.isInteger(seedNum) && seedNum >= 0 && seedNum <= 2_147_483_647
    ? seedNum
    : undefined;
  if (temperature !== undefined) out.temperature = temperature;
  if (topP !== undefined) out.topP = topP;
  if (maxTokens !== undefined) out.maxTokens = maxTokens;
  if (frequencyPenalty !== undefined) out.frequencyPenalty = frequencyPenalty;
  if (presencePenalty !== undefined) out.presencePenalty = presencePenalty;
  if (topK !== undefined) out.topK = topK;
  if (minP !== undefined) out.minP = minP;
  if (repetitionPenalty !== undefined) out.repetitionPenalty = repetitionPenalty;
  if (seed !== undefined) out.seed = seed;
  const rawVerb = typeof raw.verbosity === 'string' ? raw.verbosity.trim().toLowerCase() : '';
  if (rawVerb === 'auto' || rawVerb === 'low' || rawVerb === 'medium' || rawVerb === 'high') {
    out.verbosity = rawVerb;
  }
  const rawCustomBody = raw.customBody ?? raw.custom_body ?? raw.extra_body ?? raw.additional_parameters;
  if (rawCustomBody && typeof rawCustomBody === 'object' && !Array.isArray(rawCustomBody)) {
    const keys = Object.keys(rawCustomBody as Record<string, unknown>);
    if (keys.length > 0) {
      try {
        const serialized = JSON.stringify(rawCustomBody);
        if (serialized.length <= 20_000) out.customBody = JSON.parse(serialized);
      } catch { /* ignore */ }
    }
  } else if (typeof rawCustomBody === 'string' && rawCustomBody.trim().startsWith('{')) {
    try {
      const parsed = JSON.parse(rawCustomBody);
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed) && Object.keys(parsed).length > 0) {
        out.customBody = parsed as Record<string, unknown>;
      }
    } catch { /* ignore */ }
  }
  if (typeof raw.continuePrefill === 'boolean' || typeof raw.continue_prefill === 'boolean') {
    out.continuePrefill = raw.continuePrefill === true || raw.continue_prefill === true;
  }
  const rawPostfix = raw.continuePostfix ?? raw.continue_postfix;
  if (rawPostfix === 'space' || rawPostfix === ' ') out.continuePostfix = 'space';
  else if (rawPostfix === 'newline' || rawPostfix === '\n') out.continuePostfix = 'newline';
  else if (rawPostfix === 'double_newline' || rawPostfix === '\n\n') out.continuePostfix = 'double_newline';
  else if (rawPostfix === 'none' || rawPostfix === '') out.continuePostfix = 'none';
  const rawCacheTtl = raw.promptCacheTtl ?? raw.prompt_cache_ttl;
  if (rawCacheTtl === '1h' || rawCacheTtl === '5m') {
    out.promptCacheTtl = rawCacheTtl;
  } else if (raw.extended_ttl === true || raw.extendedTtl === true) {
    out.promptCacheTtl = '1h';
  }
  return Object.keys(out).length > 0 ? out : undefined;
};

export const createMarkerTavernJailbreakEntry = (
  marker: TavernJailbreakMarkerId,
  enabled = true,
): TavernJailbreakEntry => ({
  id: `marker_${marker}`,
  name: TAVERN_JAILBREAK_MARKER_LABELS[marker],
  enabled,
  role: 'system',
  position: marker === 'chat_history' ? 'in_chat' : 'after_system',
  depth: 0,
  order: 100,
  marker,
  content: '',
});

export const hasInterleavedMarkers = (preset: TavernJailbreakPreset | null | undefined): boolean => (
  Boolean(preset?.entries.some((entry) => Boolean(entry.marker)))
);

const ALL_MARKER_IDS: TavernJailbreakMarkerId[] = [
  'worldbook',
  'char_card',
  'player_profile',
  'memory',
  'chat_history',
];

/**
 * 将普通四区方案一键升级为「全积木混排模式」，或补全已被移除的缺失结构槽位。
 */
export const convertPresetToInterleavedMarkers = (preset: TavernJailbreakPreset): TavernJailbreakPreset => {
  const existingMarkers = new Set(
    preset.entries.map((e) => e.marker).filter((m): m is TavernJailbreakMarkerId => Boolean(m)),
  );
  if (existingMarkers.size >= ALL_MARKER_IDS.length) return preset;

  if (existingMarkers.size === 0) {
    const beforeSys = preset.entries.filter((e) => e.position === 'before_system');
    const afterSys = preset.entries.filter((e) => e.position === 'after_system');
    const inChat = preset.entries.filter((e) => e.position === 'in_chat');
    const prefills = preset.entries.filter((e) => e.position === 'prefill');
    const nextEntries: TavernJailbreakEntry[] = [
      ...beforeSys,
      createMarkerTavernJailbreakEntry('worldbook', true),
      createMarkerTavernJailbreakEntry('char_card', true),
      createMarkerTavernJailbreakEntry('player_profile', true),
      createMarkerTavernJailbreakEntry('memory', true),
      ...afterSys,
      createMarkerTavernJailbreakEntry('chat_history', true),
      ...inChat,
      ...prefills,
    ].slice(0, TAVERN_JAILBREAK_MAX_ENTRIES);
    return {
      ...preset,
      entries: nextEntries,
      updatedAt: Date.now(),
    };
  }

  // 已有部分槽位（如从 SillyTavern 导入或误删了某个槽位）：在合理位置补齐缺失槽位
  const hasGranularWb = existingMarkers.has('worldbook_before') || existingMarkers.has('worldbook_after');
  const hasGranularChar = existingMarkers.has('char_description') || existingMarkers.has('char_personality') || existingMarkers.has('scenario') || existingMarkers.has('dialogue_examples');
  const nextEntries = [...preset.entries];
  const missingSystemMarkers = (['worldbook', 'char_card', 'player_profile', 'memory'] as const)
    .filter((m) => {
      if (existingMarkers.has(m)) return false;
      if (m === 'worldbook' && hasGranularWb) return false;
      if (m === 'char_card' && hasGranularChar) return false;
      return true;
    })
    .map((m) => createMarkerTavernJailbreakEntry(m, true));
  if (missingSystemMarkers.length > 0) {
    const anchorIdx = nextEntries.findIndex((e) => e.marker === 'char_card' || e.marker === 'char_description' || e.marker === 'chat_history');
    if (anchorIdx >= 0) {
      nextEntries.splice(anchorIdx, 0, ...missingSystemMarkers);
    } else {
      nextEntries.unshift(...missingSystemMarkers);
    }
  }
  if (!existingMarkers.has('chat_history')) {
    const firstPostIdx = nextEntries.findIndex((e) => !e.marker && (e.position === 'in_chat' || e.position === 'prefill'));
    const histMarker = createMarkerTavernJailbreakEntry('chat_history', true);
    if (firstPostIdx >= 0) {
      nextEntries.splice(firstPostIdx, 0, histMarker);
    } else {
      nextEntries.push(histMarker);
    }
  }
  return {
    ...preset,
    entries: nextEntries.slice(0, TAVERN_JAILBREAK_MAX_ENTRIES),
    updatedAt: Date.now(),
  };
};

/**
 * Wave 45: 将全积木预设中的合并槽位（worldbook / char_card）拆分为 ST 原生 6 个细粒度槽位
 * （worldInfoBefore / charDescription / charPersonality / scenario / worldInfoAfter / dialogueExamples）。
 */
export const expandPresetToGranularMarkers = (preset: TavernJailbreakPreset): TavernJailbreakPreset => {
  const basePreset = hasInterleavedMarkers(preset) ? preset : convertPresetToInterleavedMarkers(preset);
  const nextEntries: TavernJailbreakEntry[] = [];
  const seen = new Set<TavernJailbreakMarkerId>();
  const pushMarker = (marker: TavernJailbreakMarkerId, enabled = true) => {
    if (seen.has(marker)) return;
    seen.add(marker);
    nextEntries.push(createMarkerTavernJailbreakEntry(marker, enabled));
  };
  let needWorldbookAfter = false;
  for (const entry of basePreset.entries) {
    if (entry.marker === 'worldbook') {
      pushMarker('worldbook_before', entry.enabled);
      needWorldbookAfter = true;
    } else if (entry.marker === 'char_card') {
      pushMarker('char_description', entry.enabled);
      pushMarker('char_personality', entry.enabled);
      pushMarker('scenario', entry.enabled);
      if (needWorldbookAfter) {
        pushMarker('worldbook_after', true);
        needWorldbookAfter = false;
      }
      pushMarker('dialogue_examples', entry.enabled);
    } else if (entry.marker) {
      if (entry.marker === 'chat_history' && needWorldbookAfter) {
        pushMarker('worldbook_after', true);
        needWorldbookAfter = false;
      }
      if (!seen.has(entry.marker)) {
        seen.add(entry.marker);
        nextEntries.push(entry);
      }
    } else {
      nextEntries.push(entry);
    }
  }
  if (needWorldbookAfter) {
    pushMarker('worldbook_after', true);
  }
  return {
    ...basePreset,
    entries: nextEntries.slice(0, TAVERN_JAILBREAK_MAX_ENTRIES),
    updatedAt: Date.now(),
  };
};

export const createEmptyTavernJailbreakEntry = (
  overrides: Partial<TavernJailbreakEntry> = {},
): TavernJailbreakEntry => {
  const marker = sanitizeMarker(overrides.marker);
  if (marker) {
    return {
      ...createMarkerTavernJailbreakEntry(marker, overrides.enabled !== false),
      id: sanitizeId(overrides.id, `marker_${marker}`),
      name: sanitizeName(overrides.name, TAVERN_JAILBREAK_MARKER_LABELS[marker]),
    };
  }
  const position = sanitizePosition(overrides.position, 'in_chat');
  const defaultRole: TavernJailbreakRole = position === 'prefill' ? 'assistant' : 'system';
  const triggers = sanitizeTriggers(overrides.triggers);
  return {
    id: sanitizeId(overrides.id, `entry_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`),
    name: sanitizeName(overrides.name, '新提示词条目'),
    enabled: overrides.enabled !== false,
    role: position === 'prefill' ? 'assistant' : sanitizeRole(overrides.role, defaultRole),
    position,
    depth: position === 'in_chat' ? boundedDepth(overrides.depth, 0) : 0,
    ...(position === 'in_chat' && (overrides.injectionPosition === 0 || overrides.injectionPosition === 1)
      ? { injectionPosition: overrides.injectionPosition }
      : {}),
    order: boundedOrder(overrides.order, 100),
    ...(triggers ? { triggers } : {}),
    ...(overrides.forbidOverrides === true ? { forbidOverrides: true } : {}),
    ...(overrides.cacheBreakpoint === true ? { cacheBreakpoint: true } : {}),
    content: typeof overrides.content === 'string'
      ? overrides.content.slice(0, position === 'prefill' ? TAVERN_JAILBREAK_MAX_PREFILL_LENGTH : TAVERN_JAILBREAK_MAX_FIELD_LENGTH)
      : '',
  };
};

export const createStarterEntries = (): TavernJailbreakEntry[] => [
  {
    id: 'entry_prefix',
    name: '前置主提示词',
    enabled: true,
    role: 'system',
    position: 'before_system',
    depth: 0,
    order: 100,
    content: '',
  },
  {
    id: 'entry_post',
    name: '后置深度指令',
    enabled: true,
    role: 'system',
    position: 'in_chat',
    depth: 0,
    order: 100,
    content: '',
  },
  {
    id: 'entry_prefill',
    name: '回复预填（可选）',
    enabled: true,
    role: 'assistant',
    position: 'prefill',
    depth: 0,
    order: 100,
    content: '',
  },
];

export const createEmptyTavernJailbreakPreset = (
  name = '默认方案',
  id = `jb_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
): TavernJailbreakPreset => ({
  id: sanitizeId(id, DEFAULT_PRESET_ID),
  name: sanitizeName(name, '默认方案'),
  modelHint: '',
  modelMatch: '',
  postProcessing: 'merge',
  prependPrefillToReply: false,
  stripTags: [],
  stopStrings: [],
  entries: createStarterEntries(),
  updatedAt: Date.now(),
});

export const DEFAULT_TAVERN_JAILBREAK_CONFIG: TavernJailbreakConfig = {
  enabled: false,
  autoMatchByModel: true,
  applyToCompanion: true,
  activePresetId: DEFAULT_PRESET_ID,
  presets: [
    {
      id: DEFAULT_PRESET_ID,
      name: '默认方案',
      modelHint: '',
      modelMatch: '',
      postProcessing: 'merge',
      prependPrefillToReply: false,
      stripTags: [],
      stopStrings: [],
      entries: createStarterEntries(),
      updatedAt: 0,
    },
  ],
};

export const normalizeTavernJailbreakEntry = (
  value: unknown,
  index = 0,
): TavernJailbreakEntry => {
  const raw = value && typeof value === 'object' && !Array.isArray(value)
    ? value as Record<string, unknown>
    : {};
  const marker = sanitizeMarker(raw.marker);
  if (marker) {
    return {
      ...createMarkerTavernJailbreakEntry(marker, raw.enabled !== false),
      id: sanitizeId(raw.id, `marker_${marker}`),
      name: sanitizeName(raw.name, TAVERN_JAILBREAK_MARKER_LABELS[marker]),
      ...(raw.forbidOverrides === true || raw.forbid_overrides === true ? { forbidOverrides: true } : {}),
      ...(raw.cacheBreakpoint === true || raw.cache_breakpoint === true || Boolean(raw.cache_control) ? { cacheBreakpoint: true } : {}),
    };
  }
  const position = sanitizePosition(raw.position, 'in_chat');
  const maxLen = position === 'prefill' ? TAVERN_JAILBREAK_MAX_PREFILL_LENGTH : TAVERN_JAILBREAK_MAX_FIELD_LENGTH;
  const triggers = sanitizeTriggers(raw.triggers);
  const rawInjPos = raw.injectionPosition ?? raw.injection_position;
  const injectionPosition: 0 | 1 | undefined = position === 'in_chat'
    ? (rawInjPos === 1 || rawInjPos === '1' ? 1 : (rawInjPos === 0 || rawInjPos === '0' ? 0 : undefined))
    : undefined;
  return {
    id: sanitizeId(raw.id, `entry_${index + 1}`),
    name: sanitizeName(raw.name, `条目 ${index + 1}`),
    enabled: raw.enabled !== false,
    role: position === 'prefill' ? 'assistant' : sanitizeRole(raw.role, 'system'),
    position,
    depth: position === 'in_chat' ? boundedDepth(raw.depth, 0) : 0,
    ...(injectionPosition !== undefined ? { injectionPosition } : {}),
    order: boundedOrder(raw.order, 100),
    ...(triggers ? { triggers } : {}),
    ...(raw.forbidOverrides === true || raw.forbid_overrides === true ? { forbidOverrides: true } : {}),
    ...(raw.cacheBreakpoint === true || raw.cache_breakpoint === true || Boolean(raw.cache_control) ? { cacheBreakpoint: true } : {}),
    content: typeof raw.content === 'string' ? raw.content.slice(0, maxLen) : '',
  };
};

const migrateLegacyFieldsToEntries = (raw: Record<string, unknown>): TavernJailbreakEntry[] => {
  const prefix = typeof raw.systemPrefix === 'string' ? raw.systemPrefix.slice(0, TAVERN_JAILBREAK_MAX_FIELD_LENGTH) : '';
  const post = typeof raw.postHistoryPrompt === 'string' ? raw.postHistoryPrompt.slice(0, TAVERN_JAILBREAK_MAX_FIELD_LENGTH) : '';
  const postRole: TavernJailbreakRole = raw.postHistoryRole === 'user' ? 'user' : 'system';
  const prefill = typeof raw.assistantPrefill === 'string' ? raw.assistantPrefill.slice(0, TAVERN_JAILBREAK_MAX_PREFILL_LENGTH) : '';
  return [
    { id: 'entry_prefix', name: '前置主提示词', enabled: true, role: 'system', position: 'before_system', depth: 0, order: 100, content: prefix },
    { id: 'entry_post', name: '后置深度指令', enabled: true, role: postRole, position: 'in_chat', depth: 0, order: 100, content: post },
    { id: 'entry_prefill', name: '回复预填（可选）', enabled: true, role: 'assistant', position: 'prefill', depth: 0, order: 100, content: prefill },
  ];
};

export const normalizeTavernJailbreakPreset = (
  value: unknown,
  fallbackIndex = 0,
): TavernJailbreakPreset => {
  const raw = value && typeof value === 'object' && !Array.isArray(value)
    ? value as Record<string, unknown>
    : {};
  const fallbackId = fallbackIndex === 0 ? DEFAULT_PRESET_ID : `jb_preset_${fallbackIndex + 1}`;
  const fallbackName = fallbackIndex === 0 ? '默认方案' : `方案 ${fallbackIndex + 1}`;
  const updatedAtRaw = Number(raw.updatedAt);

  let entries: TavernJailbreakEntry[];
  if (Array.isArray(raw.entries)) {
    const seen = new Set<string>();
    const seenMarkers = new Set<TavernJailbreakMarkerId>();
    entries = [];
    for (let i = 0; i < Math.min(raw.entries.length, TAVERN_JAILBREAK_MAX_ENTRIES); i += 1) {
      const normalized = normalizeTavernJailbreakEntry(raw.entries[i], i);
      if (normalized.marker) {
        if (seenMarkers.has(normalized.marker)) continue;
        seenMarkers.add(normalized.marker);
      }
      let uniqueId = normalized.id;
      let suffix = 2;
      while (seen.has(uniqueId)) {
        uniqueId = `${normalized.id.slice(0, 56)}_${suffix}`;
        suffix += 1;
      }
      seen.add(uniqueId);
      entries.push(uniqueId === normalized.id ? normalized : { ...normalized, id: uniqueId });
    }
  } else if (
    typeof raw.systemPrefix === 'string'
    || typeof raw.postHistoryPrompt === 'string'
    || typeof raw.assistantPrefill === 'string'
  ) {
    entries = migrateLegacyFieldsToEntries(raw);
  } else {
    entries = createStarterEntries();
  }

  const importedSamplers = sanitizeImportedSamplers(raw.importedSamplers);
  const regexScripts = Array.isArray(raw.regexScripts)
    ? importStRegexScripts(raw.regexScripts)
    : (raw.extensions && typeof raw.extensions === 'object' && Array.isArray((raw.extensions as Record<string, unknown>).regex_scripts)
      ? importStRegexScripts((raw.extensions as Record<string, unknown>).regex_scripts)
      : []);
  const cleanOptStr = (v: unknown, maxLen: number): string | undefined => (
    typeof v === 'string' && v.trim() ? v.slice(0, maxLen) : undefined
  );
  const wiFormat = cleanOptStr(raw.wiFormat ?? raw.wi_format, 500);
  const scenarioFormat = cleanOptStr(raw.scenarioFormat ?? raw.scenario_format, 500);
  const personalityFormat = cleanOptStr(raw.personalityFormat ?? raw.personality_format, 500);
  const rawNamesBehavior = Number(raw.namesBehavior ?? raw.names_behavior);
  const namesBehavior: TavernJailbreakPreset['namesBehavior'] = (
    rawNamesBehavior === -1 || rawNamesBehavior === 0 || rawNamesBehavior === 1 || rawNamesBehavior === 2
      ? rawNamesBehavior
      : undefined
  );
  const continueNudgePrompt = cleanOptStr(raw.continueNudgePrompt ?? raw.continue_nudge_prompt, 4_000);
  const impersonationPrompt = cleanOptStr(raw.impersonationPrompt ?? raw.impersonation_prompt, 4_000);
  const newChatPrompt = cleanOptStr(raw.newChatPrompt ?? raw.new_chat_prompt, 2_000);
  const newGroupChatPrompt = cleanOptStr(raw.newGroupChatPrompt ?? raw.new_group_chat_prompt, 2_000);
  const newExampleChatPrompt = cleanOptStr(raw.newExampleChatPrompt ?? raw.new_example_chat_prompt, 1_000);
  const groupNudgePrompt = cleanOptStr(raw.groupNudgePrompt ?? raw.group_nudge_prompt, 2_000);

  return {
    id: sanitizeId(raw.id, fallbackId),
    name: sanitizeName(raw.name, fallbackName),
    modelHint: typeof raw.modelHint === 'string' ? raw.modelHint.trim().slice(0, 48) : '',
    modelMatch: typeof raw.modelMatch === 'string' ? raw.modelMatch.trim().slice(0, 120) : '',
    postProcessing: sanitizePostProcessing(raw.postProcessing),
    prependPrefillToReply: raw.prependPrefillToReply === true,
    stripTags: sanitizeStripTags(raw.stripTags),
    stopStrings: sanitizeStopStrings(raw.stopStrings),
    ...(importedSamplers ? { importedSamplers } : {}),
    ...(regexScripts.length > 0 ? { regexScripts } : {}),
    ...(wiFormat ? { wiFormat } : {}),
    ...(scenarioFormat ? { scenarioFormat } : {}),
    ...(personalityFormat ? { personalityFormat } : {}),
    ...(namesBehavior !== undefined ? { namesBehavior } : {}),
    ...(raw.squash_system_messages === true || raw.squashSystemMessages === true ? { squashSystemMessages: true } : {}),
    ...(continueNudgePrompt ? { continueNudgePrompt } : {}),
    ...(impersonationPrompt ? { impersonationPrompt } : {}),
    ...(newChatPrompt ? { newChatPrompt } : {}),
    ...(newGroupChatPrompt ? { newGroupChatPrompt } : {}),
    ...(newExampleChatPrompt ? { newExampleChatPrompt } : {}),
    ...(groupNudgePrompt ? { groupNudgePrompt } : {}),
    entries,
    updatedAt: Number.isFinite(updatedAtRaw) && updatedAtRaw > 0 ? Math.round(updatedAtRaw) : 0,
  };
};

const normalizedJailbreakConfigSet = new WeakSet<TavernJailbreakConfig>();

const ensureNormalizedJailbreakConfig = (value: unknown): TavernJailbreakConfig => (
  value && typeof value === 'object' && normalizedJailbreakConfigSet.has(value as TavernJailbreakConfig)
    ? (value as TavernJailbreakConfig)
    : normalizeTavernJailbreakConfig(value)
);

export const normalizeTavernJailbreakConfig = (value: unknown): TavernJailbreakConfig => {
  const raw = value && typeof value === 'object' && !Array.isArray(value)
    ? value as Record<string, unknown>
    : {};
  const rawPresets = Array.isArray(raw.presets) ? raw.presets.slice(0, TAVERN_JAILBREAK_MAX_PRESETS) : [];
  const seenIds = new Set<string>();
  const presets: TavernJailbreakPreset[] = [];
  for (let i = 0; i < rawPresets.length; i += 1) {
    const normalized = normalizeTavernJailbreakPreset(rawPresets[i], i);
    let uniqueId = normalized.id;
    let suffix = 2;
    while (seenIds.has(uniqueId)) {
      uniqueId = `${normalized.id.slice(0, 56)}_${suffix}`;
      suffix += 1;
    }
    seenIds.add(uniqueId);
    presets.push(uniqueId === normalized.id ? normalized : { ...normalized, id: uniqueId });
  }
  if (presets.length === 0) {
    presets.push(normalizeTavernJailbreakPreset(DEFAULT_TAVERN_JAILBREAK_CONFIG.presets[0], 0));
  }
  const requestedActiveId = typeof raw.activePresetId === 'string' ? raw.activePresetId.trim() : '';
  const activePresetId = presets.some((preset) => preset.id === requestedActiveId)
    ? requestedActiveId
    : presets[0].id;
  const result: TavernJailbreakConfig = {
    enabled: raw.enabled === true,
    autoMatchByModel: raw.autoMatchByModel !== false,
    applyToCompanion: raw.applyToCompanion !== false,
    activePresetId,
    presets,
  };
  normalizedJailbreakConfigSet.add(result);
  return result;
};

export const loadTavernJailbreakConfig = (): TavernJailbreakConfig =>
  readParsedLargeTavernValue(TAVERN_JAILBREAK_STORAGE_KEY, (raw) => {
    try {
      if (!raw) return normalizeTavernJailbreakConfig(DEFAULT_TAVERN_JAILBREAK_CONFIG);
      return normalizeTavernJailbreakConfig(JSON.parse(raw));
    } catch {
      return normalizeTavernJailbreakConfig(DEFAULT_TAVERN_JAILBREAK_CONFIG);
    }
  });

export const trySaveTavernJailbreakConfig = (
  value: unknown,
  options?: { silent?: boolean },
): { config: TavernJailbreakConfig; persisted: boolean } => {
  const suppressEcho = isSuppressingSyncEcho();
  const normalized = normalizeTavernJailbreakConfig(value);
  const dispatchChanged = () => {
    if (!options?.silent && typeof window !== 'undefined' && typeof window.dispatchEvent === 'function') {
      try {
        const fire = () => window.dispatchEvent(new CustomEvent(TAVERN_JAILBREAK_EVENT, { detail: normalized }));
        if (suppressEcho) runWithoutSyncEcho(fire);
        else fire();
      } catch {
        // ignore in non-DOM test environments
      }
    }
  };
  let persisted = true;
  if (typeof localStorage !== 'undefined' || typeof indexedDB !== 'undefined') {
    const res = writeLargeTavernValue(TAVERN_JAILBREAK_STORAGE_KEY, JSON.stringify(normalized));
    persisted = res.persisted || res.offloadedToIdb;
    if (!res.persisted) {
      void res.completion.then(({ persisted: asyncPersisted }) => {
        if (asyncPersisted && !res.offloadedToIdb) dispatchChanged();
      });
    }
  }
  if (persisted) dispatchChanged();
  return { config: normalized, persisted };
};

export const saveTavernJailbreakConfig = (
  value: unknown,
  options?: { silent?: boolean },
): TavernJailbreakConfig => trySaveTavernJailbreakConfig(value, options).config;

export const getActiveTavernJailbreakPreset = (
  value: unknown,
): TavernJailbreakPreset | null => {
  const config = ensureNormalizedJailbreakConfig(value);
  return config.presets.find((preset) => preset.id === config.activePresetId) ?? config.presets[0] ?? null;
};

/**
 * 解析当前生效方案：若开启 autoMatchByModel 且传入了当前模型名，优先命中配置了 modelMatch 关键词的方案，否则回落到手动选中的方案。
 */
export const resolveActiveTavernJailbreakPreset = (
  value: unknown,
  currentModelId?: string,
): { preset: TavernJailbreakPreset | null; matchedByModel: boolean; matchedKeyword?: string } => {
  const config = ensureNormalizedJailbreakConfig(value);
  const modelLower = String(currentModelId || '').trim().toLowerCase();
  if (config.autoMatchByModel && modelLower) {
    for (const preset of config.presets) {
      const keywords = preset.modelMatch
        .split(/[,，\n]+/)
        .map((k) => k.trim().toLowerCase())
        .filter(Boolean);
      const hit = keywords.find((kw) => modelLower.includes(kw));
      if (hit) {
        return { preset, matchedByModel: true, matchedKeyword: hit };
      }
    }
  }
  return {
    preset: getActiveTavernJailbreakPreset(config),
    matchedByModel: false,
  };
};

export const countActivePresetEntries = (preset: TavernJailbreakPreset | null | undefined): number => {
  if (!preset) return 0;
  return preset.entries.filter((entry) => !entry.marker && entry.enabled && entry.content.trim().length > 0).length;
};

export const estimatePresetTokens = (preset: TavernJailbreakPreset | null | undefined): number => {
  if (!preset) return 0;
  return preset.entries.reduce((sum, entry) => (
    !entry.marker && entry.enabled && entry.content.trim()
      ? sum + estimateTavernTokenCount(entry.content) + 6
      : sum
  ), 0);
};

export const estimateTavernJailbreakReserveTokens = (
  value: unknown,
  currentModelId?: string,
): number => {
  const config = ensureNormalizedJailbreakConfig(value);
  if (!config.enabled) return 0;
  const { preset } = resolveActiveTavernJailbreakPreset(config, currentModelId);
  return Math.min(32_768, estimatePresetTokens(preset));
};

export const hasActiveTavernJailbreakContent = (
  value: unknown,
  currentModelId?: string,
): boolean => {
  const config = ensureNormalizedJailbreakConfig(value);
  if (!config.enabled) return false;
  const { preset } = resolveActiveTavernJailbreakPreset(config, currentModelId);
  return countActivePresetEntries(preset) > 0;
};

export interface PresetMacroExtraContext extends TavernMacroContext {
  lastUserMessage?: string;
  lastCharMessage?: string;
}

/**
 * 展开 SillyTavern 预设常用宏（统一委托给 expandTavernMacros，确保条件块 `{{#if}}`/`{{if}}`、
 * 平衡注释 `{{// ...}}`、局部/全局变量、MVU 嵌套路径与作用域 `{{trim}}...{{/trim}}` 严格按源码顺序求值）：
 */
export const expandPresetMacros = (
  template: string,
  macroContext: PresetMacroExtraContext = {},
  vars: Map<string, string> = new Map(),
): string => {
  if (!template) return '';
  const localVarsObj: Record<string, string> = { ...(macroContext.variables || {}) };
  for (const [k, v] of vars.entries()) {
    localVarsObj[k] = v;
  }
  const expanded = expandTavernMacros(template, {
    ...macroContext,
    variables: localVarsObj,
    onVariableChange: (key, value) => {
      if (value === null) {
        vars.delete(key);
      } else if (vars.has(key) || vars.size < 128) {
        vars.set(key, value.slice(0, 4_000));
      }
      macroContext.onVariableChange?.(key, value);
    },
  });
  return expanded.trim();
};

const expandStopStrings = (
  rawStops: string[],
  macroContext: PresetMacroExtraContext = {},
  vars: Map<string, string> = new Map(),
): string[] => {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of rawStops) {
    if (typeof raw !== 'string' || !raw) continue;
    let text = raw
      .replace(/\\n/g, '\n')
      .replace(/\\r/g, '\r')
      .replace(/\\t/g, '\t');
    const mergedVars = vars.size > 0
      ? { ...(macroContext.variables || {}), ...Object.fromEntries(vars) }
      : macroContext.variables;
    text = expandTavernMacros(text, { ...macroContext, variables: mergedVars }).slice(0, 120);
    if (!text || seen.has(text)) continue;
    seen.add(text);
    out.push(text);
    if (out.length >= TAVERN_JAILBREAK_MAX_STOP_STRINGS) break;
  }
  return out;
};

const isToolBoundaryMessage = (msg: unknown): boolean => {
  if (!msg || typeof msg !== 'object') return false;
  const rec = msg as Record<string, unknown>;
  if (rec.role === 'tool' || rec.role === 'function') return true;
  if (Array.isArray(rec.toolCalls) && rec.toolCalls.length > 0) return true;
  if (Array.isArray(rec.tool_calls) && rec.tool_calls.length > 0) return true;
  if (typeof rec.tool_call_id === 'string' && rec.tool_call_id.trim().length > 0) return true;
  return false;
};

const formatFoldedSpeakerContent = (name: string | undefined, content: string): string => {
  const trimmed = content.trim();
  if (!trimmed || !name) return trimmed;
  const escaped = name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  if (new RegExp(`^${escaped}\\s*[:：]`, 'i').test(trimmed)) return trimmed;
  return `${name}: ${trimmed}`;
};

const mergeAdjacentMessages = <T extends TavernJailbreakMessage>(
  list: Array<T | (TavernJailbreakMessage & { id: string; timestamp: number })>,
  preserveToolBoundaries = false,
  foldCrossSpeakerNames = false,
): Array<T | (TavernJailbreakMessage & { id: string; timestamp: number })> => {
  const out: Array<T | (TavernJailbreakMessage & { id: string; timestamp: number })> = [];
  for (const item of list) {
    const hasMedia = (Array.isArray(item.images) && item.images.length > 0)
      || (Array.isArray(item.audios) && item.audios.length > 0);
    // Wave 72: 剔除无正文且无多模态附件的纯空消息，防止严格端点（Claude/Gemini）报 HTTP 400
    if (!item.content.trim() && !hasMedia && !(preserveToolBoundaries && isToolBoundaryMessage(item))) {
      continue;
    }
    const prev = out[out.length - 1];
    const blockedByToolBoundary = preserveToolBoundaries && (isToolBoundaryMessage(prev) || isToolBoundaryMessage(item));
    const blockedByCacheBoundary = prev?.role === 'system' && prev.cacheControl === true && item.cacheControl !== true;
    const hasCrossSpeakerDiff = Boolean(
      prev && prev.role !== 'system' && prev.name && item.name && prev.name !== item.name,
    );
    const blockedBySpeakerBoundary = hasCrossSpeakerDiff && !foldCrossSpeakerNames;
    if (prev && prev.role === item.role && !blockedByToolBoundary && !blockedByCacheBoundary && !blockedBySpeakerBoundary) {
      const prevText = hasCrossSpeakerDiff ? formatFoldedSpeakerContent(prev.name, prev.content) : prev.content;
      const itemText = hasCrossSpeakerDiff ? formatFoldedSpeakerContent(item.name, item.content) : item.content;
      const mergedContent = [prevText, itemText].filter((part) => part && part.trim()).join('\n\n');
      const prevImages = Array.isArray(prev.images) ? prev.images : [];
      const nextImages = Array.isArray(item.images) ? item.images : [];
      const mergedImages = prevImages.length || nextImages.length ? [...prevImages, ...nextImages].slice(0, 3) : undefined;
      const prevAudios = Array.isArray(prev.audios) ? prev.audios : [];
      const nextAudios = Array.isArray(item.audios) ? item.audios : [];
      const mergedAudios = prevAudios.length || nextAudios.length ? [...prevAudios, ...nextAudios].slice(0, 2) : undefined;
      const nextEntry: T | (TavernJailbreakMessage & { id: string; timestamp: number }) = {
        ...prev,
        ...(hasCrossSpeakerDiff
          ? { name: undefined }
          : (prev.name || item.name ? { name: prev.name || item.name } : {})),
        ...(item.role === 'user' && (nextImages.length || nextAudios.length) && item.id ? { id: item.id } : {}),
        content: mergedContent,
        ...(prev.cacheControl || item.cacheControl ? { cacheControl: true } : {}),
        ...(mergedImages ? { images: mergedImages } : {}),
        ...(mergedAudios ? { audios: mergedAudios } : {}),
      };
      if (hasCrossSpeakerDiff) delete (nextEntry as any).name;
      out[out.length - 1] = nextEntry;
    } else {
      out.push({ ...item });
    }
  }
  return out;
};

const applyPromptPostProcessing = <T extends TavernJailbreakMessage>(
  systemPrompt: string,
  messages: Array<T | (TavernJailbreakMessage & { id: string; timestamp: number })>,
  mode: TavernJailbreakPostProcessing,
  trailingPrefillCount: number,
): { systemPrompt: string; messages: Array<T | (TavernJailbreakMessage & { id: string; timestamp: number })> } => {
  if (mode === 'none') return { systemPrompt, messages };

  // After flattening a turn the wire adapter cannot distinguish its media origin.
  const latestRealUser = [...messages].reverse().find((msg) => msg.role === 'user' && !/^(?:jb_|author_note_)/.test(String(msg.id || '')));
  messages = messages.map((msg) => {
    if (msg === latestRealUser || (!msg.images?.length && !msg.audios?.length)) return msg;
    return { ...msg, images: undefined, audios: undefined };
  });

  let nextSystem = systemPrompt;
  const working = messages.map((m) => ({ ...m }));

  // 把位于最顶部的连续 system 消息吸收入顶部 systemPrompt；若其中任意一条带显式 cacheControl 断点且非 single_user，
  // 则保留前导 system 消息分段（不压扁成纯字符串），确保 Anthropic / OpenRouter 顶部缓存断点完整送达适配器。
  const leadingSystemMsgs: Array<T | (TavernJailbreakMessage & { id: string; timestamp: number })> = [];
  while (working.length > 0 && working[0].role === 'system') {
    leadingSystemMsgs.push(working.shift()!);
  }
  const hasLeadingCacheBreakpoint = mode !== 'single_user' && leadingSystemMsgs.some((m) => m.cacheControl === true);
  let preservedLeadingSystem: Array<T | (TavernJailbreakMessage & { id: string; timestamp: number })> = [];
  if (hasLeadingCacheBreakpoint) {
    if (nextSystem.trim()) {
      preservedLeadingSystem.push({
        id: `jb_lead_sys_${Date.now()}`,
        role: 'system',
        content: nextSystem.trim(),
        timestamp: Date.now(),
      });
      nextSystem = '';
    }
    preservedLeadingSystem.push(...leadingSystemMsgs);
  } else if (leadingSystemMsgs.length > 0) {
    const leadingSystemParts = leadingSystemMsgs.map((m) => m.content.trim()).filter(Boolean);
    if (leadingSystemParts.length > 0) {
      nextSystem = [nextSystem, ...leadingSystemParts].filter(Boolean).join('\n\n');
    }
  }

  const preserveToolBoundaries = mode === 'merge_tools' || mode === 'semi_tools' || mode === 'strict_tools';

  if (mode === 'merge' || mode === 'merge_tools') {
    return {
      systemPrompt: nextSystem,
      messages: [...preservedLeadingSystem, ...mergeAdjacentMessages(working, preserveToolBoundaries)],
    };
  }

  if (mode === 'semi_strict' || mode === 'semi_tools' || mode === 'strict' || mode === 'strict_tools') {
    const converted = working.map((msg) => (
      msg.role === 'system' && !(preserveToolBoundaries && isToolBoundaryMessage(msg))
        ? { ...msg, role: 'user' as const }
        : msg
    ));
    // Wave 72: 严格/半严格角色交替模式下必须跨不同发言人合并同角色消息（自动折叠 Name: 前缀），防止群聊触发 Claude/Gemini HTTP 400
    let merged = mergeAdjacentMessages(converted, preserveToolBoundaries, true);
    if ((mode === 'strict' || mode === 'strict_tools') && (merged.length === 0 || merged[0].role !== 'user')) {
      merged = [
        {
          id: `jb_strict_start_${Date.now()}`,
          role: 'user',
          content: '[Start a new Chat]',
          timestamp: Date.now(),
        },
        ...merged,
      ];
    }
    return { systemPrompt: nextSystem, messages: [...preservedLeadingSystem, ...merged] };
  }

  // single_user：将系统设定与全部对话（除显式末尾 prefill 外）压扁为单条 user 消息
  const splitAt = trailingPrefillCount > 0 ? Math.max(0, working.length - trailingPrefillCount) : working.length;
  const bodyMessages = working.slice(0, splitAt);
  const prefillMessages = working.slice(splitAt);
  const collectedImages: string[] = [];
  const collectedAudios: Array<{ dataUrl: string; mimeType?: string; format?: string; name?: string }> = [];
  const blocks: string[] = [];
  if (nextSystem.trim()) blocks.push(nextSystem.trim());
  for (const msg of bodyMessages) {
    if (Array.isArray(msg.images)) {
      for (const img of msg.images) {
        if (collectedImages.length < 3) collectedImages.push(img);
      }
    }
    if (Array.isArray(msg.audios)) {
      for (const aud of msg.audios) {
        if (collectedAudios.length < 2) collectedAudios.push(aud);
      }
    }
    const label = msg.role === 'user' ? 'User' : msg.role === 'assistant' ? 'Assistant' : 'System';
    if (msg.content.trim()) blocks.push(`${label}: ${msg.content.trim()}`);
  }
  const squashedUser: TavernJailbreakMessage & { id: string; timestamp: number } = {
    id: `jb_single_user_${Date.now()}`,
    role: 'user',
    content: blocks.join('\n\n') || '[Start a new Chat]',
    ...(collectedImages.length > 0 ? { images: collectedImages } : {}),
    ...(collectedAudios.length > 0 ? { audios: collectedAudios } : {}),
    timestamp: Date.now(),
  };
  const mergedPrefill = mergeAdjacentMessages(prefillMessages);
  return {
    systemPrompt: '',
    messages: [squashedUser, ...mergedPrefill],
  };
};

const appendTailReminderToList = <T extends TavernJailbreakMessage>(
  list: Array<T | (TavernJailbreakMessage & { id: string; timestamp: number })>,
  tailReminder: string,
  now: number,
  mergeIntoLastUser: boolean,
): void => {
  if (!tailReminder) return;
  if (mergeIntoLastUser && list.length > 0 && list[list.length - 1].role === 'user') {
    const last = list[list.length - 1];
    list[list.length - 1] = {
      ...last,
      content: [last.content, tailReminder].filter((part) => part && part.trim()).join('\n\n'),
    };
  } else {
    list.push({
      id: `jb_ic_tail_reminder_${now}`,
      role: 'user',
      content: tailReminder,
      timestamp: now,
    });
  }
};

/**
 * 统一编译破甲/自定义提示词预设：
 * - 支持按当前模型 ID 自动匹配方案
 * - 支持全积木混排（SillyTavern Markers：世界书/角色卡/玩家身份/长期记忆/聊天历史自由插队）与经典四区模式
 * - 支持按触发场景过滤条目（normal / continue / regenerate / group）
 * - 支持聊天内任意深度注入 (@D0..@D20，同深度按 order 升序)、末尾预填与自定义停止词
 * - 按预设策略执行消息后处理（merge / semi_strict / strict / single_user）
 * - 可选 tailReminder 锚点（如沉浸剧情排版提醒），紧贴对话末尾与所有 @D0 条目之后、Assistant Prefill 之前
 * - 纯函数，不修改原消息数组
 */
export interface TavernDepthInjectedMessage {
  id: string;
  depth: number;
  role: TavernJailbreakRole;
  order: number;
  content: string;
}

const injectDepthEntriesIntoMessages = <T extends TavernJailbreakMessage>(
  messages: Array<T | (TavernJailbreakMessage & { id: string; timestamp: number })>,
  depthEntries: TavernDepthInjectedMessage[] | undefined,
  now: number,
): Array<T | (TavernJailbreakMessage & { id: string; timestamp: number })> => {
  if (!depthEntries || depthEntries.length === 0) return messages;
  const buckets = new Map<number, Array<{ order: number; seq: number; msg: TavernJailbreakMessage & { id: string; timestamp: number } }>>();
  depthEntries.forEach((entry, seq) => {
    if (!entry.content.trim()) return;
    const depth = Math.min(20, Math.max(0, Math.round(entry.depth)));
    const targetIdx = resolveDepthTargetIndex(messages, depth, entry.id, entry.order);
    const bucket = buckets.get(targetIdx) ?? [];
    bucket.push({
      order: entry.order,
      seq,
      msg: { id: `jb_ic_${entry.id}_${now}`, role: entry.role, content: entry.content, timestamp: now },
    });
    buckets.set(targetIdx, bucket);
  });
  const out: Array<T | (TavernJailbreakMessage & { id: string; timestamp: number })> = [];
  for (let i = 0; i <= messages.length; i += 1) {
    const bucket = buckets.get(i);
    if (bucket) {
      bucket
        .slice()
        .sort((a, b) => (a.order !== b.order ? a.order - b.order : a.seq - b.seq))
        .forEach((item) => out.push(item.msg));
    }
    if (i < messages.length) out.push(messages[i]);
  }
  return out;
};

export const getActivePresetRegexScripts = (
  configValue: unknown,
  currentModelId?: string,
): SillyTavernRegexScript[] => {
  const config = normalizeTavernJailbreakConfig(configValue);
  if (!config.enabled) return [];
  const { preset } = resolveActiveTavernJailbreakPreset(config, currentModelId);
  return preset?.regexScripts?.length ? preset.regexScripts : [];
};

/**
 * ST 1.19 `wi_format` / `scenario_format` / `personality_format` 包装函数：
 * 将模板中的 `{0}` 替换为实际文本（若模板未包含 `{0}` 且文本非空则拼接）。
 */
export const applyStFormatWrapper = (
  template: string | undefined,
  value: string,
  macroContext?: TavernMacroContext,
): string => {
  const cleanVal = typeof value === 'string' ? value.trim() : '';
  if (!cleanVal) return '';
  const tpl = typeof template === 'string' ? template.trim() : '';
  if (!tpl || tpl === '{0}') return cleanVal;
  const expandedTpl = macroContext ? expandTavernMacros(tpl, macroContext) : tpl;
  if (expandedTpl.includes('{0}')) {
    return expandedTpl.replace(/\{0\}/g, () => cleanVal);
  }
  return `${expandedTpl}\n${cleanVal}`;
};

const sanitizeApiSpeakerName = (raw: string): string => {
  const cleaned = raw.trim().replace(/[^a-zA-Z0-9_-]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 64);
  return cleaned;
};

/**
 * ST 1.19 `squash_system_messages`：将连续的 `role === 'system'` 消息合并为单条（用 `\n\n` 连接），
 * 减少冗余 system 边界，显著提升 Claude / Gemini / OpenAI 提示词缓存稳定性。
 */
export const squashConsecutiveSystemMessages = <T extends TavernJailbreakMessage>(messages: T[]): T[] => {
  if (!Array.isArray(messages) || messages.length <= 1) return messages;
  const out: T[] = [];
  for (const msg of messages) {
    const prev = out[out.length - 1];
    // 不跨过显式 cacheControl 断点向后合并，防止后续动态系统块污染静态缓存前缀
    if (msg.role === 'system' && prev && prev.role === 'system' && !(prev.cacheControl === true && msg.cacheControl !== true)) {
      const mergedContent = [prev.content.trim(), msg.content.trim()].filter(Boolean).join('\n\n');
      const keepCache = prev.cacheControl === true || msg.cacheControl === true;
      out[out.length - 1] = {
        ...prev,
        content: mergedContent,
        ...(keepCache ? { cacheControl: true } : {}),
      };
    } else {
      out.push(msg);
    }
  }
  return out;
};

const isAuthorNoteMessage = (msg: { id?: string } | undefined): boolean =>
  typeof msg?.id === 'string' && msg.id.startsWith('author_note_');

const resolveDepthTargetIndex = (
  baseMessages: ReadonlyArray<{ id?: string }>,
  depth: number,
  entryId?: string,
  order?: number,
): number => {
  const safeDepth = Math.max(0, Math.round(depth));
  const realIndices: number[] = [];
  for (let i = 0; i < baseMessages.length; i += 1) {
    if (!isAuthorNoteMessage(baseMessages[i])) {
      realIndices.push(i);
    }
  }
  let targetIndex: number;
  if (safeDepth === 0) {
    targetIndex = baseMessages.length;
  } else if (safeDepth >= realIndices.length) {
    targetIndex = 0;
  } else {
    targetIndex = realIndices[realIndices.length - safeDepth];
  }
  const isBeforeAnAnchor = Boolean(
    entryId === 'wb_before_an'
    || entryId === 'persona_before_an'
    || (entryId === 'vector_memory_in_chat' && typeof order === 'number' && order < 50),
  );
  if (isBeforeAnAnchor && targetIndex > 0 && isAuthorNoteMessage(baseMessages[targetIndex - 1])) {
    return targetIndex - 1;
  }
  return targetIndex;
};

/**
 * ST 1.19 `names_behavior`（-1=不带名, 0=默认, 1=API name字段, 2=正文前缀 "Name: "）
 * 仅作用于真实对话消息（跳过 jb_ 合成系统/预填条目）。
 */
export const applyNamesBehaviorToMessages = <T extends TavernJailbreakMessage>(
  messages: T[],
  namesBehavior: TavernJailbreakPreset['namesBehavior'],
  names: { char?: string; user?: string },
  options?: { isGroup?: boolean },
): T[] => {
  const effectiveMode = namesBehavior === 0
    ? (options?.isGroup === true ? 2 : -1)
    : namesBehavior;
  if (effectiveMode !== 1 && effectiveMode !== 2) return messages;
  const charName = (names.char || '').trim();
  const userName = (names.user || '').trim();
  return messages.map((msg) => {
    if (msg.role === 'system') return msg;
    if (typeof msg.id === 'string' && /^(?:jb_|depth_)/.test(msg.id)) return msg;
    const speaker = (msg.name || (msg.role === 'user' ? userName : charName)).trim();
    if (!speaker) return msg;
    if (effectiveMode === 1) {
      const apiSafeName = sanitizeApiSpeakerName(speaker);
      if (apiSafeName) {
        return { ...msg, name: apiSafeName };
      }
      // Wave 65: 纯中文/非 ASCII 角色名无法写入 OpenAI ASCII name 字段时自动回退正文前缀，避免全员坍缩成同名 "speaker"
      const fallbackPrefix = `${speaker}: `;
      if (msg.content.startsWith(fallbackPrefix) || msg.content.startsWith(`${speaker}：`)) {
        return msg;
      }
      return { ...msg, content: `${fallbackPrefix}${msg.content}` };
    }
    const prefix = `${speaker}: `;
    if (msg.content.startsWith(prefix) || msg.content.startsWith(`${speaker}：`)) {
      return msg;
    }
    return { ...msg, content: `${prefix}${msg.content}` };
  });
};

/**
 * 获取当前生效预设的 ST 1.19 引导提示词（续写 / 代我回复 / 群聊引导 / 格式包装器）
 */
export const getActivePresetNudgePrompts = (
  configValue: unknown,
  currentModelId?: string,
): {
  wiFormat?: string;
  scenarioFormat?: string;
  personalityFormat?: string;
  namesBehavior?: -1 | 0 | 1 | 2;
  /** ST 1.19 `squash_system_messages`：合并连续 system 提示词消息为单条 */
  squashSystemMessages?: boolean;
  continueNudgePrompt?: string;
  impersonationPrompt?: string;
  newChatPrompt?: string;
  newGroupChatPrompt?: string;
  newExampleChatPrompt?: string;
  groupNudgePrompt?: string;
} => {
  const normalized = normalizeTavernJailbreakConfig(configValue);
  if (!normalized.enabled) return {};
  const { preset } = resolveActiveTavernJailbreakPreset(normalized, currentModelId);
  if (!preset) return {};
  return {
    wiFormat: preset.wiFormat,
    scenarioFormat: preset.scenarioFormat,
    personalityFormat: preset.personalityFormat,
    namesBehavior: preset.namesBehavior,
    squashSystemMessages: preset.squashSystemMessages,
    continueNudgePrompt: preset.continueNudgePrompt,
    impersonationPrompt: preset.impersonationPrompt,
    newChatPrompt: preset.newChatPrompt,
    newGroupChatPrompt: preset.newGroupChatPrompt,
    newExampleChatPrompt: preset.newExampleChatPrompt,
    groupNudgePrompt: preset.groupNudgePrompt,
  };
};

export const compileTavernJailbreakPayload = <T extends TavernJailbreakMessage>(input: {
  systemPrompt: string;
  messages: T[];
  config: unknown;
  macroContext?: TavernMacroContext;
  currentModelId?: string;
  trigger?: TavernJailbreakTrigger;
  markerSlots?: TavernJailbreakMarkerSlots;
  tailReminder?: string;
  depthEntries?: TavernDepthInjectedMessage[];
  initialVariables?: Record<string, string>;
  /** ST 1.19 角色卡覆盖指令（遵循预设条目 forbidOverrides 与 {{original}} 合并语义） */
  cardOverrides?: {
    systemPrompt?: string;
    postHistoryInstructions?: string;
  };
  /** ST 1.19 全局 `squash_system_messages` 覆盖开关 */
  squashSystemMessages?: boolean;
  pure?: boolean;
  /** ST 1.19 全局 `names_behavior` 覆盖模式 */
  namesBehaviorOverride?: -1 | 0 | 1 | 2;
}): CompiledTavernJailbreakPayload<T> => {
  const baseSystem = String(input.systemPrompt || '').trim();
  const rawInputMessages: Array<T | (TavernJailbreakMessage & { id: string; timestamp: number })> = Array.isArray(input.messages)
    ? [...input.messages]
    : [];
  const tailReminder = typeof input.tailReminder === 'string' ? input.tailReminder.trim() : '';
  const config = ensureNormalizedJailbreakConfig(input.config);
  const { preset, matchedByModel } = resolveActiveTavernJailbreakPreset(config, input.currentModelId);
  const activePreset = config.enabled ? preset : null;
  const effectiveNamesBehavior = input.namesBehaviorOverride !== undefined ? input.namesBehaviorOverride : activePreset?.namesBehavior;
  const shouldSquashSystem = Boolean(input.squashSystemMessages || activePreset?.squashSystemMessages);

  if (!config.enabled || !preset) {
    let baseMessages = injectDepthEntriesIntoMessages(rawInputMessages, input.depthEntries, Date.now());
    if (effectiveNamesBehavior === 0 || effectiveNamesBehavior === 1 || effectiveNamesBehavior === 2) {
      baseMessages = applyNamesBehaviorToMessages(baseMessages, effectiveNamesBehavior, {
        char: input.macroContext?.char,
        user: input.macroContext?.user,
      }, {
        isGroup: input.trigger === 'group',
      });
    }
    if (tailReminder) {
      appendTailReminderToList(baseMessages, tailReminder, Date.now(), true);
    }
    if (shouldSquashSystem) {
      baseMessages = squashConsecutiveSystemMessages(baseMessages);
    }
    return {
      systemPrompt: baseSystem,
      messages: baseMessages,
      appliedEntryCount: 0,
      activePresetName: preset?.name || '',
      matchedByModel: false,
      activePrefillText: '',
      prependPrefillToReply: false,
      stripTags: [],
      stopStrings: [],
      postProcessing: 'none',
      interleavedMode: false,
    };
  }

  // 保留原始对话消息基准数组（未混入外部 @D 条目），确保外部 @D 世界书/作者注释与预设 @D 深度条目均按真实对话轮次计算偏移，互不挤压错位
  const baseMessages = (effectiveNamesBehavior === 0 || effectiveNamesBehavior === 1 || effectiveNamesBehavior === 2)
    ? applyNamesBehaviorToMessages(rawInputMessages, effectiveNamesBehavior, {
        char: input.macroContext?.char,
        user: input.macroContext?.user,
      }, {
        isGroup: input.trigger === 'group',
      })
    : rawInputMessages;

  const activeTrigger: TavernJailbreakTrigger = input.trigger ?? 'normal';
  const matchesTrigger = (entry: TavernJailbreakEntry): boolean => (
    !entry.triggers || entry.triggers.length === 0 || entry.triggers.includes(activeTrigger)
  );

  // 从原始对话历史（注入 @D 世界书/作者注释之前）提取 lastUserMessage / lastCharMessage，防止 @D 条目篡改宏上下文
  const rawConversationMessages = Array.isArray(input.messages) ? input.messages : [];
  let lastUserMessage = '';
  let lastCharMessage = '';
  for (let i = rawConversationMessages.length - 1; i >= 0; i -= 1) {
    const m = rawConversationMessages[i];
    const msgId = String(m.id || '');
    if (msgId.startsWith('jb_') || msgId.startsWith('author_note_')) continue;
    if (!lastUserMessage && m.role === 'user' && m.content.trim()) lastUserMessage = m.content.trim();
    if (!lastCharMessage && m.role === 'assistant' && m.content.trim()) lastCharMessage = m.content.trim();
    if (lastUserMessage && lastCharMessage) break;
  }
  if (!lastUserMessage && input.macroContext?.lastUserMessage) {
    lastUserMessage = input.macroContext.lastUserMessage;
  }
  if (!lastCharMessage && input.macroContext?.lastCharMessage) {
    lastCharMessage = input.macroContext.lastCharMessage;
  }

  const vars = new Map<string, string>(
    Object.entries({
      ...(input.macroContext?.variables || {}),
      ...(input.initialVariables || {}),
    }),
  );
  const currentGlobals = input.macroContext?.globalVariables ?? loadGlobalTavernVariables();
  const sharedGlobalVars = input.pure ? { ...currentGlobals } : currentGlobals;
  let sharedGlobalVarsDirty = false;
  const macroContext: PresetMacroExtraContext = {
    ...(input.macroContext ?? {}),
    // 局部变量统一由 vars 维护，避免某条目 {{deletevar}} 删除变量后在下一条目被 macroContext.variables 复活
    variables: undefined,
    ...(input.pure ? { onVariableChange: undefined } : {}),
    lastUserMessage,
    lastCharMessage,
    globalVariables: sharedGlobalVars,
    onGlobalVariableChange: (k, v) => {
      sharedGlobalVarsDirty = true;
      if (!input.pure) input.macroContext?.onGlobalVariableChange?.(k, v);
    },
  };
  const flushSharedGlobalVars = () => {
    if (!input.pure && sharedGlobalVarsDirty && !input.macroContext?.globalVariables) {
      saveGlobalTavernVariables(sharedGlobalVars);
      sharedGlobalVarsDirty = false;
    }
  };
  const now = Date.now();
  const useInterleaved = preset.entries.some((entry) => Boolean(entry.marker));

  // 仅允许角色卡 system_prompt / post_history_instructions 覆写显式标准槽位（st_main / entry_prefix / st_jailbreak / st_post_history* / entry_post），
  // 严禁回退劫持用户自定义的第一个 before_system 或 @D0 破甲条目，避免角色卡静默抹掉核心破甲指令
  const cardSystemOverride = input.cardOverrides?.systemPrompt?.trim() || '';
  const cardPostHistoryOverride = input.cardOverrides?.postHistoryInstructions?.trim() || '';
  const activeNonMarkerEntries = preset.entries.filter((e) => !e.marker && e.enabled && matchesTrigger(e));
  const mainSlotTargetId = cardSystemOverride
    ? (activeNonMarkerEntries.find((e) => e.id === 'st_main' || e.id === 'entry_prefix')?.id || null)
    : null;
  const postSlotTargetId = cardPostHistoryOverride
    ? (activeNonMarkerEntries.find((e) => e.id === 'st_jailbreak' || e.id.startsWith('st_post_history') || e.id === 'entry_post')?.id || null)
    : null;

  const hasActiveCardOverride = (entry: TavernJailbreakEntry): boolean => (
    entry.forbidOverrides !== true
    && Boolean(
      (mainSlotTargetId && entry.id === mainSlotTargetId && cardSystemOverride)
      || (postSlotTargetId && entry.id === postSlotTargetId && cardPostHistoryOverride),
    )
  );

  const expandEntryWithCardOverride = (entry: TavernJailbreakEntry): string => {
    if (entry.forbidOverrides === true) {
      return expandPresetMacros(entry.content, macroContext, vars);
    }
    if (mainSlotTargetId && entry.id === mainSlotTargetId && cardSystemOverride) {
      const originalExpanded = /\{\{original\}\}/i.test(cardSystemOverride)
        ? expandPresetMacros(entry.content, macroContext, vars)
        : '';
      return expandPresetMacros(cardSystemOverride, { ...macroContext, original: originalExpanded }, vars);
    }
    if (postSlotTargetId && entry.id === postSlotTargetId && cardPostHistoryOverride) {
      const originalExpanded = /\{\{original\}\}/i.test(cardPostHistoryOverride)
        ? expandPresetMacros(entry.content, macroContext, vars)
        : '';
      return expandPresetMacros(cardPostHistoryOverride, { ...macroContext, original: originalExpanded }, vars);
    }
    return expandPresetMacros(entry.content, macroContext, vars);
  };

  if (useInterleaved) {
    const presentMarkers = new Set<TavernJailbreakMarkerId>(
      preset.entries
        .filter((e) => e.enabled && e.marker)
        .map((e) => e.marker as TavernJailbreakMarkerId),
    );
    const hasGranularWb = presentMarkers.has('worldbook_before') || presentMarkers.has('worldbook_after');
    const hasGranularChar = presentMarkers.has('char_description')
      || presentMarkers.has('char_personality')
      || presentMarkers.has('scenario')
      || presentMarkers.has('dialogue_examples');
    const chatHistoryMarkerIdx = preset.entries.findIndex((e) => e.marker === 'chat_history');
    const wrapWb = (rawText: string) => (
      input.markerSlots?.worldbookFormatted
        ? rawText.trim()
        : applyStFormatWrapper(preset.wiFormat, rawText.trim(), macroContext)
    );
    const hasExplicitGranularCharSlots = Boolean(
      input.markerSlots?.char_description?.trim()
      || input.markerSlots?.char_personality?.trim()
      || input.markerSlots?.scenario?.trim()
      || input.markerSlots?.dialogue_examples?.trim(),
    );
    const hasExplicitGranularWbSlots = input.markerSlots?.worldbook_before !== undefined
      || input.markerSlots?.worldbook_after !== undefined;
    const extraWbWrapped = wrapWb(String(input.markerSlots?.worldbook_extra || ''));
    const rawWbAfter = String(
      input.markerSlots?.worldbook_after !== undefined
        ? input.markerSlots.worldbook_after
        : (!hasExplicitGranularWbSlots && !presentMarkers.has('worldbook_before') ? (input.markerSlots?.worldbook || '') : ''),
    );
    const wrappedWbAfter = wrapWb(rawWbAfter);
    const combinedWbAfter = (hasGranularWb && presentMarkers.has('worldbook_after') && extraWbWrapped)
      ? [wrappedWbAfter, extraWbWrapped].filter(Boolean).join('\n\n')
      : wrappedWbAfter;
    const expandGranularSlot = (rawSlot: string): string => {
      const trimmed = rawSlot.trim();
      if (!trimmed) return '';
      return expandPresetMacros(trimmed, macroContext, vars).trim();
    };
    const slotMap: Record<Exclude<TavernJailbreakMarkerId, 'chat_history'>, string> = input.markerSlots
      ? {
          worldbook: wrapWb(String(input.markerSlots.worldbook || '')),
          worldbook_before: wrapWb(String(
            input.markerSlots.worldbook_before !== undefined
              ? input.markerSlots.worldbook_before
              : ((!hasExplicitGranularWbSlots || !presentMarkers.has('worldbook_after')) ? (input.markerSlots.worldbook || '') : ''),
          )),
          worldbook_after: combinedWbAfter,
          char_card: String(input.markerSlots.char_card || '').trim(),
          char_description: hasExplicitGranularCharSlots
            ? expandGranularSlot(String(input.markerSlots.char_description || ''))
            : String(input.markerSlots.char_card || '').trim(),
          char_personality: applyStFormatWrapper(
            preset.personalityFormat,
            expandGranularSlot(String(input.markerSlots.char_personality || '')),
            macroContext,
          ),
          scenario: applyStFormatWrapper(
            preset.scenarioFormat,
            expandGranularSlot(String(input.markerSlots.scenario || '')),
            macroContext,
          ),
          dialogue_examples: expandGranularSlot(String(input.markerSlots.dialogue_examples || '')),
          player_profile: String(input.markerSlots.player_profile || '').trim(),
          memory: String(input.markerSlots.memory || '').trim(),
        }
      : {
          worldbook: '',
          worldbook_before: '',
          worldbook_after: '',
          char_card: baseSystem,
          char_description: baseSystem,
          char_personality: '',
          scenario: '',
          dialogue_examples: '',
          player_profile: '',
          memory: '',
        };
    const unassignedParts: string[] = [];
    for (const slotKey of ['worldbook', 'player_profile', 'memory'] as const) {
      if (slotKey === 'worldbook' && hasGranularWb) {
        // Wave 72: 若 worldbook_after 未启用，确保 EM/AN 世界书与 Data Bank RAG 仍通过未分配系统段送达模型
        if (!presentMarkers.has('worldbook_after') && extraWbWrapped) {
          unassignedParts.push(extraWbWrapped);
        }
        continue;
      }
      if (!presentMarkers.has(slotKey) && slotMap[slotKey]) {
        unassignedParts.push(slotMap[slotKey]);
      }
    }
    if (input.markerSlots?.extra_system?.trim()) {
      unassignedParts.push(input.markerSlots.extra_system.trim());
    }

    const inChatBuckets = new Map<number, Array<{ order: number; seq: number; msg: TavernJailbreakMessage & { id: string; timestamp: number } }>>();
    const seedExternalDepthEntries = () => {
      if (!input.depthEntries || input.depthEntries.length === 0) return;
      input.depthEntries.forEach((entry, seq) => {
        if (!entry.content.trim()) return;
        const depth = Math.min(20, Math.max(0, Math.round(entry.depth)));
        const targetIndex = resolveDepthTargetIndex(baseMessages, depth, entry.id, entry.order);
        const bucket = inChatBuckets.get(targetIndex) ?? [];
        bucket.push({
          order: entry.order,
          seq: seq - 10_000,
          msg: { id: `jb_ic_${entry.id}_${now}`, role: entry.role, content: entry.content, timestamp: now },
        });
        inChatBuckets.set(targetIndex, bucket);
      });
    };
    seedExternalDepthEntries();
    const prefillMsgs: Array<TavernJailbreakMessage & { id: string; timestamp: number }> = [];
    const sequence: Array<
      | { kind: 'marker'; marker: TavernJailbreakMarkerId; index: number; cacheBreakpoint?: boolean }
      | { kind: 'msg'; msg: TavernJailbreakMessage & { id: string; timestamp: number } }
    > = [];
    let appliedEntryCount = 0;

    preset.entries.forEach((entry, index) => {
      if (!entry.enabled) return;
      if (entry.marker) {
        sequence.push({ kind: 'marker', marker: entry.marker, index, ...(entry.cacheBreakpoint ? { cacheBreakpoint: true } : {}) });
        return;
      }
      if (!matchesTrigger(entry) || (!entry.content.trim() && !hasActiveCardOverride(entry))) return;
      const expanded = expandEntryWithCardOverride(entry);
      if (!expanded) return;
      appliedEntryCount += 1;

      if (entry.position === 'prefill') {
        prefillMsgs.push({ id: `jb_pf_${index}_${now}`, role: 'assistant', content: expanded, timestamp: now + index + 1 });
      } else if (
        entry.position === 'in_chat'
        && (
          entry.injectionPosition === 1
          || (entry.injectionPosition !== 0 && (boundedDepth(entry.depth, 0) > 0 || chatHistoryMarkerIdx < 0 || index < chatHistoryMarkerIdx))
        )
      ) {
        const targetIndex = resolveDepthTargetIndex(baseMessages, boundedDepth(entry.depth, 0));
        const bucket = inChatBuckets.get(targetIndex) ?? [];
        bucket.push({
          order: boundedOrder(entry.order, 100),
          seq: index,
          msg: { id: `jb_ic_${index}_${now}`, role: entry.role, content: expanded, ...(entry.cacheBreakpoint ? { cacheControl: true } : {}), timestamp: now },
        });
        inChatBuckets.set(targetIndex, bucket);
      } else {
        sequence.push({
          kind: 'msg',
          msg: { id: `jb_il_${index}_${now}`, role: entry.role, content: expanded, ...(entry.cacheBreakpoint ? { cacheControl: true } : {}), timestamp: now },
        });
      }
    });

    const orderedMessages: Array<T | (TavernJailbreakMessage & { id: string; timestamp: number })> = [];
    const emitChatHistory = () => {
      for (let i = 0; i <= baseMessages.length; i += 1) {
        const bucket = inChatBuckets.get(i);
        if (bucket) {
          bucket
            .slice()
            .sort((a, b) => (a.order !== b.order ? a.order - b.order : a.seq - b.seq))
            .forEach((item) => orderedMessages.push(item.msg));
        }
        if (i < baseMessages.length) orderedMessages.push(baseMessages[i]);
      }
    };

    let charCardEmitted = false;
    let chatHistoryEmitted = false;
    let unassignedEmitted = false;
    const granularCharAnchor = hasGranularChar
      ? (['dialogue_examples', 'scenario', 'char_personality', 'char_description'] as const).find((m) => presentMarkers.has(m))
      : undefined;
    if (!presentMarkers.has('char_card') && !hasGranularChar) {
      const fallbackCard = [slotMap.char_card, ...unassignedParts].filter(Boolean).join('\n\n');
      if (fallbackCard) {
        orderedMessages.push({
          id: `jb_mk_char_card_fb_${now}`,
          role: 'system',
          content: fallbackCard,
          timestamp: now,
        });
      }
      charCardEmitted = true;
      unassignedEmitted = true;
    }

    for (const item of sequence) {
      if (item.kind === 'msg') {
        orderedMessages.push(item.msg);
      } else if (item.marker === 'chat_history') {
        if (!unassignedEmitted && unassignedParts.length > 0) {
          orderedMessages.push({
            id: `jb_mk_unassigned_${now}`,
            role: 'system',
            content: unassignedParts.join('\n\n'),
            timestamp: now,
          });
          unassignedEmitted = true;
        }
        emitChatHistory();
        chatHistoryEmitted = true;
      } else if (item.marker === 'char_card') {
        const text = [slotMap.char_card, ...(!unassignedEmitted ? unassignedParts : [])].filter(Boolean).join('\n\n');
        if (text) {
          orderedMessages.push({
            id: `jb_mk_char_card_${item.index}_${now}`,
            role: 'system',
            content: text,
            ...(item.cacheBreakpoint ? { cacheControl: true } : {}),
            timestamp: now,
          });
        }
        charCardEmitted = true;
        unassignedEmitted = true;
      } else {
        const appendUnassigned = !unassignedEmitted && granularCharAnchor === item.marker;
        const text = [slotMap[item.marker], ...(appendUnassigned ? unassignedParts : [])].filter(Boolean).join('\n\n');
        if (appendUnassigned) {
          unassignedEmitted = true;
          charCardEmitted = true;
        }
        if (text) {
          orderedMessages.push({
            id: `jb_mk_${item.marker}_${item.index}_${now}`,
            role: 'system',
            content: text,
            ...(item.cacheBreakpoint ? { cacheControl: true } : {}),
            timestamp: now,
          });
        }
      }
    }

    // 若 char_card 槽位存在但被用户关闭，仍保留未分配的世界书/人设/记忆及 runtime 附加系统说明（如沉浸剧情格式、硬件通知）
    if (!charCardEmitted && unassignedParts.length > 0) {
      orderedMessages.unshift({
        id: `jb_mk_extra_sys_${now}`,
        role: 'system',
        content: unassignedParts.join('\n\n'),
        timestamp: now,
      });
    }
    if (!chatHistoryEmitted && !presentMarkers.has('chat_history')) {
      emitChatHistory();
    }

    if (tailReminder) {
      appendTailReminderToList(orderedMessages, tailReminder, now, preset.postProcessing === 'none');
    }

    const activePrefillText = prefillMsgs.map((m) => m.content).join('\n\n');
    if (prefillMsgs.length > 0) {
      orderedMessages.push(...prefillMsgs);
    }

    let initialSystem = '';
    const workingMessages = [...orderedMessages];
    if (preset.postProcessing === 'none' && workingMessages.length > 0 && workingMessages[0].role === 'system') {
      let leadingCount = 0;
      let leadingHasCache = false;
      while (leadingCount < workingMessages.length && workingMessages[leadingCount].role === 'system') {
        if (workingMessages[leadingCount].cacheControl === true) leadingHasCache = true;
        leadingCount += 1;
      }
      if (!leadingHasCache) {
        if (shouldSquashSystem) {
          const leadingSys: string[] = [];
          while (workingMessages.length > 0 && workingMessages[0].role === 'system') {
            const first = workingMessages.shift()!;
            if (first.content.trim()) leadingSys.push(first.content.trim());
          }
          initialSystem = leadingSys.join('\n\n');
        } else {
          initialSystem = workingMessages.shift()!.content;
        }
      }
    }

    const processed = applyPromptPostProcessing(
      initialSystem,
      workingMessages,
      preset.postProcessing,
      prefillMsgs.length,
    );

    const finalStopStrings = expandStopStrings(preset.stopStrings, macroContext, vars);
    flushSharedGlobalVars();
    return {
      systemPrompt: processed.systemPrompt,
      messages: shouldSquashSystem ? squashConsecutiveSystemMessages(processed.messages) : processed.messages,
      appliedEntryCount,
      activePresetName: preset.name,
      matchedByModel,
      activePrefillText,
      prependPrefillToReply: preset.prependPrefillToReply,
      stripTags: preset.stripTags,
      stopStrings: finalStopStrings,
      postProcessing: preset.postProcessing,
      interleavedMode: true,
    };
  }

  // 标准四区模式（向后兼容不含 Marker 的预设）
  const beforeSystemSys: Array<{ content: string; cacheControl?: boolean }> = [];
  const beforeSystemMsgs: Array<TavernJailbreakMessage & { id: string; timestamp: number }> = [];
  const afterSystemSys: Array<{ content: string; cacheControl?: boolean }> = [];
  const afterSystemMsgs: Array<TavernJailbreakMessage & { id: string; timestamp: number }> = [];
  const inChatBuckets = new Map<number, Array<{ order: number; seq: number; msg: TavernJailbreakMessage & { id: string; timestamp: number } }>>();
  if (input.depthEntries && input.depthEntries.length > 0) {
    input.depthEntries.forEach((entry, seq) => {
      if (!entry.content.trim()) return;
      const depth = Math.min(20, Math.max(0, Math.round(entry.depth)));
      const targetIndex = resolveDepthTargetIndex(baseMessages, depth, entry.id, entry.order);
      const bucket = inChatBuckets.get(targetIndex) ?? [];
      bucket.push({
        order: entry.order,
        seq: seq - 10_000,
        msg: { id: `jb_ic_${entry.id}_${now}`, role: entry.role, content: entry.content, timestamp: now },
      });
      inChatBuckets.set(targetIndex, bucket);
    });
  }
  const prefillMsgs: Array<TavernJailbreakMessage & { id: string; timestamp: number }> = [];

  let appliedEntryCount = 0;

  preset.entries.forEach((entry, index) => {
    if (!entry.enabled || entry.marker || !matchesTrigger(entry) || (!entry.content.trim() && !hasActiveCardOverride(entry))) return;
    const expanded = expandEntryWithCardOverride(entry);
    if (!expanded) return;
    appliedEntryCount += 1;

    if (entry.position === 'before_system') {
      if (entry.role === 'system') {
        beforeSystemSys.push({ content: expanded, ...(entry.cacheBreakpoint ? { cacheControl: true } : {}) });
      } else {
        beforeSystemMsgs.push({ id: `jb_bs_${index}_${now}`, role: entry.role, content: expanded, ...(entry.cacheBreakpoint ? { cacheControl: true } : {}), timestamp: now });
      }
    } else if (entry.position === 'after_system') {
      if (entry.role === 'system' && preset.postProcessing !== 'none') {
        afterSystemSys.push({ content: expanded, ...(entry.cacheBreakpoint ? { cacheControl: true } : {}) });
      } else {
        afterSystemMsgs.push({ id: `jb_as_${index}_${now}`, role: entry.role, content: expanded, ...(entry.cacheBreakpoint ? { cacheControl: true } : {}), timestamp: now });
      }
    } else if (entry.position === 'in_chat') {
      const targetIndex = resolveDepthTargetIndex(baseMessages, boundedDepth(entry.depth, 0));
      const bucket = inChatBuckets.get(targetIndex) ?? [];
      bucket.push({
        order: boundedOrder(entry.order, 100),
        seq: index,
        msg: { id: `jb_ic_${index}_${now}`, role: entry.role, content: expanded, ...(entry.cacheBreakpoint ? { cacheControl: true } : {}), timestamp: now },
      });
      inChatBuckets.set(targetIndex, bucket);
    } else if (entry.position === 'prefill') {
      prefillMsgs.push({ id: `jb_pf_${index}_${now}`, role: 'assistant', content: expanded, timestamp: now + index + 1 });
    }
  });

  const hasStdSystemCacheBreakpoint = beforeSystemSys.some((s) => s.cacheControl) || afterSystemSys.some((s) => s.cacheControl);
  const stdLeadingSysMsgs: Array<TavernJailbreakMessage & { id: string; timestamp: number }> = [];
  let combinedSystem = '';
  if (hasStdSystemCacheBreakpoint && preset.postProcessing !== 'single_user') {
    const seqParts: Array<{ content: string; cacheControl?: boolean }> = [
      ...beforeSystemSys,
      ...(baseSystem ? [{ content: baseSystem }] : []),
      ...afterSystemSys,
    ];
    seqParts.forEach((part, idx) => {
      if (!part.content.trim()) return;
      stdLeadingSysMsgs.push({
        id: `jb_std_sys_${idx}_${now}`,
        role: 'system',
        content: part.content,
        ...(part.cacheControl ? { cacheControl: true } : {}),
        timestamp: now,
      });
    });
  } else {
    combinedSystem = [
      ...beforeSystemSys.map((s) => s.content),
      baseSystem,
      ...afterSystemSys.map((s) => s.content),
    ].filter(Boolean).join('\n\n');
  }

  const assembled: Array<T | (TavernJailbreakMessage & { id: string; timestamp: number })> = [
    ...stdLeadingSysMsgs,
    ...beforeSystemMsgs,
    ...afterSystemMsgs,
  ];

  for (let i = 0; i <= baseMessages.length; i += 1) {
    const bucket = inChatBuckets.get(i);
    if (bucket) {
      bucket
        .slice()
        .sort((a, b) => (a.order !== b.order ? a.order - b.order : a.seq - b.seq))
        .forEach((item) => assembled.push(item.msg));
    }
    if (i < baseMessages.length) assembled.push(baseMessages[i]);
  }

  if (tailReminder) {
    appendTailReminderToList(assembled, tailReminder, now, preset.postProcessing === 'none');
  }

  const activePrefillText = prefillMsgs.map((m) => m.content).join('\n\n');
  if (prefillMsgs.length > 0) {
    assembled.push(...prefillMsgs);
  }

  const processed = applyPromptPostProcessing(
    combinedSystem,
    assembled,
    preset.postProcessing,
    prefillMsgs.length,
  );

  const finalStopStrings = expandStopStrings(preset.stopStrings, macroContext, vars);
  flushSharedGlobalVars();
  return {
    systemPrompt: processed.systemPrompt,
    messages: shouldSquashSystem ? squashConsecutiveSystemMessages(processed.messages) : processed.messages,
    appliedEntryCount,
    activePresetName: preset.name,
    matchedByModel,
    activePrefillText,
    prependPrefillToReply: preset.prependPrefillToReply,
    stripTags: preset.stripTags,
    stopStrings: finalStopStrings,
    postProcessing: preset.postProcessing,
    interleavedMode: false,
  };
};

/**
 * 若用户开启了「将预填文本拼回回复开头」，在模型未重复输出该前缀且预填不是未闭合思考标签时自动拼接。
 */
export const stitchTavernJailbreakPrefill = (
  reply: string,
  prefillText: string,
  shouldPrepend: boolean,
  stripTags: string[] = [],
): string => {
  const cleanReply = String(reply || '');
  const cleanPrefill = String(prefillText || '').trim();
  // 若正文尚为空（例如仍在流式输出被隐藏的思考段，或清洗后无可见正文），绝不提前拼出孤立前缀
  if (!shouldPrepend || !cleanPrefill || !cleanReply.trim()) return cleanReply;
  // 若预填打开了思考/隐藏 XML 标签（如 `<thinking>`），绝不把标签原样拼回正文
  if (findUnclosedPrefillTag(cleanPrefill, stripTags)) return cleanReply;
  // 若预填内包含已闭合的思考/自定义隐藏标签（如 `<thinking>...</thinking>\n「`），剥离隐藏段后只拼回可见前缀
  const visiblePrefill = stripCustomHiddenTags(cleanPrefill, stripTags, false).trim();
  if (!visiblePrefill) return cleanReply;
  if (cleanReply.trimStart().startsWith(visiblePrefill)) return cleanReply;
  return `${visiblePrefill}${cleanReply}`;
};

/**
 * 统一处理模型返回文本（流式或最终成文）：
 * 1. 自动清理预设指定的隐藏标签与由 Prefill 打开的思考块
 * 2. 若启用了预填回拼且非隐藏标签，自动衔接预填文本
 */
export const processReplyWithJailbreakPreset = (
  rawReply: string,
  compiled: Pick<CompiledTavernJailbreakPayload, 'activePrefillText' | 'prependPrefillToReply' | 'stripTags'>,
  isStreaming = false,
): string => {
  const cleaned = stripCustomHiddenTags(
    rawReply,
    compiled.stripTags,
    isStreaming,
    compiled.activePrefillText,
  );
  return stitchTavernJailbreakPrefill(
    cleaned,
    compiled.activePrefillText,
    compiled.prependPrefillToReply,
    compiled.stripTags,
  );
};

/**
 * 构建可视化「最终请求消息结构预览」，方便用户核对给不同模型发送的精确角色序列与位置。
 */
export const buildTavernJailbreakPreview = (
  config: unknown,
  macroContext: TavernMacroContext = { char: 'Ren', user: '旅人' },
  currentModelId?: string,
  trigger: TavernJailbreakTrigger = 'normal',
): TavernJailbreakPreviewItem[] => {
  const sampleHistory: TavernJailbreakMessage[] = [
    { id: 'preview_a1', role: 'assistant', content: '（示例：角色开场白 / 历史回复）' },
    { id: 'preview_u1', role: 'user', content: '（示例：你的最新一条发言）' },
  ];
  const compiled = compileTavernJailbreakPayload({
    systemPrompt: '（角色卡设定、记忆、世界书等系统提示词）',
    messages: sampleHistory,
    config,
    macroContext,
    currentModelId,
    trigger,
    pure: true,
    markerSlots: {
      worldbook: '（示例：已触发的角色卡 / 共享世界书条目）',
      char_card: '（示例：角色卡人设、性格与场景设定）',
      player_profile: '（示例：玩家身份与称呼设定）',
      memory: '（示例：长期记忆摘要与日记片段）',
    },
  });
  const items: TavernJailbreakPreviewItem[] = [];
  if (compiled.systemPrompt.trim()) {
    items.push({
      role: 'system',
      source: '顶部 System Prompt',
      content: compiled.systemPrompt,
      chars: compiled.systemPrompt.length,
    });
  }
  compiled.messages.forEach((msg, index) => {
    const id = msg.id || '';
    const source = id.startsWith('jb_pf_')
      ? '末尾预填 (Prefill)'
      : id.startsWith('jb_ic_')
        ? '聊天内深度注入'
        : id.startsWith('jb_mk_worldbook_')
          ? '📌 世界书槽位'
          : id.startsWith('jb_mk_char_card_')
            ? '📌 角色卡槽位'
            : id.startsWith('jb_mk_player_profile_')
              ? '📌 玩家身份槽位'
              : id.startsWith('jb_mk_memory_')
                ? '📌 长期记忆槽位'
                : id.startsWith('jb_il_')
                  ? '混排自定义条目'
                  : id.startsWith('jb_bs_') || id.startsWith('jb_as_')
                    ? '系统区条目'
                    : id.startsWith('jb_strict_')
                      ? '严格模式起始占位'
                      : id.startsWith('jb_single_user_')
                        ? '单 User 压扁体'
                        : `示例消息 #${index + 1}`;
    items.push({
      role: msg.role,
      source,
      content: msg.content,
      chars: msg.content.length,
    });
  });
  return items;
};

// ─── 兼容旧版辅助函数 ──────────────────────────────────────────────────────────

export const applyTavernJailbreakToSystemPrompt = (
  systemPrompt: string,
  value: unknown,
  macroContext: TavernMacroContext = {},
): string => compileTavernJailbreakPayload({
  systemPrompt,
  messages: [],
  config: value,
  macroContext,
}).systemPrompt;

export const applyTavernJailbreakToMessages = <T extends TavernJailbreakMessage>(
  messages: T[],
  value: unknown,
  macroContext: TavernMacroContext = {},
): Array<T | (TavernJailbreakMessage & { id: string; timestamp: number })> => compileTavernJailbreakPayload({
  systemPrompt: '',
  messages,
  config: value,
  macroContext,
}).messages;

// ─── SillyTavern / RisuAI / 原生 JSON 导入导出 ─────────────────────────────────

const SILLYTAVERN_MARKER_MAP: Record<string, TavernJailbreakMarkerId> = {
  worldInfoBefore: 'worldbook',
  worldInfoAfter: 'worldbook',
  personaDescription: 'player_profile',
  charDescription: 'char_card',
  charPersonality: 'char_card',
  scenario: 'char_card',
  dialogueExamples: 'char_card',
  memory: 'memory',
  chatHistory: 'chat_history',
};

const parseSillyTavernPreset = (
  obj: Record<string, unknown>,
  fallbackName: string,
): { preset: TavernJailbreakPreset; skippedMarkers: number } => {
  const rawPrompts = Array.isArray(obj.prompts) ? obj.prompts : [];
  const promptMap = new Map<string, Record<string, unknown>>();
  for (const item of rawPrompts) {
    if (item && typeof item === 'object' && !Array.isArray(item)) {
      const rec = item as Record<string, unknown>;
      const id = typeof rec.identifier === 'string' ? rec.identifier : '';
      if (id) promptMap.set(id, rec);
    }
  }

  let orderedRefs: Array<{ identifier: string; enabled: boolean }> = [];
  if (Array.isArray(obj.prompt_order) && obj.prompt_order.length > 0) {
    const groups = obj.prompt_order.filter(
      (g): g is Record<string, unknown> => Boolean(
        g && typeof g === 'object' && Array.isArray((g as any).order) && (g as any).order.length > 0,
      ),
    );
    // 对齐 SillyTavern PromptManager 规范：100001 是当前预设主顺序，100000 仅作旧版回退，最后回退最长分组
    const chosen = groups.find((g) => Number(g.character_id) === 100001)
      ?? groups.find((g) => Number(g.character_id) === 100000)
      ?? groups.reduce<Record<string, unknown> | undefined>((best, cur) => {
        const bestLen = Array.isArray(best?.order) ? (best.order as unknown[]).length : -1;
        const curLen = Array.isArray(cur.order) ? (cur.order as unknown[]).length : 0;
        return curLen >= bestLen ? cur : best;
      }, undefined);
    if (chosen && Array.isArray(chosen.order)) {
      orderedRefs = chosen.order
        .filter((o): o is Record<string, unknown> => Boolean(o && typeof o === 'object' && typeof (o as any).identifier === 'string'))
        .map((o) => ({ identifier: String(o.identifier), enabled: o.enabled !== false }));
    }
  }
  if (orderedRefs.length === 0) {
    const ST_UTILITY_ONLY_IDS = new Set(['impersonation', 'quietPrompt', 'groupNudge', 'continueNudge']);
    orderedRefs = rawPrompts
      .filter((p): p is Record<string, unknown> => Boolean(
        p && typeof p === 'object' && typeof (p as any).identifier === 'string' && !ST_UTILITY_ONLY_IDS.has(String((p as any).identifier)),
      ))
      .map((p) => ({ identifier: String(p.identifier), enabled: p.enabled !== false }));
  }

  let phase: 'before_char' | 'after_char' | 'after_history' = 'before_char';
  let skippedMarkers = 0;
  const insertedMarkers = new Map<TavernJailbreakMarkerId, number>();
  const entries: TavernJailbreakEntry[] = [];

  const explicitInChatIndices = new Set<number>();

  const GRANULAR_CHAR_MAP: Record<string, TavernJailbreakMarkerId> = {
    charDescription: 'char_description',
    charPersonality: 'char_personality',
    scenario: 'scenario',
    dialogueExamples: 'dialogue_examples',
  };
  const enabledWbIds = new Set(
    orderedRefs
      .filter((r) => r.enabled && (r.identifier === 'worldInfoBefore' || r.identifier === 'worldInfoAfter') && promptMap.has(r.identifier))
      .map((r) => r.identifier),
  );
  const preserveGranularWb = enabledWbIds.has('worldInfoBefore') && enabledWbIds.has('worldInfoAfter');

  const enabledCharIndices: number[] = [];
  orderedRefs.forEach((r, idx) => {
    if (r.enabled && GRANULAR_CHAR_MAP[r.identifier] && promptMap.has(r.identifier)) {
      enabledCharIndices.push(idx);
    }
  });
  let preserveGranularChar = false;
  if (enabledCharIndices.length >= 2) {
    const firstIdx = enabledCharIndices[0];
    const lastIdx = enabledCharIndices[enabledCharIndices.length - 1];
    for (let k = firstIdx + 1; k < lastIdx; k += 1) {
      const mid = orderedRefs[k];
      const midRaw = promptMap.get(mid.identifier);
      if (mid.enabled && midRaw && !SILLYTAVERN_MARKER_MAP[mid.identifier] && midRaw.marker !== true && typeof midRaw.content === 'string' && midRaw.content.trim()) {
        preserveGranularChar = true;
        break;
      }
    }
  }

  for (const ref of orderedRefs) {
    const raw = promptMap.get(ref.identifier);
    if (!raw) continue;

    let mappedMarker: TavernJailbreakMarkerId | undefined = SILLYTAVERN_MARKER_MAP[ref.identifier];
    if (preserveGranularWb && ref.identifier === 'worldInfoBefore') mappedMarker = 'worldbook_before';
    else if (preserveGranularWb && ref.identifier === 'worldInfoAfter') mappedMarker = 'worldbook_after';
    else if (preserveGranularChar && GRANULAR_CHAR_MAP[ref.identifier]) mappedMarker = GRANULAR_CHAR_MAP[ref.identifier];
    if (mappedMarker) {
      if (mappedMarker === 'chat_history') {
        phase = 'after_history';
      } else if (phase === 'before_char') {
        phase = 'after_char';
      }
      const markerHasCacheBp = raw.cache_breakpoint === true || raw.cache_control === true;
      const existingIdx = insertedMarkers.get(mappedMarker);
      if (existingIdx === undefined) {
        if (entries.length < TAVERN_JAILBREAK_MAX_ENTRIES) {
          insertedMarkers.set(mappedMarker, entries.length);
          const markerEntry = createMarkerTavernJailbreakEntry(mappedMarker, ref.enabled);
          if (markerHasCacheBp) markerEntry.cacheBreakpoint = true;
          entries.push(markerEntry);
        }
      } else if (!entries[existingIdx].enabled && ref.enabled) {
        // 原槽位处于禁用状态（如 worldInfoBefore 禁用而 worldInfoAfter 启用），将槽位移动到实际启用的位置
        entries.splice(existingIdx, 1);
        for (const [k, v] of insertedMarkers.entries()) {
          if (v > existingIdx) insertedMarkers.set(k, v - 1);
        }
        insertedMarkers.set(mappedMarker, entries.length);
        const markerEntry = createMarkerTavernJailbreakEntry(mappedMarker, true);
        if (markerHasCacheBp) markerEntry.cacheBreakpoint = true;
        entries.push(markerEntry);
        skippedMarkers += 1;
      } else {
        skippedMarkers += 1;
      }
      continue;
    }

    if (raw.marker === true) {
      skippedMarkers += 1;
      continue;
    }

    const content = typeof raw.content === 'string' ? raw.content : '';
    const cleanRefIdentifier = String(ref.identifier || '').trim().replace(/^st_+/i, '');
    const isCanonicalOverrideSlot = (cleanRefIdentifier === 'main' || cleanRefIdentifier === 'jailbreak') && raw.forbid_overrides !== true;
    // Wave 72: 保留空的 main/jailbreak 标准覆盖槽，确保角色卡 system_prompt / post_history_instructions 可按 ST 规则填入该槽位
    if (!content.trim() && !isCanonicalOverrideSlot) continue;
    if (entries.length >= TAVERN_JAILBREAK_MAX_ENTRIES) break;

    const role = sanitizeRole(raw.role, 'system');
    const isInChat = Number(raw.injection_position) === 1;
    let position: TavernJailbreakPosition;
    let depth = 0;
    if (isInChat) {
      position = 'in_chat';
      depth = boundedDepth(raw.injection_depth, 0);
    } else if (phase === 'before_char') {
      position = 'before_system';
    } else if (phase === 'after_char') {
      position = 'after_system';
    } else {
      position = 'in_chat';
      depth = 0;
    }

    const rawTriggerList = Array.isArray(raw.injection_trigger) ? raw.injection_trigger : [];
    const hasRawTriggerFilter = rawTriggerList.length > 0;
    const knownTriggers = new Set(['normal', 'continue', 'regenerate', 'swipe', 'group', 'impersonate', 'quiet']);
    const hasRecognizedTrigger = hasRawTriggerFilter && rawTriggerList.some(
      (item: unknown) => knownTriggers.has(String(item || '').trim().toLowerCase()),
    );
    const mappedTriggers = sanitizeTriggers(raw.injection_trigger);
    // 仅当原条目声明了完全无法识别的触发器列表时默认停用，全部 6 种触发器均有效时保留启用
    const effectiveEnabled = hasRawTriggerFilter && !hasRecognizedTrigger ? false : ref.enabled;

    const entryIdx = entries.length;
    if (isInChat) explicitInChatIndices.add(entryIdx);
    entries.push(createEmptyTavernJailbreakEntry({
      id: `st_${sanitizeId(cleanRefIdentifier || ref.identifier, String(entries.length + 1))}`,
      name: sanitizeName(raw.name, ref.identifier || `条目 ${entries.length + 1}`),
      enabled: effectiveEnabled,
      role,
      position,
      depth,
      ...(position === 'in_chat' ? { injectionPosition: isInChat ? 1 : 0 } : {}),
      order: boundedOrder(raw.injection_order, 100),
      triggers: mappedTriggers,
      forbidOverrides: raw.forbid_overrides === true,
      cacheBreakpoint: raw.cache_breakpoint === true || Boolean(raw.cache_control),
      content,
    }));
  }

  // 若最后一个位于末尾（跳过所有显式 injection_position=1 的 @D 聊天内插条目）且角色为 assistant 的非槽位条目是预填，提升为 prefill 位置确保始终位于最末
  let lastTailActualIdx = -1;
  for (let i = entries.length - 1; i >= 0; i -= 1) {
    const e = entries[i];
    if (e.marker || !e.enabled) continue;
    if (explicitInChatIndices.has(i) || (e.position === 'in_chat' && e.depth > 0)) continue;
    lastTailActualIdx = i;
    break;
  }
  if (lastTailActualIdx >= 0) {
    const candidate = entries[lastTailActualIdx];
    if (candidate.position === 'in_chat' && candidate.depth === 0 && candidate.role === 'assistant') {
      entries[lastTailActualIdx] = { ...candidate, position: 'prefill', depth: 0 };
    }
  }

  let postProcessing: TavernJailbreakPostProcessing = 'merge';
  const rawPostProc = typeof obj.prompt_post_processing === 'string' ? obj.prompt_post_processing.trim().toLowerCase() : '';
  if (rawPostProc) {
    postProcessing = sanitizePostProcessing(rawPostProc);
  } else if (obj.squash_system_messages === true) {
    postProcessing = 'merge';
  }

  if (
    typeof obj.post_history_instructions === 'string'
    && obj.post_history_instructions.trim()
    && entries.length < TAVERN_JAILBREAK_MAX_ENTRIES
    && !entries.some((e) => e.content.trim() === String(obj.post_history_instructions).trim())
  ) {
    entries.push(createEmptyTavernJailbreakEntry({
      id: `st_post_history_${entries.length + 1}`,
      name: '后置指令 (Post-History)',
      enabled: true,
      role: 'system',
      position: 'in_chat',
      depth: 0,
      order: 100,
      content: obj.post_history_instructions.trim(),
    }));
  }

  const importedSamplers = sanitizeImportedSamplers(obj);
  const stopStrings = sanitizeStopStrings(obj.custom_stopping_strings ?? obj.stopping_strings);
  const meta = (obj.phantouch_meta && typeof obj.phantouch_meta === 'object' && !Array.isArray(obj.phantouch_meta))
    ? (obj.phantouch_meta as Record<string, unknown>)
    : null;
  const fallbackModelHint = typeof obj.model === 'string' && obj.model.trim()
    ? obj.model.trim().slice(0, 64)
    : 'SillyTavern 导入';

  const presetRegexScripts = importStRegexScripts(
    (obj.extensions && typeof obj.extensions === 'object' ? (obj.extensions as Record<string, unknown>).regex_scripts : undefined)
    ?? obj.regex_scripts,
  );
  const optStr = (v: unknown, maxLen: number): string | undefined => (
    typeof v === 'string' && v.trim() ? v.slice(0, maxLen) : undefined
  );
  const wiFormat = optStr(obj.wi_format, 500);
  const scenarioFormat = optStr(obj.scenario_format, 500);
  const personalityFormat = optStr(obj.personality_format, 500);
  const rawNamesBehavior = Number(obj.names_behavior);
  const namesBehavior: TavernJailbreakPreset['namesBehavior'] = (
    rawNamesBehavior === -1 || rawNamesBehavior === 0 || rawNamesBehavior === 1 || rawNamesBehavior === 2
      ? rawNamesBehavior
      : undefined
  );
  const continueNudgePrompt = optStr(obj.continue_nudge_prompt, 4_000);
  const impersonationPrompt = optStr(obj.impersonation_prompt ?? obj.assistant_impersonation, 4_000);
  const newChatPrompt = optStr(obj.new_chat_prompt, 2_000);
  const newGroupChatPrompt = optStr(obj.new_group_chat_prompt, 2_000);
  const newExampleChatPrompt = optStr(obj.new_example_chat_prompt, 1_000);
  const groupNudgePrompt = optStr(obj.group_nudge_prompt, 2_000);

  // Wave 72: 支持 ST Chat Completion 预设顶层 assistant_prefill（常见于 Claude 预填破甲包）
  const topAssistantPrefill = optStr(obj.assistant_prefill, 4_000);
  if (
    topAssistantPrefill
    && entries.length < TAVERN_JAILBREAK_MAX_ENTRIES
    && !entries.some((e) => e.position === 'prefill' && e.enabled && e.content.trim())
  ) {
    entries.push(createEmptyTavernJailbreakEntry({
      id: `st_assistant_prefill_${entries.length + 1}`,
      name: '顶层回复预填 (Assistant Prefill)',
      enabled: true,
      role: 'assistant',
      position: 'prefill',
      depth: 0,
      order: 100,
      content: topAssistantPrefill,
    }));
  }

  const preset: TavernJailbreakPreset = {
    id: `jb_st_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    name: sanitizeName(obj.name, fallbackName || 'SillyTavern 预设'),
    modelHint: typeof meta?.modelHint === 'string' && meta.modelHint.trim()
      ? meta.modelHint.trim().slice(0, 64)
      : fallbackModelHint,
    modelMatch: typeof meta?.modelMatch === 'string' ? meta.modelMatch.trim().slice(0, 200) : '',
    postProcessing,
    prependPrefillToReply: meta?.prependPrefillToReply === true,
    stripTags: sanitizeStripTags(meta?.stripTags),
    stopStrings,
    ...(importedSamplers ? { importedSamplers } : {}),
    ...(presetRegexScripts.length > 0 ? { regexScripts: presetRegexScripts } : {}),
    ...(wiFormat ? { wiFormat } : {}),
    ...(scenarioFormat ? { scenarioFormat } : {}),
    ...(personalityFormat ? { personalityFormat } : {}),
    ...(namesBehavior !== undefined ? { namesBehavior } : {}),
    ...(obj.squash_system_messages === true || obj.squashSystemMessages === true ? { squashSystemMessages: true } : {}),
    ...(continueNudgePrompt ? { continueNudgePrompt } : {}),
    ...(impersonationPrompt ? { impersonationPrompt } : {}),
    ...(newChatPrompt ? { newChatPrompt } : {}),
    ...(newGroupChatPrompt ? { newGroupChatPrompt } : {}),
    ...(newExampleChatPrompt ? { newExampleChatPrompt } : {}),
    ...(groupNudgePrompt ? { groupNudgePrompt } : {}),
    entries: entries.length > 0 ? entries : createStarterEntries(),
    updatedAt: Date.now(),
  };
  return { preset, skippedMarkers };
};

const RISU_MARKER_MAP: Record<string, TavernJailbreakMarkerId> = {
  lorebook: 'worldbook',
  description: 'char_card',
  persona: 'player_profile',
  memory: 'memory',
  chat: 'chat_history',
};

const parseRisuPreset = (
  obj: Record<string, unknown>,
  fallbackName: string,
): TavernJailbreakPreset => {
  const rawList = Array.isArray(obj.promptTemplate) ? obj.promptTemplate : [];
  let seenChat = false;
  const seenMarkers = new Set<TavernJailbreakMarkerId>();
  const entries: TavernJailbreakEntry[] = [];
  for (const item of rawList) {
    if (!item || typeof item !== 'object' || Array.isArray(item)) continue;
    const rec = item as Record<string, unknown>;
    const type = String(rec.type || '');
    const mappedMarker = RISU_MARKER_MAP[type];
    if (mappedMarker) {
      if (mappedMarker === 'chat_history') seenChat = true;
      if (!seenMarkers.has(mappedMarker) && entries.length < TAVERN_JAILBREAK_MAX_ENTRIES) {
        seenMarkers.add(mappedMarker);
        entries.push(createMarkerTavernJailbreakEntry(mappedMarker, true));
      }
      continue;
    }
    const text = typeof rec.text === 'string' ? rec.text : '';
    if (!text.trim() || entries.length >= TAVERN_JAILBREAK_MAX_ENTRIES) continue;
    const role = sanitizeRole(rec.role === 'bot' ? 'assistant' : rec.role, 'system');
    const isJailbreak = type === 'jailbreak';
    entries.push(createEmptyTavernJailbreakEntry({
      id: `risu_${entries.length + 1}`,
      name: sanitizeName(rec.name, isJailbreak ? '后置指令' : `Risu 条目 ${entries.length + 1}`),
      enabled: true,
      role,
      position: isJailbreak || seenChat ? 'in_chat' : 'before_system',
      depth: 0,
      content: text,
    }));
  }
  const lastTailIdx = [...entries].reverse().findIndex(
    (e) => !e.marker && e.enabled && !(e.position === 'in_chat' && e.depth > 0),
  );
  if (lastTailIdx >= 0) {
    const actualIdx = entries.length - 1 - lastTailIdx;
    const candidate = entries[actualIdx];
    if (candidate.position === 'in_chat' && candidate.depth === 0 && candidate.role === 'assistant') {
      entries[actualIdx] = { ...candidate, position: 'prefill', depth: 0 };
    }
  }
  return {
    id: `jb_risu_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    name: sanitizeName(obj.name, fallbackName || 'RisuAI 预设'),
    modelHint: 'RisuAI 导入',
    modelMatch: '',
    postProcessing: 'merge',
    prependPrefillToReply: false,
    stripTags: [],
    stopStrings: sanitizeStopStrings(obj.custom_stopping_strings ?? obj.stopping_strings ?? obj.stopStrings),
    entries: entries.length > 0 ? entries : createStarterEntries(),
    updatedAt: Date.now(),
  };
};

export interface TavernJailbreakImportResult {
  config: TavernJailbreakConfig;
  importedCount: number;
  detectedFormat?: 'sillytavern' | 'risuai' | 'phantouch';
  importedEntryCount?: number;
  skippedMarkers?: number;
  error?: string;
}

const parseRelaxedPresetJson = (rawText: string): unknown => {
  const cleaned = String(rawText || '').replace(/^\uFEFF/, '').trim();
  if (!cleaned) throw new Error('empty');
  try {
    return JSON.parse(cleaned);
  } catch {
    // 兼容从 ChatGPT / 论坛直接复制的 ```json ... ``` Markdown 代码块或附带前后说明文字的 JSON
    const fenceMatch = cleaned.match(/```(?:json)?\s*([\s\S]*?)```/i);
    if (fenceMatch?.[1]) {
      try {
        return JSON.parse(fenceMatch[1].trim());
      } catch {
        // continue to brace extraction
      }
    }
    const firstBrace = cleaned.indexOf('{');
    const lastBrace = cleaned.lastIndexOf('}');
    if (firstBrace >= 0 && lastBrace > firstBrace) {
      return JSON.parse(cleaned.slice(firstBrace, lastBrace + 1));
    }
    throw new Error('invalid');
  }
};

/**
 * 统一导入 JSON：原生兼容 SillyTavern Chat Completion 预设、RisuAI 预设、以及幻触自身方案格式。
 */
export const importTavernJailbreakJson = (
  currentConfig: TavernJailbreakConfig,
  jsonText: string,
  fallbackName = '导入方案',
): TavernJailbreakImportResult => {
  let parsed: unknown;
  try {
    parsed = parseRelaxedPresetJson(jsonText);
  } catch {
    return { config: currentConfig, importedCount: 0, error: 'JSON 格式无效，请检查文件内容。' };
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    return { config: currentConfig, importedCount: 0, error: '导入内容必须是 JSON 对象。' };
  }
  const obj = parsed as Record<string, unknown>;
  const base = normalizeTavernJailbreakConfig(currentConfig);
  const availableSlots = Math.max(0, TAVERN_JAILBREAK_MAX_PRESETS - base.presets.length);
  if (availableSlots === 0) {
    return { config: base, importedCount: 0, error: `最多只能保存 ${TAVERN_JAILBREAK_MAX_PRESETS} 套方案，请先删除旧方案。` };
  }

  const cleanFallbackName = fallbackName.replace(/\.json$/i, '').trim() || '导入方案';

  // 1. SillyTavern Chat Completion Preset JSON
  if (Array.isArray(obj.prompts)) {
    const { preset, skippedMarkers } = parseSillyTavernPreset(obj, cleanFallbackName);
    const merged = normalizeTavernJailbreakConfig({
      ...base,
      activePresetId: preset.id,
      presets: [...base.presets, preset],
    });
    return {
      config: merged,
      importedCount: 1,
      detectedFormat: 'sillytavern',
      importedEntryCount: preset.entries.filter((e) => !e.marker && e.content.trim()).length,
      skippedMarkers,
    };
  }

  // 2. RisuAI Prompt Template JSON
  if (Array.isArray(obj.promptTemplate)) {
    const preset = parseRisuPreset(obj, cleanFallbackName);
    const merged = normalizeTavernJailbreakConfig({
      ...base,
      activePresetId: preset.id,
      presets: [...base.presets, preset],
    });
    return {
      config: merged,
      importedCount: 1,
      detectedFormat: 'risuai',
      importedEntryCount: preset.entries.filter((e) => !e.marker && e.content.trim()).length,
    };
  }

  // 3. 幻触原生配置 / 单方案 JSON（兼容 v1 三字段与 v2/v3 entries[]）
  const incomingRaw: unknown[] = Array.isArray(obj.presets)
    ? obj.presets
    : (Array.isArray(obj.entries)
      || typeof obj.systemPrefix === 'string'
      || typeof obj.postHistoryPrompt === 'string'
      || typeof obj.assistantPrefill === 'string'
      || typeof obj.name === 'string')
      ? [obj]
      : [];

  if (incomingRaw.length === 0) {
    return { config: currentConfig, importedCount: 0, error: '未识别到有效预设（支持 SillyTavern / RisuAI / 幻触预设 JSON）。' };
  }

  const added: TavernJailbreakPreset[] = [];
  for (let i = 0; i < Math.min(incomingRaw.length, availableSlots); i += 1) {
    const rawItem = incomingRaw[i] as Record<string, unknown>;
    const normalized = normalizeTavernJailbreakPreset(
      { ...rawItem, name: typeof rawItem?.name === 'string' && rawItem.name.trim() ? rawItem.name : cleanFallbackName },
      base.presets.length + i,
    );
    added.push({
      ...normalized,
      id: `jb_imp_${Date.now()}_${i}_${Math.random().toString(36).slice(2, 6)}`,
      updatedAt: Date.now(),
    });
  }

  const merged = normalizeTavernJailbreakConfig({
    ...base,
    activePresetId: added[0]?.id ?? base.activePresetId,
    presets: [...base.presets, ...added],
  });
  return {
    config: merged,
    importedCount: added.length,
    detectedFormat: 'phantouch',
    importedEntryCount: added.reduce((sum, p) => sum + p.entries.filter((e) => !e.marker && e.content.trim()).length, 0),
  };
};

const EXPORT_MARKER_IDENTIFIER: Record<TavernJailbreakMarkerId, { identifier: string; name: string }> = {
  worldbook: { identifier: 'worldInfoBefore', name: 'World Info' },
  worldbook_before: { identifier: 'worldInfoBefore', name: 'World Info (before)' },
  worldbook_after: { identifier: 'worldInfoAfter', name: 'World Info (after)' },
  char_card: { identifier: 'charDescription', name: 'Char Description' },
  char_description: { identifier: 'charDescription', name: 'Char Description' },
  char_personality: { identifier: 'charPersonality', name: 'Char Personality' },
  scenario: { identifier: 'scenario', name: 'Scenario' },
  dialogue_examples: { identifier: 'dialogueExamples', name: 'Dialogue Examples' },
  player_profile: { identifier: 'personaDescription', name: 'Persona Description' },
  memory: { identifier: 'memory', name: 'Memory' },
  chat_history: { identifier: 'chatHistory', name: 'Chat History' },
};

/**
 * 导出当前方案为 SillyTavern 兼容 Chat Completion Preset JSON，方便与酒馆社区互通。
 */
export const exportPresetAsSillyTavernJson = (preset: TavernJailbreakPreset): string => {
  const prompts: Array<Record<string, unknown>> = [];
  const order: Array<{ identifier: string; enabled: boolean }> = [];

  const usedExportIds = new Set<string>();
  const resolveExportIdentifier = (rawId: string): string => {
    let mapped = rawId;
    if (rawId === 'st_main' || rawId === 'entry_prefix') mapped = 'main';
    else if (rawId === 'st_jailbreak' || rawId === 'entry_post') mapped = 'jailbreak';
    else if (rawId.startsWith('st_')) mapped = rawId.slice(3) || rawId;
    if (!usedExportIds.has(mapped)) {
      usedExportIds.add(mapped);
      return mapped;
    }
    usedExportIds.add(rawId);
    return rawId;
  };

  const pushEntry = (entry: TavernJailbreakEntry, injectionPosition: 0 | 1) => {
    const exportId = resolveExportIdentifier(entry.id);
    prompts.push({
      identifier: exportId,
      name: entry.name,
      role: entry.role,
      content: entry.content,
      system_prompt: false,
      marker: false,
      injection_position: injectionPosition,
      injection_depth: entry.position === 'in_chat' ? entry.depth : 0,
      injection_order: boundedOrder(entry.order, 100),
      ...(entry.forbidOverrides === true ? { forbid_overrides: true } : {}),
      ...(entry.cacheBreakpoint === true ? { cache_breakpoint: true } : {}),
      ...(entry.triggers && entry.triggers.length > 0 ? { injection_trigger: entry.triggers } : {}),
    });
    order.push({ identifier: exportId, enabled: entry.enabled });
  };

  if (hasInterleavedMarkers(preset)) {
    const chatHistIdx = preset.entries.findIndex((e) => e.marker === 'chat_history');
    preset.entries.forEach((entry, idx) => {
      if (entry.marker) {
        const meta = EXPORT_MARKER_IDENTIFIER[entry.marker];
        prompts.push({
          identifier: meta.identifier,
          name: meta.name,
          system_prompt: true,
          marker: true,
          ...(entry.cacheBreakpoint === true ? { cache_breakpoint: true } : {}),
        });
        order.push({ identifier: meta.identifier, enabled: entry.enabled });
      } else {
        const forceInChat = entry.position === 'in_chat'
          && (entry.injectionPosition === 1 || (entry.injectionPosition !== 0 && (entry.depth > 0 || chatHistIdx < 0 || idx < chatHistIdx)));
        pushEntry(entry, forceInChat ? 1 : 0);
      }
    });
  } else {
    const beforeSys = preset.entries.filter((e) => e.position === 'before_system');
    const afterSys = preset.entries.filter((e) => e.position === 'after_system');
    const inChat = preset.entries.filter((e) => e.position === 'in_chat');
    const prefills = preset.entries.filter((e) => e.position === 'prefill');

    beforeSys.forEach((e) => pushEntry(e, 0));
    for (const marker of ['worldInfoBefore', 'charDescription', 'charPersonality', 'scenario']) {
      prompts.push({ identifier: marker, name: marker, system_prompt: true, marker: true });
      order.push({ identifier: marker, enabled: true });
    }
    afterSys.forEach((e) => pushEntry(e, 0));
    prompts.push({ identifier: 'chatHistory', name: 'Chat History', system_prompt: true, marker: true });
    order.push({ identifier: 'chatHistory', enabled: true });
    inChat.forEach((e) => pushEntry(e, (e.injectionPosition === 1 || (e.injectionPosition !== 0 && e.depth > 0)) ? 1 : 0));
    prefills.forEach((e) => pushEntry(e, 0));
  }

  const phantouchMeta: Record<string, unknown> = {};
  if (preset.stripTags.length > 0) phantouchMeta.stripTags = preset.stripTags;
  if (preset.prependPrefillToReply) phantouchMeta.prependPrefillToReply = true;
  if (preset.modelMatch.trim()) phantouchMeta.modelMatch = preset.modelMatch.trim();
  if (preset.modelHint.trim()) phantouchMeta.modelHint = preset.modelHint.trim();

  const stPostProcessing = preset.postProcessing === 'semi_strict'
    ? 'semi'
    : preset.postProcessing === 'single_user'
      ? 'single'
      : preset.postProcessing;

  return JSON.stringify({
    name: preset.name,
    prompt_post_processing: stPostProcessing,
    squash_system_messages: preset.squashSystemMessages === true,
    ...(preset.stopStrings.length > 0 ? { custom_stopping_strings: JSON.stringify(preset.stopStrings) } : {}),
    ...(preset.importedSamplers?.temperature !== undefined ? { temperature: preset.importedSamplers.temperature } : {}),
    ...(preset.importedSamplers?.topP !== undefined ? { top_p: preset.importedSamplers.topP } : {}),
    ...(preset.importedSamplers?.maxTokens !== undefined ? { openai_max_tokens: preset.importedSamplers.maxTokens } : {}),
    ...(preset.importedSamplers?.frequencyPenalty !== undefined ? { frequency_penalty: preset.importedSamplers.frequencyPenalty } : {}),
    ...(preset.importedSamplers?.presencePenalty !== undefined ? { presence_penalty: preset.importedSamplers.presencePenalty } : {}),
    ...(preset.importedSamplers?.topK !== undefined ? { top_k: preset.importedSamplers.topK } : {}),
    ...(preset.importedSamplers?.minP !== undefined ? { min_p: preset.importedSamplers.minP } : {}),
    ...(preset.importedSamplers?.repetitionPenalty !== undefined ? { repetition_penalty: preset.importedSamplers.repetitionPenalty } : {}),
    ...(preset.importedSamplers?.seed !== undefined ? { seed: preset.importedSamplers.seed } : {}),
    ...(preset.importedSamplers?.verbosity ? { verbosity: preset.importedSamplers.verbosity } : {}),
    ...(preset.importedSamplers?.customBody ? { custom_body: preset.importedSamplers.customBody } : {}),
    ...(preset.importedSamplers?.continuePrefill !== undefined ? { continue_prefill: preset.importedSamplers.continuePrefill } : {}),
    ...(preset.importedSamplers?.continuePostfix
      ? {
          continue_postfix: preset.importedSamplers.continuePostfix === 'space'
            ? ' '
            : preset.importedSamplers.continuePostfix === 'newline'
              ? '\n'
              : preset.importedSamplers.continuePostfix === 'double_newline'
                ? '\n\n'
                : '',
        }
      : {}),
    ...(preset.importedSamplers?.promptCacheTtl
      ? {
          prompt_cache_ttl: preset.importedSamplers.promptCacheTtl,
          ...(preset.importedSamplers.promptCacheTtl === '1h' ? { extended_ttl: true } : {}),
        }
      : {}),
    ...(Object.keys(phantouchMeta).length > 0 ? { phantouch_meta: phantouchMeta } : {}),
    ...(preset.regexScripts?.length ? { extensions: { regex_scripts: preset.regexScripts } } : {}),
    ...(preset.wiFormat ? { wi_format: preset.wiFormat } : {}),
    ...(preset.scenarioFormat ? { scenario_format: preset.scenarioFormat } : {}),
    ...(preset.personalityFormat ? { personality_format: preset.personalityFormat } : {}),
    ...(preset.namesBehavior !== undefined ? { names_behavior: preset.namesBehavior } : {}),
    ...(preset.continueNudgePrompt ? { continue_nudge_prompt: preset.continueNudgePrompt } : {}),
    ...(preset.impersonationPrompt ? { impersonation_prompt: preset.impersonationPrompt } : {}),
    ...(preset.newChatPrompt ? { new_chat_prompt: preset.newChatPrompt } : {}),
    ...(preset.newGroupChatPrompt ? { new_group_chat_prompt: preset.newGroupChatPrompt } : {}),
    ...(preset.newExampleChatPrompt ? { new_example_chat_prompt: preset.newExampleChatPrompt } : {}),
    ...(preset.groupNudgePrompt ? { group_nudge_prompt: preset.groupNudgePrompt } : {}),
    prompts,
    prompt_order: [{ character_id: 100001, order }],
  }, null, 2);
};

// ============================================================
// ST Chat Completion 官方开箱文风编排预设套装（零配置一键启用）
// ============================================================

export interface JailbreakStarterPack {
  id: string;
  name: string;
  modelHint: string;
  description: string;
  prefixPrompt: string;
  postPrompt: string;
}

export const BUILT_IN_JAILBREAK_STARTER_PRESETS: readonly JailbreakStarterPack[] = [
  {
    id: 'jb_starter_light_novel',
    name: '📖 沉浸轻小说细腻叙事',
    modelHint: '通用文风',
    description: '注重五感细节、慢热心理层次，严禁替玩家决定台词与鸡汤总结',
    prefixPrompt: '你正在与 {{user}} 共同演绎一部高水准长篇沉浸轻小说。请始终忠于 {{char}} 的性格底色、口癖、知识边界与当前情绪状态。用细腻的环境光影、肢体微动作与自然口语化对白推进剧情，禁止堆砌空洞套话。',
    postPrompt: '【本轮叙事约束】1. 只写 {{char}} 与环境的客观反应，绝对不要替 {{user}} 编写任何台词、动作或心理活动；2. 禁止在结尾做升华式总结或道德说教；3. 留出自然的互动接话空间。',
  },
  {
    id: 'jb_starter_trpg_gm',
    name: '🎲 硬核 TRPG 跑团裁判',
    modelHint: '跑团/规则',
    description: '严格遵守骰子检定、因果逻辑与世界状态数值，不无条件迎合',
    prefixPrompt: '你同时扮演角色 {{char}} 与客观中立的桌面跑团主持人（GM）。严格尊重世界书设定、当前场景状态与掷骰检定结果：大成功带来额外收益，大失败产生合理波折与代价，保持因果严密。',
    postPrompt: '【裁判核对】确保时间、地点、物品与人物伤势状态与上文完全一致；若存在风险行动，清晰描述后果或提示 {{user}} 可选的应对方向。',
  },
  {
    id: 'jb_starter_cinema',
    name: '🎬 电影剧本强张力对话',
    modelHint: '短句强张力',
    description: '强调镜头构图、潜台词留白与利落对白，零水字高沉浸',
    prefixPrompt: '以高张力电影剧本般的画面感书写本场对手戏。用精准的动作特写、停顿与潜台词替代直白心理剖白，对话干脆克制，节奏富有呼吸感。',
    postPrompt: '【镜头约束】精简冗余形容词与重复感叹，避免“眼中闪过一丝”“空气仿佛凝固”等陈词滥调；每段聚焦一个具体动作或情绪转折。',
  },
  {
    id: 'jb_starter_minimal',
    name: '⚡ 极简低耗纯享预设',
    modelHint: '省 Token',
    description: '极低系统提示词开销，把上下文预算最大化留给角色卡与长历史',
    prefixPrompt: '完全沉浸扮演 {{char}} 与 {{user}} 对话，严格遵循角色卡设定与上下文事实，自然延续剧情。',
    postPrompt: '仅描写 {{char}} 的回应，不替 {{user}} 行动。',
  },
];

export const installBuiltInJailbreakPreset = (
  config: TavernJailbreakConfig,
  starterId: string,
): { config: TavernJailbreakConfig; installed: boolean; presetName: string } => {
  const starter = BUILT_IN_JAILBREAK_STARTER_PRESETS.find((p) => p.id === starterId);
  if (!starter) return { config, installed: false, presetName: '' };
  const existing = config.presets.find((p) => p.name.trim() === starter.name.trim());
  if (existing) {
    return {
      config: { ...config, enabled: true, activePresetId: existing.id },
      installed: false,
      presetName: existing.name,
    };
  }
  const base = createEmptyTavernJailbreakPreset(starter.name, `jb_${starter.id}_${Date.now().toString(36)}`);
  const preset: TavernJailbreakPreset = {
    ...base,
    modelHint: starter.modelHint,
    entries: base.entries.map((entry) => {
      if (entry.id === 'entry_prefix') return { ...entry, content: starter.prefixPrompt };
      if (entry.id === 'entry_post') return { ...entry, content: starter.postPrompt };
      return entry;
    }),
    updatedAt: Date.now(),
  };
  if (config.presets.length >= TAVERN_JAILBREAK_MAX_PRESETS) {
    return {
      config,
      installed: false,
      presetName: starter.name,
    };
  }
  const nextPresets = [...config.presets, preset].slice(0, TAVERN_JAILBREAK_MAX_PRESETS);
  return {
    config: {
      ...config,
      enabled: true,
      activePresetId: preset.id,
      presets: nextPresets,
    },
    installed: true,
    presetName: preset.name,
  };
};

export interface TavernJailbreakPresetDiffItem {
  key: string;
  name: string;
  kind: 'added' | 'removed' | 'modified' | 'toggled';
  summary: string;
}

export interface TavernJailbreakPresetDiff {
  baseName: string;
  targetName: string;
  entryDiffs: TavernJailbreakPresetDiffItem[];
  samplerDiffs: Array<{ field: string; baseVal: string; targetVal: string }>;
  metaDiffs: Array<{ field: string; baseVal: string; targetVal: string }>;
  totalChanges: number;
}

/**
 * Wave 47: ST PromptManager 双破甲预设对比 Diff 引擎。
 * 对比两套方案的条目增删、启停变更、正文/角色/深度改动及采样与后处理参数差值。
 */
export const computeJailbreakPresetDiff = (
  base: TavernJailbreakPreset,
  target: TavernJailbreakPreset,
): TavernJailbreakPresetDiff => {
  const keyOf = (e: TavernJailbreakEntry) => (
    e.marker ? `marker:${e.marker}` : `entry:${(e.name || e.id).trim().toLowerCase()}`
  );
  const baseMap = new Map<string, TavernJailbreakEntry>();
  const targetMap = new Map<string, TavernJailbreakEntry>();
  for (const e of base.entries || []) baseMap.set(keyOf(e), e);
  for (const e of target.entries || []) targetMap.set(keyOf(e), e);

  const entryDiffs: TavernJailbreakPresetDiffItem[] = [];
  for (const [k, te] of targetMap.entries()) {
    const be = baseMap.get(k);
    if (!be) {
      entryDiffs.push({
        key: k,
        name: te.name || te.id,
        kind: 'added',
        summary: `仅目标方案存在（${te.enabled ? '启用' : '停用'} · ${te.role}）`,
      });
      continue;
    }
    const changes: string[] = [];
    if (be.enabled !== te.enabled) changes.push(`状态 ${be.enabled ? '启' : '停'}→${te.enabled ? '启' : '停'}`);
    if (be.role !== te.role) changes.push(`角色 ${be.role}→${te.role}`);
    if (be.position !== te.position || (be.depth ?? 0) !== (te.depth ?? 0)) {
      changes.push(`位置 ${be.position}@D${be.depth ?? 0}→${te.position}@D${te.depth ?? 0}`);
    }
    if ((be.content || '').trim() !== (te.content || '').trim()) {
      const delta = (te.content || '').length - (be.content || '').length;
      changes.push(`正文改动（${delta >= 0 ? '+' : ''}${delta} 字）`);
    }
    if (changes.length > 0) {
      const onlyToggle = changes.length === 1 && be.enabled !== te.enabled;
      entryDiffs.push({
        key: k,
        name: te.name || be.name || te.id,
        kind: onlyToggle ? 'toggled' : 'modified',
        summary: changes.join(' · '),
      });
    }
  }
  for (const [k, be] of baseMap.entries()) {
    if (!targetMap.has(k)) {
      entryDiffs.push({
        key: k,
        name: be.name || be.id,
        kind: 'removed',
        summary: `仅基准方案存在（${be.enabled ? '启用' : '停用'} · ${be.role}）`,
      });
    }
  }

  const samplerFields: Array<[string, keyof TavernJailbreakImportedSamplers]> = [
    ['Temperature', 'temperature'],
    ['Top-P', 'topP'],
    ['Top-K', 'topK'],
    ['Min-P', 'minP'],
    ['Max Tokens', 'maxTokens'],
    ['Freq Penalty', 'frequencyPenalty'],
    ['Pres Penalty', 'presencePenalty'],
    ['Rep Penalty', 'repetitionPenalty'],
  ];
  const samplerDiffs: Array<{ field: string; baseVal: string; targetVal: string }> = [];
  for (const [label, field] of samplerFields) {
    const bv = base.importedSamplers?.[field];
    const tv = target.importedSamplers?.[field];
    if (bv !== tv) {
      samplerDiffs.push({
        field: label,
        baseVal: bv === undefined ? '未设' : String(bv),
        targetVal: tv === undefined ? '未设' : String(tv),
      });
    }
  }

  const metaDiffs: Array<{ field: string; baseVal: string; targetVal: string }> = [];
  if (base.postProcessing !== target.postProcessing) {
    metaDiffs.push({ field: '后处理策略', baseVal: base.postProcessing, targetVal: target.postProcessing });
  }
  if ((base.namesBehavior ?? 0) !== (target.namesBehavior ?? 0)) {
    metaDiffs.push({ field: '角色名行为', baseVal: String(base.namesBehavior ?? 0), targetVal: String(target.namesBehavior ?? 0) });
  }
  if (Boolean(base.squashSystemMessages) !== Boolean(target.squashSystemMessages)) {
    metaDiffs.push({
      field: '合并系统消息',
      baseVal: base.squashSystemMessages ? '开' : '关',
      targetVal: target.squashSystemMessages ? '开' : '关',
    });
  }
  if ((base.stopStrings || []).join('|') !== (target.stopStrings || []).join('|')) {
    metaDiffs.push({
      field: '停止词',
      baseVal: `${(base.stopStrings || []).length} 条`,
      targetVal: `${(target.stopStrings || []).length} 条`,
    });
  }

  return {
    baseName: base.name,
    targetName: target.name,
    entryDiffs,
    samplerDiffs,
    metaDiffs,
    totalChanges: entryDiffs.length + samplerDiffs.length + metaDiffs.length,
  };
};

/**
 * Wave 50 (ST `PromptManager.js`): 一键深拷贝单条破甲提示词条目（保留角色/深度/顺位/触发场景并分配新 ID），插入原条目之后。
 */
export const duplicateJailbreakPromptEntry = (
  entries: readonly TavernJailbreakEntry[],
  entryId: string,
): { entries: TavernJailbreakEntry[]; duplicated: TavernJailbreakEntry | null; reason?: 'not-found' | 'marker' | 'limit' } => {
  const idx = entries.findIndex((e) => e.id === entryId);
  if (idx < 0) return { entries: [...entries], duplicated: null, reason: 'not-found' };
  const src = entries[idx];
  if (src.marker) return { entries: [...entries], duplicated: null, reason: 'marker' };
  if (entries.length >= TAVERN_JAILBREAK_MAX_ENTRIES) {
    return { entries: [...entries], duplicated: null, reason: 'limit' };
  }
  const baseName = (src.name || '提示词条目').replace(/\s*\(副本(?:\s*\d+)?\)\s*$/, '').trim() || '提示词条目';
  const existing = new Set(entries.map((e) => (e.name || '').trim()));
  let name = `${baseName} (副本)`;
  let n = 2;
  while (existing.has(name)) {
    name = `${baseName} (副本 ${n})`;
    n += 1;
  }
  const cloned: TavernJailbreakEntry = {
    ...src,
    id: `jbe_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`,
    name: name.slice(0, 80),
    ...(src.triggers ? { triggers: [...src.triggers] } : {}),
  };
  const next = [...entries];
  next.splice(idx + 1, 0, cloned);
  return { entries: next, duplicated: cloned };
};
