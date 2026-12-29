import {normalizeMatchDailyQuests} from '../match/matchQuestState';
import {
  exportTavernRepository,
  commitTavernRepositoryBatch,
  type TavernRepositoryWrite,
} from './tavernChatRepository';
import { branchStorageRevision, normalizeBranchLibrary, resetBranchMemoryCache, stampBranchLibrary } from './tavernBranchMemory';
import { TAVERN_NOTEPAD_STORAGE_PREFIX, normalizeTavernNotepadState } from './tavernNotepad';
import { normalizeTavernJailbreakConfig, TAVERN_JAILBREAK_STORAGE_KEY } from './tavernJailbreak';
import {
  LARGE_TAVERN_STORAGE_KEYS,
  LOCAL_STORAGE_MIRROR_MAX_CHARS,
  getLargeTavernUpdatedAt,
  hasUnhydratedIdbRecord,
  readLargeTavernValue,
  resetLargeTavernStorageCache,
} from './tavernLargeStorage';
import { invalidateCachedJsonRecord } from './tavernLazyStoreCache';

/** 安全提取酒馆会话 cardId，排除非单聊会话数组类型的 ycy_tavern_chat_* 全局映射键与世界书绑定键 */
export const extractTavernChatSessionCardId = (key: string): string | null => {
  if (
    key === 'ycy_tavern_chat_persona_lock_v1'
    || key === 'ycy_tavern_chat_sysprompt_v1'
    || key === 'ycy_tavern_chat_field_overrides_v1'
    || key === 'ycy_tavern_chat_example_overrides_v1'
    || key.startsWith('ycy_tavern_chat_worldbooks_')
  ) {
    return null;
  }
  return key.match(/^ycy_tavern_chat_([a-zA-Z0-9_-]{1,160})$/)?.[1] ?? null;
};

type RestoreEntry = {
  key: string;
  serialized: string;
  kind?: 'session' | 'archive' | 'branch' | 'blob';
  cardId?: string;
};

interface RestoreResult {
  success: boolean;
  message: string;
  pending?: boolean;
  entries?: readonly RestoreEntry[];
  merge?: boolean;
}

const restoreKind = (key: string): Pick<RestoreEntry, 'kind' | 'cardId'> => {
  const session = extractTavernChatSessionCardId(key);
  if (session) return { kind: 'session', cardId: session };
  const archive = key.match(/^ycy_tavern_archives_([a-zA-Z0-9_-]{1,160})$/)?.[1];
  if (archive) return { kind: 'archive', cardId: archive };
  const branch = key.match(/^ycy_tavern_branch_library_([a-zA-Z0-9_-]{1,160})$/)?.[1];
  if (branch) return { kind: 'branch', cardId: branch };
  if ((LARGE_TAVERN_STORAGE_KEYS as readonly string[]).includes(key) || /^ycy_match_(?:custom_profiles|branches|moments|groups|letters|templates|daily_quests)_v1$/.test(key) || key.startsWith('ycy_tavern_immersive_group_')) return { kind: 'blob' };
  return {};
};

const isRecord = (value: unknown): value is Record<string, unknown> => Boolean(value) && typeof value === 'object' && !Array.isArray(value);
const isMessageList = (value: unknown): value is unknown[] => Array.isArray(value) && value.every((msg) =>
  isRecord(msg) && ['user', 'assistant', 'system'].includes(String(msg.role)) && typeof msg.content === 'string');

const ARRAY_BLOBS = new Set([
  'ycy_tavern_cards', 'ycy_tavern_st_extensions_v1', 'ycy_tavern_worldbooks',
  'ycy_tavern_data_bank_v1', 'ycy_tavern_st_regex_scripts_v1',
  'ycy_tavern_quick_replies_v1', 'ycy_tavern_bg_library_v1',
  'ycy_match_favorites_v1', 'ycy_match_custom_profiles_v1', 'ycy_match_moments_v1', 'ycy_match_groups_v1', 'ycy_match_letters_v1',
]);

const validRestoreValue = (key: string, kind: RestoreEntry['kind'], value: unknown): boolean => {
  if (kind === 'session') return isMessageList(value);
  if (kind === 'archive') return Array.isArray(value) && value.every((entry) => isRecord(entry) && isMessageList(entry.messages));
  if (kind === 'branch') return Boolean(normalizeBranchLibrary(value));
  if (kind === 'blob') {
    if(key==='ycy_match_daily_quests_v1')return !!normalizeMatchDailyQuests(value);
    if(key==='ycy_match_templates_v1')return isRecord(value)&&Array.isArray(value.scenes)&&Array.isArray(value.snippets);
    if (key === 'ycy_tavern_ai_matches') return isRecord(value) || Array.isArray(value);
    if (ARRAY_BLOBS.has(key)) return Array.isArray(value);
    return isRecord(value) || (key === 'ycy_tavern_immersive_templates' && Array.isArray(value));
  }
  if (key.startsWith('ycy_tavern_chat_worldbooks_')) return Array.isArray(value) && value.every((id) => typeof id === 'string');
  return value !== undefined && value !== null;
};

const storageTimestampKeys = (entry: RestoreEntry): string[] => {
  if (entry.kind === 'session') return [`ycy_tavern_session_updated_${entry.cardId}`, `ycy_tavern_session_idb_${entry.cardId}`, `ycy_tavern_session_deleted_${entry.cardId}`];
  if (entry.kind === 'archive') return [`ycy_tavern_archive_library_updated_${entry.cardId}`];
  if (entry.kind === 'blob') return [`${entry.key}__idb_ts`];
  return [];
};

/**
 * 役次元 · 本地迁移码引擎（Base64 仅用于传输，不是加密）
 */
export class SignInCodeEngine {
  private static readonly BACKUP_KEYS = new Set([
    'ycy_achievement_metrics',
    'ycy_achievements',
    'ycy_active_contract',
    'ycy_barbie_lab',
    'ycy_barbie_suite_v2',
    'ycy_blood_contract',
    'ycy_bounty_quests',
    'ycy_chastity_lock',
    'ycy_chastity_logs',
    'ycy_chastity_streak',
    'ycy_chat_hardware_enabled',
    'ycy_custom_personas',
    'ycy_director_log',
    'ycy_dungeon_last_active_script_id',
    'ycy_dungeon_custom_scripts_v1',
    'ycy_dungeon_deleted_builtins_v1',
    'ycy_dungeon_recycle_bin_v1',
    'ycy_dungeon_permanently_deleted_builtins_v1',
    'ycy_dungeon_ending_gallery_v1',
    'ycy_dungeon_manual_slots_v1',
    'ycy_dungeon_script_saves_v2',
    'ycy_dungeon_unlocked_endings_v2',
    'ycy_dzmm_config',
    'ycy_equipped_title',
    'ycy_femboy_training',
    'ycy_hardware_lorebook',
    'ycy_last_active_persona',
    'ycy_llm_config',
    'ycy_mirror_lock',
    'ycy_safety_config',
    'ycy_tavern_active_id',
    'ycy_tavern_capsules',
    'ycy_tavern_input_drafts_v1',
    'ycy_tavern_card_image_prompts_v1',
    'ycy_tavern_cards',
    'ycy_tavern_diaries',
    'ycy_tavern_image_config',
    'ycy_tavern_generation_config',
    TAVERN_JAILBREAK_STORAGE_KEY,
    'ycy_tavern_player_profile',
    'ycy_tavern_text_rules',
    'ycy_tavern_worldbooks',
    'ycy_tavern_data_bank_v1',
    'ycy_tavern_immersive_templates',
    'ycy_tavern_connection_profiles_v1',
    'ycy_tavern_st_extensions_v1',
    'ycy_tavern_st_regex_scripts_v1',
    'ycy_tavern_scoped_regex_muted_cards_v1',
    'ycy_tavern_quick_replies_v1',
    'ycy_tavern_vector_config_v1',
    'ycy_tavern_translation_config_v1',
    'ycy_tavern_custom_tts_v1',
    'ycy_tavern_global_vars_v1',
    'ycy_tavern_utility_model_v1',
    'ycy_tavern_card_overrides_v1',
    'ycy_tavern_bg_library_v1',
    'ycy_tavern_bg_auto_switch_v1',
    'ycy_tavern_reasoning_template_v1',
    'ycy_tavern_mcp_servers_v1',
    'ycy_tavern_tag_styles_v1',
    'ycy_tavern_logit_bias_meta_v1',
    'ycy_tavern_extensions_master_v1',
    'ycy_tavern_costumes_v1',
    'ycy_tavern_stt_config_v1',
    'ycy_tavern_preset_snapshots_v1',
    'ycy_tavern_dynamic_audio_v1',
    'ycy_tavern_caption_config_v1',
    'ycy_tavern_custom_models_v1',
    'ycy_tavern_an_templates_v1',
    'ycy_tavern_persona_overlay_v1',
    'ycy_tavern_char_stats_v1',
    'ycy_tavern_group_relations_v1',
    'ycy_tavern_phrase_snippets_v1',
    'ycy_tavern_world_clock_v1',
    'ycy_tavern_plot_oracle_v1',
    'ycy_tavern_inventory_v1',
    'ycy_tavern_clue_board_v1',
    'ycy_tavern_word_ban_v1',
    'ycy_tavern_narrative_style_v1',
    'ycy_tavern_arc_beats_v1',
    'ycy_tavern_location_map_v1',
    'ycy_tavern_wardrobe_v1',
    'ycy_tavern_speech_style_v1',
    'ycy_tavern_factions_v1',
    'ycy_tavern_status_effects_v1',
    'ycy_tavern_inworld_msgs_v1',
    'ycy_tavern_contracts_ledger_v1',
    'ycy_tavern_psych_profile_v1',
    'ycy_tavern_milestones_v1',
    'ycy_tavern_output_blueprint_v1',
    'ycy_tavern_external_media_v1',
    'ycy_tavern_chat_persona_lock_v1',
    'ycy_tavern_chat_sysprompt_v1',
    'ycy_tavern_chat_field_overrides_v1',
    'ycy_tavern_chat_example_overrides_v1',
    'ycy_tavern_custom_expressions_v1',
    'ycy_tavern_workspace_snapshots_v1',
    'ycy_tavern_chapters_v1',
    'ycy_tavern_card_themes_v1',
    'ycy_tavern_regex_presets_v1',
    'ycy_tavern_hw_trigger_rules_v1',
    'ycy_tavern_scene_audio_rules_v1',
    'ycy_tavern_alt_descriptions_v1',
    'ycy_tavern_card_revisions_v1',
    'ycy_tavern_wallpaper_filters_v1',
    'ycy_tavern_pinned_chats_v1',
    'ycy_tavern_custom_logit_bias_presets_v1',
    'ycy_tavern_dice_tray_v1',
    'ycy_tavern_story_choices_v1',
    'ycy_tavern_wi_timing_v1',
    'ycy_tavern_stepped_thinking_v1',
    'ycy_tavern_group_chat_settings_v1',
    'ycy_tavern_image_style_settings_v1',
    'ycy_tavern_text_blip_v1',
    'ycy_tavern_waifu_mode_v1',
    'ycy_tavern_card_auto_pins_v1',
    'ycy_tavern_card_recents_v1',
    'ycy_tavern_haptics_enabled_v1',
    'ycy_tavern_scene_music',
    'ycy_tavern_group_template_v1',
    'ycy_tavern_quick_menu_pins_v1',
    'ycy_tavern_show_sprite_widget',
    'ycy_tavern_rpg_enabled',
    'ycy_tavern_rpg_art',
    'ycy_tavern_rpg_art_auto',
    'ycy_tavern_ai_matches',
    'ycy_match_favorites_v1',
    'ycy_match_settings_v1',
    'ycy_match_custom_profiles_v1',
    'ycy_match_branches_v1',
    'ycy_match_moments_v1',
    'ycy_match_groups_v1',
    'ycy_match_letters_v1',
    'ycy_match_templates_v1',
    'ycy_match_daily_quests_v1',
    'ycy_usury_debt',
    'ycy_usury_interest_at',
    'ycy_wardrobe_state',
    'ycy_tts_voice_profiles',
    'ycy_chat_display_config',
    'ycy_asmr_positions',
    'ycy_asmr_last_track',
    'ycy_asmr_scripts',
    'ycy_asmr_queue',
    'ycy_model_profiles',
    'ycy_pavlov_progress_v1',
    'ycy_training_weekly_plan',
  ]);

  private static readonly RAW_STRING_KEYS = new Set([
    'ycy_last_active_persona',
    'ycy_equipped_title',
    'ycy_dungeon_last_active_script_id',
    'ycy_tavern_active_id',
    'ycy_tavern_bg_auto_switch_v1',
    'ycy_tavern_stepped_thinking_v1',
    'ycy_tavern_waifu_mode_v1',
  ]);

  private static readonly SECRET_FIELD_NAMES = new Set([
    'apikey',
    'token',
    'accesstoken',
    'refreshtoken',
    'authtoken',
    'secret',
    'clientsecret',
    'password',
    'passwd',
    'authorization',
    'credential',
    'credentials',
    'connectcode',
  ]);

  private static isNotepadKey(key: string): boolean {
    return key.startsWith(TAVERN_NOTEPAD_STORAGE_PREFIX)
      && /^[a-zA-Z0-9_-]{1,160}$/.test(key.slice(TAVERN_NOTEPAD_STORAGE_PREFIX.length));
  }

  private static isBackupKey(key: string): boolean {
    return this.BACKUP_KEYS.has(key)
      || this.isNotepadKey(key)
      || /^ycy_chat_history_[a-zA-Z0-9_-]{1,160}$/.test(key)
      || /^ycy_tavern_chat_[a-zA-Z0-9_-]{1,160}$/.test(key)
      || /^ycy_tavern_archives_[a-zA-Z0-9_-]{1,160}$/.test(key)
      || /^ycy_tavern_author_note_[a-zA-Z0-9_-]{1,160}$/.test(key)
      || /^ycy_tavern_memory_[a-zA-Z0-9_-]{1,160}$/.test(key)
      || /^ycy_tavern_branch_library_[a-zA-Z0-9_-]{1,160}$/.test(key)
      || /^ycy_tavern_draft_[a-zA-Z0-9_-]{1,160}$/.test(key)
      || /^ycy_tavern_bookmarks_[a-zA-Z0-9_-]{1,160}$/.test(key)
      // 好感状态栏已停用。备份仍带走旧字段，恢复后应用不再读取。
      || /^ycy_tavern_stats_[a-zA-Z0-9_-]{1,160}$/.test(key)
      || /^ycy_tavern_group_[a-zA-Z0-9_-]{1,160}$/.test(key)
      || /^ycy_tavern_group_opts_[a-zA-Z0-9_-]{1,160}$/.test(key)
      || /^ycy_tavern_rpg_[a-zA-Z0-9_-]{1,160}$/.test(key)
      || /^ycy_tavern_rpg_slots_[a-zA-Z0-9_-]{1,160}$/.test(key)
      || /^ycy_tavern_scene_audio_[a-zA-Z0-9_-]{1,160}$/.test(key)
      || /^ycy_rpg_unlocked_endings_[a-zA-Z0-9_-]{1,160}$/.test(key)
      || /^ycy_tavern_immersive_group_[a-zA-Z0-9_-]{1,160}$/.test(key)
      || /^ycy_tavern_chat_worldbooks_[a-zA-Z0-9_-]{1,160}$/.test(key)
      || /^ycy_tavern_objectives_v1_[a-zA-Z0-9_-]{1,160}$/.test(key)
      || /^ycy_tavern_scene_tracker_v1_[a-zA-Z0-9_-]{1,160}$/.test(key);
  }

  private static sanitizePlainDictionary(value: unknown, depth = 0): unknown {
    if (depth > 20) return null;
    if (Array.isArray(value)) return value.map((item) => this.sanitizePlainDictionary(item, depth + 1));
    if (!value || typeof value !== 'object') return value;
    const clean: Record<string, unknown> = Object.create(null);
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (['__proto__', 'prototype', 'constructor'].includes(k)) continue;
      clean[k] = this.sanitizePlainDictionary(v, depth + 1);
    }
    return clean;
  }

  private static redactSecrets(value: unknown, depth = 0, matchPresentation = false, parentKey = ''): unknown {
    if (depth > 30) return null;
    if (Array.isArray(value)) return value.map((item) => this.redactSecrets(item, depth + 1, matchPresentation, parentKey));
    if (!value || typeof value !== 'object') return value;
    const clean: Record<string, unknown> = Object.create(null);
    const obj = value as Record<string, unknown>;
    const isLogprobEntry = typeof obj.logprob === 'number';
    const isLogitBiasEntry = typeof obj.weight === 'number' && typeof obj.token === 'string';
    const isCustomHeadersMap = parentKey.replace(/[-_\s]/g, '').toLowerCase() === 'customheaders';
    for (const [field, item] of Object.entries(obj)) {
      if (['__proto__', 'prototype', 'constructor'].includes(field) || (matchPresentation && (field==='innerThought'||field==='translation'))) continue;
      const normalizedField = field.replace(/[-_\s]/g, '').toLowerCase();
      if (isCustomHeadersMap) {
        const isSensitiveHeader = /^(?:authorization|proxyauthorization|cookie|setcookie|xapikey|apikey|xauthkey|xauthtoken|ocpapimsubscriptionkey|xgoogapikey)$/i.test(normalizedField)
          || normalizedField.includes('apikey')
          || normalizedField.includes('token')
          || normalizedField.includes('secret')
          || normalizedField.includes('auth')
          || normalizedField.includes('cookie')
          || normalizedField.includes('password');
        clean[field] = isSensitiveHeader ? '' : item;
        continue;
      }
      // Wave 74: 保留分支会话 RPG/MVU 变量表（variables）与 V3 角色卡资源表（v3Assets/v3AssetTypes），避免 secret_ending / love_token / door_password 等剧情键被误擦除
      if (
        (normalizedField === 'variables' || normalizedField === 'v3assets' || normalizedField === 'v3assettypes')
        && item && typeof item === 'object' && !Array.isArray(item)
      ) {
        clean[field] = this.sanitizePlainDictionary(item, depth + 1);
        continue;
      }
      const isNonSecretTokenField = typeof item === 'boolean'
        || typeof item === 'number'
        || normalizedField.endsWith('tokens')
        || normalizedField.endsWith('tokenbudget')
        || normalizedField.endsWith('tokencount')
        || normalizedField.endsWith('tokencap')
        || normalizedField.endsWith('tokenlimit')
        || normalizedField === 'openaitokenlimitparameter'
        || normalizedField === 'tokenspersec'
        || (isLogprobEntry && normalizedField === 'token')
        || (isLogitBiasEntry && normalizedField === 'token');
      const isSecretField = !(matchPresentation&&field==='secrets'&&Array.isArray(item)) && !isNonSecretTokenField && (
        this.SECRET_FIELD_NAMES.has(normalizedField)
        || normalizedField.includes('apikey')
        || normalizedField.includes('token')
        || normalizedField.includes('secret')
        || normalizedField.includes('password')
        || normalizedField.includes('accesskey')
      );
      clean[field] = isSecretField
        ? ''
        : this.redactSecrets(item, depth + 1, matchPresentation, field);
    }
    return clean;
  }

  private static sanitizeValue(key: string, value: unknown): unknown {
    // RPG / 剧情全局变量（如 secret_door、love_token）与用户纯文案变量不做字段名敏感词抹除
    if (key === 'ycy_tavern_global_vars_v1' && value && typeof value === 'object' && !Array.isArray(value)) {
      const cleanGlobals: Record<string, unknown> = Object.create(null);
      for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
        if (['__proto__', 'prototype', 'constructor'].includes(k)) continue;
        cleanGlobals[k] = v;
      }
      return cleanGlobals;
    }
    const sanitized = this.redactSecrets(value,0,key==='ycy_tavern_ai_matches'||key==='ycy_match_branches_v1');
    if (this.isNotepadKey(key)) return normalizeTavernNotepadState(sanitized);
    if (
      (
        key === 'ycy_llm_config'
        || key === 'ycy_dzmm_config'
        || key === 'ycy_tavern_image_config'
        || key === 'ycy_tavern_vector_config_v1'
        || key === 'ycy_tavern_custom_tts_v1'
        || key === 'ycy_tavern_translation_config_v1'
        || key === 'ycy_tavern_utility_model_v1'
        || key === 'ycy_tavern_stt_config_v1'
        || key === 'ycy_tavern_caption_config_v1'
      )
      && sanitized && typeof sanitized === 'object' && !Array.isArray(sanitized)
    ) {
      const base: Record<string, unknown> = { ...(sanitized as Record<string, unknown>), apiKey: '', rememberApiKey: false };
      if (key === 'ycy_tavern_vector_config_v1') {
        base.rerankApiKey = '';
        base.rerankRememberApiKey = false;
      }
      return base;
    }
    if (key === 'ycy_tavern_connection_profiles_v1' && Array.isArray(sanitized)) {
      return sanitized.map((item) => (
        item && typeof item === 'object' && !Array.isArray(item)
          ? { ...(item as Record<string, unknown>), apiKey: '', rememberApiKey: false }
          : item
      ));
    }
    if (key === 'ycy_tavern_mcp_servers_v1' && Array.isArray(sanitized)) {
      return sanitized.map((item) => (
        item && typeof item === 'object' && !Array.isArray(item)
          ? { ...(item as Record<string, unknown>), authHeader: '', rememberAuth: false }
          : item
      ));
    }
    if (key === 'ycy_safety_config' && sanitized && typeof sanitized === 'object' && !Array.isArray(sanitized)) {
      const obj = { ...(sanitized as Record<string, unknown>) };
      if ('siliconflowSttApiKey' in obj) obj.siliconflowSttApiKey = '';
      if ('volcengineSttApiKey' in obj) obj.volcengineSttApiKey = '';
      if ('volcengineSttAccessKey' in obj) obj.volcengineSttAccessKey = '';
      if ('openaiSttApiKey' in obj) obj.openaiSttApiKey = '';
      if ('siliconflowTtsApiKey' in obj) obj.siliconflowTtsApiKey = '';
      return obj;
    }
    if (key === TAVERN_JAILBREAK_STORAGE_KEY) {
      return normalizeTavernJailbreakConfig(sanitized);
    }
    return sanitized;
  }

  /**
   * 生成当前设备的数据快照。API Key 会被主动排除。
   */
  static moduleForKey(key: string): string {
    if (/^ycy_asmr_/.test(key)) return 'asmr';
    if (key.startsWith('ycy_match_') || /tavern|chat_history|dzmm|bounty|hardware_lorebook/.test(key)) return 'tavern';
    if (/barbie|femboy|pavlov|director|training_weekly/.test(key)) return 'training';
    if (/wardrobe/.test(key)) return 'wardrobe';
    if (/dungeon/.test(key)) return 'dungeon';
    return 'settings';
  }

  static generateSignInCode(options: { extended?: boolean; module?: string } = {}): { jsonStr: string; base64Code: string; timestamp: number } {
    const snapshot: Record<string, any> = {};

    // 动态扫描所有 ycy_ 前缀的全部系统、角色会话与硬件配置键
    try {
      for (let i = 0; i < localStorage.length; i++) {
        const key = localStorage.key(i);
        if (key && this.isBackupKey(key) && (!options.module || options.module === 'all' || this.moduleForKey(key) === options.module)) {
          try {
            const val = localStorage.getItem(key);
            if (val !== null) snapshot[key] = {
              __ycyStorageFormat: 'json',
              value: this.sanitizeValue(key, JSON.parse(val)),
            };
          } catch {
            // 只有明确使用纯字符串格式的键可以按 raw 备份；损坏的配置不会被误当成文本导出。
            if (this.RAW_STRING_KEYS.has(key)) {
              snapshot[key] = {
                __ycyStorageFormat: 'raw',
                value: this.sanitizeValue(key, localStorage.getItem(key)),
              };
            }
          }
        }
      }
    } catch {}

    const payload = {
      app: '幻触AI智控App',
      version: '1.0.0',
      schemaVersion: 2,
      timestamp: Date.now(),
      containsSecrets: false,
      snapshot,
    };

    const jsonStr = JSON.stringify(payload, null, 2);
    this.checkExportSize(payload.snapshot, jsonStr, options.extended);
    if (options.extended) return { jsonStr, base64Code: '', timestamp: payload.timestamp };
    let base64Code = '';
    try {
      base64Code = btoa(unescape(encodeURIComponent(jsonStr)));
    } catch {
      try {
        const u8 = new TextEncoder().encode(jsonStr);
        let binary = '';
        const len = u8.byteLength;
        for (let i = 0; i < len; i += 8192) {
          binary += String.fromCharCode(...u8.subarray(i, Math.min(i + 8192, len)));
        }
        base64Code = btoa(binary);
      } catch {
        base64Code = '';
      }
    }

    return { jsonStr, base64Code, timestamp: payload.timestamp };
  }

  private static checkExportSize(snapshot: Record<string, any>, json: string, extended = false) {
    if (Object.keys(snapshot).length > (extended ? 5000 : 500) || new TextEncoder().encode(json).byteLength > (extended ? 50_000_000 : 5_000_000)) {
      throw new Error('数据超过单次备份上限，请先从酒馆会话库分批导出聊天记录。');
    }
    for (const value of Object.values(snapshot)) {
      if (JSON.stringify(value?.value ?? value).length > (extended ? 20_000_000 : 2_000_000)) throw new Error(`单项数据超过 ${extended ? 20 : 2} MB，请先分批导出该模块记录。`);
    }
  }

  static async generateCompleteBackup(module = 'all', extended = false): Promise<string> {
    const payload = JSON.parse(this.generateSignInCode({ module, extended }).jsonStr);
    if (module !== 'all' && module !== 'tavern') return JSON.stringify(payload);
    const repository = await exportTavernRepository();
    for (const record of repository.sessions) {
      const key = `ycy_tavern_chat_${record.cardId}`;
      if (this.isBackupKey(key) && (!payload.snapshot[key] || record.updatedAt >= Number(localStorage.getItem(`ycy_tavern_session_updated_${record.cardId}`) || 0))) {
        payload.snapshot[key] = { __ycyStorageFormat: 'json', value: this.sanitizeValue(key, record.messages) };
      }
    }
    for (const record of repository.archives) {
      const key = `ycy_tavern_archives_${record.cardId}`;
      if (this.isBackupKey(key) && (!payload.snapshot[key] || record.updatedAt >= Number(localStorage.getItem(`ycy_tavern_archive_library_updated_${record.cardId}`) || 0))) {
        payload.snapshot[key] = { __ycyStorageFormat: 'json', value: this.sanitizeValue(key, record.archives) };
      }
    }
    for (const record of repository.branchLibraries) {
      const key = `ycy_tavern_branch_library_${record.cardId}`;
      const local = payload.snapshot[key]?.value ?? payload.snapshot[key];
      if (this.isBackupKey(key) && (!local || record.revision >= branchStorageRevision(local))) {
        payload.snapshot[key] = { __ycyStorageFormat: 'json', value: this.sanitizeValue(key, record.library) };
      }
    }
    for (const blob of repository.kvBlobs || []) {
      const key = blob.key;
      if (!this.isBackupKey(key) || (module !== 'all' && this.moduleForKey(key) !== module)) continue;
      if (!payload.snapshot[key] || blob.updatedAt >= getLargeTavernUpdatedAt(key)) {
        try {
          const parsedBlob = JSON.parse(blob.value);
          payload.snapshot[key] = { __ycyStorageFormat: 'json', value: this.sanitizeValue(key, parsedBlob) };
        } catch {}
      }
    }
    const json = JSON.stringify(payload, null, 2);
    this.checkExportSize(payload.snapshot, json, extended);
    return json;
  }

  /**
   * 通过登录码字符串 / JSON 恢复全量数据
   */
  static restoreFromCode(
    codeOrJson: string,
    options: { extended?: boolean; mode?: 'merge' | 'overwrite'; dryRun?: boolean; deferRepositoryFlush?: boolean } = {},
  ): RestoreResult {
    try {
      let jsonStr = codeOrJson.trim();
      const maxBytes = options.extended ? 50_000_000 : 5_000_000;
      if (!jsonStr || jsonStr.length > Math.ceil(maxBytes * 4 / 3)) throw new Error('迁移码为空或超过安全限制');
      if (!jsonStr.startsWith('{')) {
        const binary = atob(jsonStr);
        jsonStr = new TextDecoder('utf-8', { fatal: true }).decode(Uint8Array.from(binary, (c) => c.charCodeAt(0)));
      }
      if (new TextEncoder().encode(jsonStr).length > maxBytes) throw new Error('解码后的迁移数据超过安全限制');

      const data = JSON.parse(jsonStr);
      if (!isRecord(data?.snapshot)) throw new Error('无效的赛博登录码凭据');
      const entries = Object.entries(data.snapshot);
      if (entries.length > (options.extended ? 5000 : 500)) throw new Error('迁移数据项过多');
      const validated: RestoreEntry[] = [];
      for (const [key, input] of entries) {
        if (!this.isBackupKey(key)) continue;
        const type = restoreKind(key);
        const enveloped = isRecord(input) && '__ycyStorageFormat' in input;
        const format = enveloped ? input.__ycyStorageFormat : undefined;
        const raw = format === 'raw' || (!enveloped && this.RAW_STRING_KEYS.has(key) && typeof input === 'string');
        const value = enveloped ? input.value : input;
        // Unapproved raw settings are never applied, including legacy malformed config exports.
        if (raw && !this.RAW_STRING_KEYS.has(key)) continue;
        if ((enveloped && format !== 'json' && format !== 'raw')
          || (raw && typeof value !== 'string')
          || !validRestoreValue(key, type.kind, value)) {
          throw new Error(`数据项 ${key} 的结构无效`);
        }
        const safe = this.sanitizeValue(key, value);
        const serialized = raw ? String(safe) : JSON.stringify(safe);
        if (typeof serialized !== 'string' || serialized.length > (options.extended ? 20_000_000 : 2_000_000)) {
          throw new Error(`数据项 ${key} 无效或超过大小上限`);
        }
        validated.push({ key, serialized, ...type });
      }
      if (options.dryRun) return { success: true, message: `校验通过，可恢复 ${validated.length} 项` };

      const merge = options.mode === 'merge';
      const selected = merge ? validated.filter((entry) => !this.existsLocally(entry)) : validated;
      if (typeof indexedDB !== 'undefined' && selected.some((entry) => entry.kind)) {
        // The success flag here describes validation only. No previous copy has been touched.
        return { success: true, pending: true, entries: selected, merge, message: '校验通过，等待持久化确认' };
      }
      return this.applyLocalRestore(selected);
    } catch (error) {
      return { success: false, message: `恢复失败: ${error instanceof Error ? error.message : String(error)}` };
    }
  }

  private static existsLocally(entry: RestoreEntry): boolean {
    return localStorage.getItem(entry.key) !== null
      || (entry.kind === 'blob' && (readLargeTavernValue(entry.key) !== null || hasUnhydratedIdbRecord(entry.key)))
      || (entry.kind === 'session' && localStorage.getItem(`ycy_tavern_session_idb_${entry.cardId}`) === '1');
  }

  private static applyLocalRestore(entries: readonly RestoreEntry[]): RestoreResult {
    const previous = new Map<string, string | null>();
    const set = (key: string, value: string | null) => {
      const old = localStorage.getItem(key);
      if (old === value) return;
      if (!previous.has(key)) previous.set(key, old);
      if (value === null) localStorage.removeItem(key);
      else localStorage.setItem(key, value);
    };
    let failedKey = '';
    try {
      for (const entry of entries) {
        failedKey = entry.key;
        const value = entry.kind === 'branch'
          ? JSON.stringify(stampBranchLibrary(entry.cardId!, JSON.parse(entry.serialized)))
          : entry.serialized;
        set(entry.key, value);
        for (const meta of storageTimestampKeys(entry)) {
          const marker = meta.startsWith('ycy_tavern_session_idb_') || meta.startsWith('ycy_tavern_session_deleted_');
          set(meta, marker ? null : String(Math.max(Date.now(), Number(localStorage.getItem(meta) || 0) + 1)));
        }
      }
      resetLargeTavernStorageCache();
      resetBranchMemoryCache();
      invalidateCachedJsonRecord();
      return this.completed(entries.length);
    } catch {
      let rolledBack = true;
      for (const [key, old] of [...previous].reverse()) {
        try {
          if (localStorage.getItem(key) === old) continue;
          if (old === null) localStorage.removeItem(key);
          else localStorage.setItem(key, old);
        } catch { rolledBack = false; }
      }
      resetLargeTavernStorageCache();
      resetBranchMemoryCache();
      invalidateCachedJsonRecord();
      return { success: false, message: `恢复失败: ${failedKey} 未落盘${rolledBack ? '，已保留本机原数据' : '，浏览器未能完整回滚，请保留备份'}` };
    }
  }

  private static completed(count: number): RestoreResult {
    return { success: true, message: `成功恢复 ${count} 项核心数据（API Key 未导入）！页面即将刷新。` };
  }

  static async flushRestoredAsync(result: RestoreResult): Promise<RestoreResult> {
    if (!result.success || !result.pending || !result.entries) return result;
    let entries = result.entries;
    let failedKey = '';
    const stagedLocal = new Map<string, { old: string | null; applied: string }>();
    try {
      const repository = await exportTavernRepository();
      const sessions = new Map(repository.sessions.map((record) => [record.cardId, record]));
      const archives = new Map(repository.archives.map((record) => [record.cardId, record]));
      const branches = new Map(repository.branchLibraries.map((record) => [record.cardId, record]));
      const blobs = new Map(repository.kvBlobs.map((record) => [record.key, record]));
      if (result.merge) {
        entries = entries.filter((e) => !this.existsLocally(e)
          && !(e.kind === 'session' ? sessions.has(e.cardId!) : e.kind === 'archive' ? archives.has(e.cardId!)
            : e.kind === 'branch' ? branches.has(e.cardId!) : e.kind === 'blob' && blobs.has(e.key)));
      }
      const records: TavernRepositoryWrite[] = [];
      const metadata = new Map<RestoreEntry, number>();
      for (const entry of entries) {
        failedKey = entry.key;
        if (!entry.kind) {
          const old = localStorage.getItem(entry.key);
          localStorage.setItem(entry.key, entry.serialized);
          stagedLocal.set(entry.key, { old, applied: entry.serialized });
          continue;
        }
        const cardId = entry.cardId!;
        if (entry.kind === 'branch') {
          const library = stampBranchLibrary(cardId, { ...JSON.parse(entry.serialized), _storageRevision: branches.get(cardId)?.revision ?? 0 });
          records.push({ kind: 'branch', record: { cardId, library, revision: library._storageRevision } });
          continue;
        }
        const oldAt = entry.kind === 'session' ? sessions.get(cardId)?.updatedAt
          : entry.kind === 'archive' ? archives.get(cardId)?.updatedAt : blobs.get(entry.key)?.updatedAt;
        const updatedAt = Math.max(Date.now(), (oldAt || 0) + 1, ...storageTimestampKeys(entry).map((key) => (Number(localStorage.getItem(key)) || 0) + 1));
        metadata.set(entry, updatedAt);
        if (entry.kind === 'session') records.push({ kind: 'session', record: { cardId, messages: JSON.parse(entry.serialized), version: 1, updatedAt } });
        else if (entry.kind === 'archive') records.push({ kind: 'archive', record: { cardId, archives: JSON.parse(entry.serialized), version: 1, updatedAt } });
        else records.push({ kind: 'blob', record: { key: entry.key, value: entry.serialized, byteSize: new TextEncoder().encode(entry.serialized).byteLength, updatedAt } });
      }
      failedKey = entries.filter((entry) => entry.kind).map((entry) => entry.key).join('、');
      if (!await commitTavernRepositoryBatch(records)) throw new Error('IndexedDB 事务未提交');
      // The old mirrors were retained throughout the transaction. Updating them is now optional.
      for (const entry of entries) {
        if (!entry.kind) continue;
        try {
          if (entry.serialized.length <= LOCAL_STORAGE_MIRROR_MAX_CHARS && entry.kind !== 'branch') {
            try { localStorage.setItem(entry.key, entry.serialized); }
            catch { localStorage.removeItem(entry.key); }
          } else {
            localStorage.removeItem(entry.key);
          }
          for (const meta of storageTimestampKeys(entry)) {
            if (meta.startsWith('ycy_tavern_session_deleted_')) localStorage.removeItem(meta);
            else if (meta.startsWith('ycy_tavern_session_idb_')) localStorage.setItem(meta, '1');
            else localStorage.setItem(meta, String(metadata.get(entry)));
          }
        } catch {}
      }
      resetLargeTavernStorageCache();
      resetBranchMemoryCache();
      invalidateCachedJsonRecord();
      return this.completed(entries.length);
    } catch (error) {
      let rollbackOk = true;
      for (const [key, { old, applied }] of [...stagedLocal].reverse()) {
        try {
          if (localStorage.getItem(key) !== applied) continue;
          if (old === null) localStorage.removeItem(key);
          else localStorage.setItem(key, old);
        } catch { rollbackOk = false; }
      }
      resetLargeTavernStorageCache();
      resetBranchMemoryCache();
      invalidateCachedJsonRecord();
      return { success: false, message: `恢复失败: ${failedKey || entries.filter((entry) => entry.kind).map((entry) => entry.key).join('、')} — ${error instanceof Error ? error.message : String(error)}${rollbackOk ? '；已保留原数据' : '；本地回滚不完整'}` };
    }
  }
}
