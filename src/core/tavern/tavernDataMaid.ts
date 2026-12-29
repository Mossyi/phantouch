/**
 * ST 1.19 `data-maid.js` 存储空间体检与安全清理管家：
 * 专门面向移动端 WebView 有限的 localStorage 配额，扫描孤立存档、过期自动备份、
 * 世界书时序缓存、草稿与超大历史，按字节体积排序并支持安全勾选释放空间。
 */

import { removeLargeTavernValue } from './tavernLargeStorage';
import {
  deleteTavernArchiveRecord,
  deleteTavernBranchRecord,
  deleteTavernKvBlob,
  deleteTavernSessionRecord,
  listTavernRepositoryCardMeta,
} from './tavernChatRepository';
import { clearItemizedPromptSnapshots, TAVERN_ITEMIZED_PROMPTS_STORAGE_KEY } from './tavernPromptDebug';
import { resetWorldbookTimingState } from './tavernWorldbooks';

export type TavernDataMaidCategory =
  | 'orphan_session'
  | 'auto_backup'
  | 'draft'
  | 'timing_cache'
  | 'itemized_prompts'
  | 'vector_cache'
  | 'large_session';

export interface TavernDataMaidItem {
  id: string;
  storageKey: string;
  category: TavernDataMaidCategory;
  label: string;
  detail: string;
  bytes: number;
  safeToDelete: boolean;
  cardId?: string;
  storageBackend?: 'localStorage' | 'indexedDB';
  idbStore?: 'sessions' | 'archives' | 'branchLibraries' | 'kvBlobs';
}

export interface TavernDataMaidReport {
  totalLocalStorageBytes: number;
  totalIndexedDbBytes?: number;
  estimatedQuotaBytes: number;
  items: TavernDataMaidItem[];
  reclaimableBytes: number;
}

const utf16ByteLength = (str: string): number => str.length * 2;

export const formatBytesReadable = (bytes: number): string => {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
};

// 全局跨角色共享映射表（名称虽以 ycy_tavern_chat_ / ycy_tavern_group_ 开头，但并非单卡孤立数据，严禁误判为已删角色清理）
const NON_CARD_GLOBAL_KEYS = new Set([
  'ycy_tavern_chat_persona_lock_v1',
  'ycy_tavern_group_chat_settings_v1',
  'ycy_tavern_group_relations_v1',
  'ycy_tavern_group_template_v1',
  'ycy_tavern_chat_repository',
  'ycy_tavern_hw_audit_v1',
  'ycy_tavern_pinned_chats_v1',
  'ycy_tavern_card_image_prompts_v1',
  'ycy_tavern_auto_backups_v1',
  'ycy_tavern_haptics_enabled_v1',
  'ycy_tavern_wallpaper_filters_v1',
  'ycy_tavern_waifu_mode_v1',
  'ycy_tavern_card_revisions_v1',
  'ycy_tavern_input_history_v1',
  'ycy_tavern_chat_sysprompt_v1',
  'ycy_tavern_chat_example_overrides_v1',
  'ycy_tavern_chat_field_overrides_v1',
  'ycy_tavern_alt_descriptions_v1',
  'ycy_tavern_scene_audio_rules_v1',
  'ycy_tavern_hw_trigger_rules_v1',
  'ycy_tavern_chapters_v1',
  'ycy_tavern_rpg_enabled',
  'ycy_tavern_rpg_art',
  'ycy_tavern_rpg_art_auto',
]);

const KNOWN_CARD_PREFIXES: Array<{ prefix: string; category: TavernDataMaidCategory; label: string; isSessionBody?: boolean }> = [
  { prefix: 'ycy_tavern_chat_worldbooks_', category: 'orphan_session', label: '孤立会话世界书绑定' },
  { prefix: 'ycy_tavern_chat_', category: 'orphan_session', label: '孤立聊天记录', isSessionBody: true },
  { prefix: 'ycy_tavern_session_updated_', category: 'orphan_session', label: '孤立会话同步时间戳' },
  { prefix: 'ycy_tavern_session_idb_', category: 'orphan_session', label: '孤立会话冷存储标记' },
  { prefix: 'ycy_tavern_session_deleted_', category: 'orphan_session', label: '孤立会话删除标记' },
  { prefix: 'ycy_tavern_session_', category: 'orphan_session', label: '孤立聊天记录', isSessionBody: true },
  { prefix: 'ycy_tavern_archive_library_updated_', category: 'orphan_session', label: '孤立存档时间戳' },
  { prefix: 'ycy_tavern_archives_', category: 'orphan_session', label: '孤立聊天存档' },
  { prefix: 'ycy_tavern_memory_', category: 'orphan_session', label: '孤立长期记忆' },
  { prefix: 'ycy_tavern_branch_library_', category: 'orphan_session', label: '孤立分支树' },
  { prefix: 'ycy_tavern_branches_', category: 'orphan_session', label: '孤立分支树' },
  { prefix: 'ycy_tavern_author_note_', category: 'orphan_session', label: '孤立作者注释' },
  { prefix: 'ycy_tavern_notepad_v1_', category: 'orphan_session', label: '孤立剧情便签' },
  { prefix: 'ycy_tavern_objectives_v1_', category: 'orphan_session', label: '孤立剧情目标' },
  { prefix: 'ycy_tavern_scene_tracker_v1_', category: 'orphan_session', label: '孤立场景追踪' },
  { prefix: 'ycy_tavern_explicit_reset_', category: 'orphan_session', label: '孤立重开标记' },
  { prefix: 'ycy_tavern_scene_audio_', category: 'orphan_session', label: '孤立场景音效状态' },
  { prefix: 'ycy_tavern_rpg_slots_', category: 'orphan_session', label: '孤立 RPG 存档位' },
  { prefix: 'ycy_tavern_rpg_', category: 'orphan_session', label: '孤立 RPG 主存档' },
  { prefix: 'ycy_rpg_unlocked_endings_', category: 'orphan_session', label: '孤立 RPG 已解锁结局' },
  { prefix: 'ycy_tavern_stats_', category: 'orphan_session', label: '孤立角色数值' },
  { prefix: 'ycy_tavern_bookmarks_', category: 'orphan_session', label: '孤立消息书签' },
  { prefix: 'ycy_tavern_group_opts_', category: 'orphan_session', label: '孤立群聊选项' },
  { prefix: 'ycy_tavern_group_', category: 'orphan_session', label: '孤立群聊成员' },
  { prefix: 'ycy_tavern_immersive_group_', category: 'orphan_session', label: '孤立沉浸群聊设定' },
  { prefix: 'ycy_tavern_draft_', category: 'draft', label: '孤立输入草稿' },
  { prefix: 'ycy_tavern_auto_backups_v1_', category: 'auto_backup', label: '防误删自动备份' },
  { prefix: 'ycy_tavern_auto_backups_', category: 'auto_backup', label: '防误删自动备份' },
];

const KNOWN_CARD_PREFIXES_BY_LENGTH = [...KNOWN_CARD_PREFIXES].sort((a, b) => b.prefix.length - a.prefix.length);

const IDB_TS_SUFFIX = '__idb_ts';
const cardKeyCandidates = (key: string, value: string, live: ReadonlySet<string>) => {
  const isTimestamp = /^\d+$/.test(value);
  const get = (baseKey: string, metadata: boolean) => {
    const matched = KNOWN_CARD_PREFIXES_BY_LENGTH.flatMap((rule) => {
      if (!baseKey.startsWith(rule.prefix)) return [];
      const cardId = baseKey.slice(rule.prefix.length);
      if (!/^[a-zA-Z0-9_-]{1,160}$/.test(cardId)) return [];
      const prefix = rule.prefix;
      const marker = prefix === 'ycy_tavern_session_idb_';
      const time = prefix === 'ycy_tavern_session_deleted_' || prefix === 'ycy_tavern_session_updated_'
        || prefix === 'ycy_tavern_archive_library_updated_';
      if (live.has(cardId) || metadata || (marker ? value === '1' : time ? isTimestamp : !isTimestamp || prefix === 'ycy_tavern_draft_')) {
        return [{ rule, cardId, baseKey, metadata }];
      }
      return [];
    });
    // Wave 58: 当所有候选均已不在存活角色库中时，仅保留最长精确前缀，避免重叠前缀（如 ycy_tavern_chat_worldbooks_ 与 ycy_tavern_chat_）互相抵消导致孤立数据永远无法清理；若任一候选命中存活角色则保留全部候选以保证安全。
    if (matched.length > 1 && !matched.some((item) => live.has(item.cardId))) {
      const maxLen = matched[0].rule.prefix.length;
      return matched.filter((item) => item.rule.prefix.length === maxLen);
    }
    return matched;
  };
  const direct = get(key, false);
  if (!key.endsWith(IDB_TS_SUFFIX) || !isTimestamp) return direct;
  const baseKey = key.slice(0, -IDB_TS_SUFFIX.length);
  if (NON_CARD_GLOBAL_KEYS.has(baseKey)) return [];
  return [...direct, ...get(baseKey, true)];
};

export const scanTavernStorageDataMaid = (validCardIds: readonly string[] | null): TavernDataMaidReport => {
  if (typeof localStorage === 'undefined') {
    return { totalLocalStorageBytes: 0, estimatedQuotaBytes: 5 * 1024 * 1024, items: [], reclaimableBytes: 0 };
  }
  const validSet = new Set(validCardIds ?? []);
  let totalBytes = 0;
  const items: TavernDataMaidItem[] = [];

  for (let i = 0; i < localStorage.length; i += 1) {
    const key = localStorage.key(i);
    if (!key) continue;
    const val = localStorage.getItem(key) || '';
    const bytes = utf16ByteLength(key) + utf16ByteLength(val);
    totalBytes += bytes;

    if (key === 'ycy_tavern_wi_timing_v1' && bytes > 512) {
      items.push({
        id: `maid_${key}`,
        storageKey: key,
        category: 'timing_cache',
        label: '世界书时序状态缓存',
        detail: '记录各会话 sticky/cooldown 轮数，清理后重新计数',
        bytes,
        safeToDelete: true,
      });
      continue;
    }

    if (key === 'ycy_tavern_itemized_prompts_v1' && bytes > 512) {
      items.push({
        id: `maid_${key}`,
        storageKey: key,
        category: 'itemized_prompts',
        label: '历史 Prompt 检查器快照',
        detail: '用于回看历史消息的注入明细，清理不影响聊天正文',
        bytes,
        safeToDelete: true,
      });
      continue;
    }

    if (key.startsWith('ycy_tavern_vector_cache') && bytes > 1024) {
      items.push({
        id: `maid_${key}`,
        storageKey: key,
        category: 'vector_cache',
        label: '语义向量本地缓存',
        detail: '清理后下次对话会按需重建向量，不丢聊天记录',
        bytes,
        safeToDelete: true,
      });
      continue;
    }

    if (validCardIds === null || NON_CARD_GLOBAL_KEYS.has(key)) continue;
    const candidates = cardKeyCandidates(key, val, validSet);
    const owners = candidates.filter(({ cardId }) => validSet.has(cardId));
    // Multiple possible owners, including any live owner, make cleanup unsafe.
    if (candidates.length !== 1) continue;
    const { rule, cardId, metadata } = candidates[0];
    if (!owners.length) {
      items.push({
        id: `maid_${key}`, storageKey: key, category: rule.category,
        label: `${rule.label}（已删角色）`, detail: `角色 ID：${cardId.slice(0, 32)} 已不在角色库中`,
        bytes, safeToDelete: true, cardId,
      });
    } else if (rule.isSessionBody && !metadata && bytes >= 180 * 1024) {
      items.push({
        id: `maid_${key}`, storageKey: key, category: 'large_session',
        label: `超大聊天记录（${cardId.slice(0, 20)}）`,
        detail: '建议先导出 .jsonl 备份或开启新存档释放空间（默认不自动勾选）',
        bytes, safeToDelete: false, cardId,
      });
    }
  }

  items.sort((a, b) => b.bytes - a.bytes);
  const reclaimableBytes = items.filter((it) => it.safeToDelete).reduce((sum, it) => sum + it.bytes, 0);
  return {
    totalLocalStorageBytes: totalBytes,
    estimatedQuotaBytes: 5 * 1024 * 1024,
    items,
    reclaimableBytes,
  };
};

export const cleanTavernStorageKeys = (
  storageKeys: readonly string[],
  validCardIds: readonly string[] | null = null,
  explicitlySelectedLargeSessions: ReadonlySet<string> = new Set(),
): { removedCount: number; freedBytes: number } => {
  if (typeof localStorage === 'undefined') return { removedCount: 0, freedBytes: 0 };
  const live = new Set(validCardIds ?? []);
  const fresh = new Map(scanTavernStorageDataMaid(validCardIds).items.map((item) => [item.storageKey, item]));
  let removedCount = 0;
  let freedBytes = 0;
  for (const key of new Set(storageKeys)) {
    const item = fresh.get(key);
    if (!item || (!item.safeToDelete && !(item.category === 'large_session' && explicitlySelectedLargeSessions.has(key)))) continue;
    const val = localStorage.getItem(key);
    if (val === null) continue;
    const owner = item.cardId ? cardKeyCandidates(key, val, live)[0] : undefined;
    try {
      const prefix = owner?.rule.prefix;
      if (owner && !owner.metadata && (prefix === 'ycy_tavern_auto_backups_' || prefix === 'ycy_tavern_auto_backups_v1_' || prefix === 'ycy_tavern_immersive_group_')) {
        removeLargeTavernValue(owner.baseKey);
      } else {
        localStorage.removeItem(key);
      }
      if (key === TAVERN_ITEMIZED_PROMPTS_STORAGE_KEY) clearItemizedPromptSnapshots();
      if (key === 'ycy_tavern_wi_timing_v1') resetWorldbookTimingState();
      if (owner && !owner.metadata) {
        if (prefix === 'ycy_tavern_chat_' || prefix === 'ycy_tavern_session_idb_') void deleteTavernSessionRecord(owner.cardId);
        else if (prefix === 'ycy_tavern_archives_') void deleteTavernArchiveRecord(owner.cardId);
        else if (prefix === 'ycy_tavern_branch_library_') void deleteTavernBranchRecord(owner.cardId);
      }
      if (localStorage.getItem(key) === null) {
        freedBytes += utf16ByteLength(key) + utf16ByteLength(val);
        removedCount += 1;
      }
    } catch {}
  }
  return { removedCount, freedBytes };
};

export const scanTavernStorageDataMaidAsync = async (
  validCardIds: readonly string[] | null,
): Promise<TavernDataMaidReport> => {
  const baseReport = scanTavernStorageDataMaid(validCardIds);
  const items: TavernDataMaidItem[] = baseReport.items.map((it) => ({
    ...it,
    storageBackend: it.storageBackend || 'localStorage',
  }));
  let totalIndexedDbBytes = 0;

  try {
    const meta = await listTavernRepositoryCardMeta();
    totalIndexedDbBytes = meta.totalIndexedDbBytes;
    if (validCardIds !== null) {
      const validSet = new Set(validCardIds);
      for (const s of meta.sessions) {
        if (validSet.has(s.cardId)) continue;
        items.push({
          id: `maid_idb_session_${s.cardId}`,
          storageKey: `idb:sessions:${s.cardId}`,
          category: 'orphan_session',
          label: 'IndexedDB 孤立聊天记录（已删角色）',
          detail: `角色 ID：${s.cardId.slice(0, 32)} 已不在角色库中（冷存储）`,
          bytes: s.bytes,
          safeToDelete: true,
          cardId: s.cardId,
          storageBackend: 'indexedDB',
          idbStore: 'sessions',
        });
      }
      for (const a of meta.archives) {
        if (validSet.has(a.cardId)) continue;
        items.push({
          id: `maid_idb_archive_${a.cardId}`,
          storageKey: `idb:archives:${a.cardId}`,
          category: 'orphan_session',
          label: 'IndexedDB 孤立聊天存档（已删角色）',
          detail: `角色 ID：${a.cardId.slice(0, 32)} 已不在角色库中（冷存储）`,
          bytes: a.bytes,
          safeToDelete: true,
          cardId: a.cardId,
          storageBackend: 'indexedDB',
          idbStore: 'archives',
        });
      }
      for (const b of meta.branchLibraries) {
        if (validSet.has(b.cardId)) continue;
        items.push({
          id: `maid_idb_branch_${b.cardId}`,
          storageKey: `idb:branchLibraries:${b.cardId}`,
          category: 'orphan_session',
          label: 'IndexedDB 孤立分支树（已删角色）',
          detail: `角色 ID：${b.cardId.slice(0, 32)} 已不在角色库中（冷存储）`,
          bytes: b.bytes,
          safeToDelete: true,
          cardId: b.cardId,
          storageBackend: 'indexedDB',
          idbStore: 'branchLibraries',
        });
      }
      for (const blob of meta.kvBlobs) {
        if (NON_CARD_GLOBAL_KEYS.has(blob.key)) continue;
        const candidates = cardKeyCandidates(blob.key, '{}', validSet);
        if (candidates.length !== 1) continue;
        const { rule, cardId } = candidates[0];
        if (validSet.has(cardId)) continue;
        items.push({
          id: `maid_idb_blob_${blob.key}`,
          storageKey: `idb:kvBlobs:${blob.key}`,
          category: rule.category,
          label: `IndexedDB ${rule.label}（已删角色）`,
          detail: `角色 ID：${cardId.slice(0, 32)} 已不在角色库中（冷存储）`,
          bytes: blob.bytes,
          safeToDelete: true,
          cardId,
          storageBackend: 'indexedDB',
          idbStore: 'kvBlobs',
        });
      }
    }
  } catch {}

  items.sort((a, b) => b.bytes - a.bytes);
  const reclaimableBytes = items.filter((it) => it.safeToDelete).reduce((sum, it) => sum + it.bytes, 0);
  return {
    totalLocalStorageBytes: baseReport.totalLocalStorageBytes,
    totalIndexedDbBytes,
    estimatedQuotaBytes: baseReport.estimatedQuotaBytes,
    items,
    reclaimableBytes,
  };
};

export const cleanTavernStorageItemsAsync = async (
  storageKeys: readonly string[],
  validCardIds: readonly string[] | null = null,
  explicitlySelectedLargeSessions: ReadonlySet<string> = new Set(),
): Promise<{ removedCount: number; freedBytes: number }> => {
  const localKeys: string[] = [];
  const idbKeys: string[] = [];
  for (const key of new Set(storageKeys)) {
    if (key.startsWith('idb:')) idbKeys.push(key);
    else localKeys.push(key);
  }
  const localRes = cleanTavernStorageKeys(localKeys, validCardIds, explicitlySelectedLargeSessions);
  let removedCount = localRes.removedCount;
  let freedBytes = localRes.freedBytes;

  if (idbKeys.length > 0) {
    const freshAsync = await scanTavernStorageDataMaidAsync(validCardIds);
    const byKey = new Map(freshAsync.items.map((it) => [it.storageKey, it]));
    for (const key of idbKeys) {
      const item = byKey.get(key);
      if (!item || !item.safeToDelete) continue;
      try {
        let deleted = false;
        if (key.startsWith('idb:sessions:') && item.cardId) {
          deleted = await deleteTavernSessionRecord(item.cardId);
        } else if (key.startsWith('idb:archives:') && item.cardId) {
          deleted = await deleteTavernArchiveRecord(item.cardId);
        } else if (key.startsWith('idb:branchLibraries:') && item.cardId) {
          deleted = await deleteTavernBranchRecord(item.cardId);
        } else if (key.startsWith('idb:kvBlobs:')) {
          const blobKey = key.slice('idb:kvBlobs:'.length);
          deleted = await deleteTavernKvBlob(blobKey);
        }
        if (deleted) {
          removedCount += 1;
          freedBytes += item.bytes;
        }
      } catch {}
    }
  }
  return { removedCount, freedBytes };
};
