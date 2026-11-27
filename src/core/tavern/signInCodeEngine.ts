import {
  exportTavernRepository,
  saveTavernArchiveRecord,
  saveTavernBranchRecord,
  saveTavernSessionRecord,
} from './tavernChatRepository';
import { branchStorageRevision, stampBranchLibrary } from './tavernBranchMemory';
import { TAVERN_NOTEPAD_STORAGE_PREFIX, normalizeTavernNotepadState } from './tavernNotepad';
import { normalizeTavernJailbreakConfig, TAVERN_JAILBREAK_STORAGE_KEY } from './tavernJailbreak';
import {
  LARGE_TAVERN_STORAGE_KEYS,
  LOCAL_STORAGE_MIRROR_MAX_CHARS,
  getLargeTavernUpdatedAt,
  hasUnhydratedIdbRecord,
  readLargeTavernValue,
  resetLargeTavernStorageCache,
  writeLargeTavernValue,
  writeLargeTavernValueAsync,
} from './tavernLargeStorage';
import { invalidateCachedJsonRecord } from './tavernLazyStoreCache';

/** 安全提取酒馆会话 cardId，排除 ycy_tavern_chat_worldbooks_* 与 ycy_tavern_chat_persona_lock_v1 */
export const extractTavernChatSessionCardId = (key: string): string | null => {
  if (key === 'ycy_tavern_chat_persona_lock_v1' || key.startsWith('ycy_tavern_chat_worldbooks_')) {
    return null;
  }
  return key.match(/^ycy_tavern_chat_([a-zA-Z0-9_-]{1,160})$/)?.[1] ?? null;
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
    'ycy_tavern_wi_timing_v1',
    'ycy_tavern_stepped_thinking_v1',
    'ycy_tavern_ai_matches',
    'ycy_match_favorites_v1',
    'ycy_match_settings_v1',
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
      || /^ycy_tavern_immersive_group_[a-zA-Z0-9_-]{1,160}$/.test(key)
      || /^ycy_tavern_chat_worldbooks_[a-zA-Z0-9_-]{1,160}$/.test(key)
      || /^ycy_tavern_objectives_v1_[a-zA-Z0-9_-]{1,160}$/.test(key)
      || /^ycy_tavern_scene_tracker_v1_[a-zA-Z0-9_-]{1,160}$/.test(key);
  }

  private static redactSecrets(value: unknown, depth = 0): unknown {
    if (depth > 30) return null;
    if (Array.isArray(value)) return value.map((item) => this.redactSecrets(item, depth + 1));
    if (!value || typeof value !== 'object') return value;
    const clean: Record<string, unknown> = Object.create(null);
    const obj = value as Record<string, unknown>;
    const isLogprobEntry = typeof obj.logprob === 'number';
    for (const [field, item] of Object.entries(obj)) {
      if (['__proto__', 'prototype', 'constructor'].includes(field)) continue;
      const normalizedField = field.replace(/[-_\s]/g, '').toLowerCase();
      const isNonSecretTokenField = typeof item === 'boolean'
        || typeof item === 'number'
        || normalizedField.endsWith('tokens')
        || normalizedField.endsWith('tokenbudget')
        || normalizedField.endsWith('tokencount')
        || normalizedField.endsWith('tokencap')
        || normalizedField.endsWith('tokenlimit')
        || normalizedField === 'tokenspersec'
        || (isLogprobEntry && normalizedField === 'token');
      const isSecretField = !isNonSecretTokenField && (
        this.SECRET_FIELD_NAMES.has(normalizedField)
        || normalizedField.includes('apikey')
        || normalizedField.includes('token')
        || normalizedField.includes('secret')
        || normalizedField.includes('password')
        || normalizedField.includes('accesskey')
      );
      clean[field] = isSecretField
        ? ''
        : this.redactSecrets(item, depth + 1);
    }
    return clean;
  }

  private static sanitizeValue(key: string, value: unknown): unknown {
    const sanitized = this.redactSecrets(value);
    if (this.isNotepadKey(key)) return normalizeTavernNotepadState(sanitized);
    if (
      (key === 'ycy_llm_config' || key === 'ycy_dzmm_config' || key === 'ycy_tavern_image_config' || key === 'ycy_tavern_vector_config_v1')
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
    if (/tavern|chat_history|dzmm|bounty|hardware_lorebook/.test(key)) return 'tavern';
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
      if (!this.isBackupKey(key)) continue;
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
  ): {
    success: boolean;
    message: string;
    restoredLargeEntries?: Array<[string, string]>;
    restoredRepositoryEntries?: Array<{ kind: 'session' | 'archive' | 'branch'; cardId: string; serialized: string }>;
  } {
    try {
      let jsonStr = codeOrJson.trim();
      if (!jsonStr || jsonStr.length > (options.extended ? 50_000_000 : 5_000_000)) {
        return { success: false, message: '迁移码为空或超过 5 MB 安全限制。' };
      }

      // 若是 base64 则解码
      if (!jsonStr.startsWith('{')) {
        try {
          jsonStr = decodeURIComponent(escape(atob(jsonStr)));
        } catch {
          jsonStr = atob(jsonStr);
        }
      }

      const data = JSON.parse(jsonStr);
      if (!data.snapshot || typeof data.snapshot !== 'object' || Array.isArray(data.snapshot)) {
        return { success: false, message: '无效的赛博登录码凭据。' };
      }

      const entries = Object.entries(data.snapshot);
      if (entries.length > (options.extended ? 5000 : 500)) return { success: false, message: '迁移数据项过多，已拒绝恢复。' };
      const validated: Array<[string, string]> = [];
      for (const [key, value] of entries) {
        if (!this.isBackupKey(key)) continue;
        let serialized: string | undefined;
        if (
          value && typeof value === 'object' && !Array.isArray(value) &&
          '__ycyStorageFormat' in value && 'value' in value
        ) {
          const envelope = value as { __ycyStorageFormat?: unknown; value?: unknown };
          if (envelope.__ycyStorageFormat === 'raw') {
            if (!this.RAW_STRING_KEYS.has(key)) continue;
            serialized = String(this.sanitizeValue(key, envelope.value) ?? '');
          } else if (envelope.__ycyStorageFormat === 'json') {
            serialized = JSON.stringify(this.sanitizeValue(key, envelope.value));
          } else {
            continue;
          }
        } else if (this.RAW_STRING_KEYS.has(key) && typeof value === 'string') {
          // 兼容旧版迁移码中没有格式信封的纯字符串状态。
          serialized = value;
        } else {
          serialized = JSON.stringify(this.sanitizeValue(key, value));
        }
        if (typeof serialized !== 'string') continue;
        if (serialized.length > (options.extended ? 20_000_000 : 2_000_000)) {
          return { success: false, message: `数据项 ${key} 超过 2 MB 安全限制。` };
        }
        const mergeSessionId = extractTavernChatSessionCardId(key);
        const largeKeyExists = localStorage.getItem(key) !== null
          || readLargeTavernValue(key) !== null
          || hasUnhydratedIdbRecord(key)
          || (mergeSessionId !== null && localStorage.getItem(`ycy_tavern_session_idb_${mergeSessionId}`) === '1');
        if (options.mode !== 'merge' || !largeKeyExists) {
          const branchCardId = key.match(/^ycy_tavern_branch_library_([a-zA-Z0-9_-]{1,160})$/)?.[1];
          // An intentional restore must outrank a previous IndexedDB fallback.
          if (branchCardId && !options.dryRun) serialized = JSON.stringify(stampBranchLibrary(branchCardId, JSON.parse(serialized)));
          validated.push([key, serialized]);
        }
      }

      if (options.dryRun) return { success: true, message: `校验通过，可恢复 ${validated.length} 项` };

      const restoredRepositoryTimestampKeys = validated.flatMap(([key]) => {
        const sessionCardId = extractTavernChatSessionCardId(key);
        if (sessionCardId) return [`ycy_tavern_session_updated_${sessionCardId}`, `ycy_tavern_session_idb_${sessionCardId}`];
        const archiveCardId = key.match(/^ycy_tavern_archives_([a-zA-Z0-9_-]{1,160})$/)?.[1];
        return archiveCardId ? [`ycy_tavern_archive_library_updated_${archiveCardId}`] : [];
      });
      const largeKeySetForRollback = new Set<string>(LARGE_TAVERN_STORAGE_KEYS);
      const restoredLargeTsKeys = validated
        .filter(([key]) => largeKeySetForRollback.has(key) || key.startsWith('ycy_tavern_immersive_group_'))
        .map(([key]) => `${key}__idb_ts`);
      const restoredKeys = [...new Set([...validated.map(([key]) => key), ...restoredRepositoryTimestampKeys, ...restoredLargeTsKeys])];
      const previousValues = restoredKeys.map((key) => [key, localStorage.getItem(key)] as const);
      const restoredLargeEntries: Array<[string, string]> = [];
      const restoredRepositoryEntries: Array<{ kind: 'session' | 'archive' | 'branch'; cardId: string; serialized: string }> = [];
      try {
        const largeKeySet = new Set<string>(LARGE_TAVERN_STORAGE_KEYS);
        const hasIdb = typeof indexedDB !== 'undefined';
        const deferredLargePairs: Array<[string, string]> = [];
        for (const [key, serialized] of validated) {
          if (largeKeySet.has(key) || key.startsWith('ycy_tavern_immersive_group_')) {
            deferredLargePairs.push([key, serialized]);
            continue;
          }
          const sessionCardId = extractTavernChatSessionCardId(key);
          const archiveCardId = key.match(/^ycy_tavern_archives_([a-zA-Z0-9_-]{1,160})$/)?.[1];
          const branchCardId = key.match(/^ycy_tavern_branch_library_([a-zA-Z0-9_-]{1,160})$/)?.[1];
          const repoKind: 'session' | 'archive' | 'branch' | null = sessionCardId
            ? 'session'
            : archiveCardId
              ? 'archive'
              : branchCardId
                ? 'branch'
                : null;
          const repoCardId = sessionCardId || archiveCardId || branchCardId || '';
          if (repoKind && repoCardId && hasIdb && serialized.length > LOCAL_STORAGE_MIRROR_MAX_CHARS) {
            restoredRepositoryEntries.push({ kind: repoKind, cardId: repoCardId, serialized });
            try { localStorage.removeItem(key); } catch {}
            continue;
          }
          try {
            localStorage.setItem(key, serialized);
            if (sessionCardId) {
              try { localStorage.removeItem(`ycy_tavern_session_idb_${sessionCardId}`); } catch {}
              if (hasIdb) {
                restoredRepositoryEntries.push({ kind: 'session', cardId: sessionCardId, serialized });
              }
            } else if (archiveCardId && hasIdb) {
              restoredRepositoryEntries.push({ kind: 'archive', cardId: archiveCardId, serialized });
            } else if (branchCardId && hasIdb) {
              restoredRepositoryEntries.push({ kind: 'branch', cardId: branchCardId, serialized });
            }
          } catch (quotaErr) {
            if (repoKind && repoCardId && hasIdb) {
              restoredRepositoryEntries.push({ kind: repoKind, cardId: repoCardId, serialized });
              try { localStorage.removeItem(key); } catch {}
            } else {
              throw quotaErr;
            }
          }
        }
        for (const [key, serialized] of deferredLargePairs) {
          const res = writeLargeTavernValue(key, serialized);
          if (!res.persisted) throw new Error(`写入 ${key} 失败，本地存储空间不足`);
          restoredLargeEntries.push([key, serialized]);
        }
        const restoredAt = String(Date.now());
        for (const key of restoredRepositoryTimestampKeys) {
          if (key.startsWith('ycy_tavern_session_idb_')) continue;
          try { localStorage.setItem(key, restoredAt); } catch {}
        }
        if (restoredRepositoryEntries.length > 0 && !options.deferRepositoryFlush) {
          void SignInCodeEngine.flushRestoredRepositoryEntries(restoredRepositoryEntries).catch(() => undefined);
        }
        invalidateCachedJsonRecord();
      } catch (error) {
        for (const [key, previous] of previousValues) {
          try {
            if (previous === null) localStorage.removeItem(key);
            else localStorage.setItem(key, previous);
          } catch {}
        }
        resetLargeTavernStorageCache();
        invalidateCachedJsonRecord();
        throw error;
      }

      return {
        success: true,
        message: `成功恢复 ${validated.length} 项核心数据（API Key 未导入）！页面即将刷新。`,
        restoredLargeEntries,
        restoredRepositoryEntries,
      };
    } catch (e: any) {
      return { success: false, message: `恢复失败: ${e.message}` };
    }
  }

  private static async flushRestoredRepositoryEntries(
    entries: Array<{ kind: 'session' | 'archive' | 'branch'; cardId: string; serialized: string }>,
  ): Promise<void> {
    for (const entry of entries) {
      const parsed = JSON.parse(entry.serialized);
      if (entry.kind === 'session' && Array.isArray(parsed)) {
        const ok = await saveTavernSessionRecord(entry.cardId, parsed);
        if (ok) {
          try { localStorage.setItem(`ycy_tavern_session_idb_${entry.cardId}`, '1'); } catch {}
        }
      } else if (entry.kind === 'archive' && Array.isArray(parsed)) {
        await saveTavernArchiveRecord(entry.cardId, parsed);
      } else if (entry.kind === 'branch' && parsed && typeof parsed === 'object') {
        await saveTavernBranchRecord({
          cardId: entry.cardId,
          library: parsed,
          revision: Date.now(),
        });
      }
    }
  }

  static async flushRestoredAsync(result: {
    restoredLargeEntries?: Array<[string, string]>;
    restoredRepositoryEntries?: Array<{ kind: 'session' | 'archive' | 'branch'; cardId: string; serialized: string }>;
  }): Promise<void> {
    for (const [key, serialized] of result.restoredLargeEntries || []) {
      await writeLargeTavernValueAsync(key, serialized);
    }
    if (result.restoredRepositoryEntries?.length) {
      await this.flushRestoredRepositoryEntries(result.restoredRepositoryEntries);
    }
  }
}
