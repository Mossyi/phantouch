/**
 * ST 1.19 `data-maid.js` 存储空间体检与安全清理管家：
 * 专门面向移动端 WebView 有限的 localStorage 配额，扫描孤立存档、过期自动备份、
 * 世界书时序缓存、草稿与超大历史，按字节体积排序并支持安全勾选释放空间。
 */

import { removeLargeTavernValue } from './tavernLargeStorage';
import {
  deleteTavernArchiveRecord,
  deleteTavernBranchRecord,
  deleteTavernSessionRecord,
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
}

export interface TavernDataMaidReport {
  totalLocalStorageBytes: number;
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
  'ycy_tavern_chat_repository',
  'ycy_tavern_hw_audit_v1',
  'ycy_tavern_pinned_chats_v1',
  'ycy_tavern_card_image_prompts_v1',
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
  { prefix: 'ycy_tavern_stats_', category: 'orphan_session', label: '孤立角色数值' },
  { prefix: 'ycy_tavern_bookmarks_', category: 'orphan_session', label: '孤立消息书签' },
  { prefix: 'ycy_tavern_group_opts_', category: 'orphan_session', label: '孤立群聊选项' },
  { prefix: 'ycy_tavern_group_', category: 'orphan_session', label: '孤立群聊成员' },
  { prefix: 'ycy_tavern_immersive_group_', category: 'orphan_session', label: '孤立沉浸群聊设定' },
  { prefix: 'ycy_tavern_draft_', category: 'draft', label: '孤立输入草稿' },
  { prefix: 'ycy_tavern_auto_backups_v1_', category: 'auto_backup', label: '防误删自动备份' },
  { prefix: 'ycy_tavern_auto_backups_', category: 'auto_backup', label: '防误删自动备份' },
];

export const scanTavernStorageDataMaid = (validCardIds: readonly string[]): TavernDataMaidReport => {
  if (typeof localStorage === 'undefined') {
    return { totalLocalStorageBytes: 0, estimatedQuotaBytes: 5 * 1024 * 1024, items: [], reclaimableBytes: 0 };
  }
  const validSet = new Set(validCardIds);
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

    if (key === 'ycy_tavern_auto_backups_v1') {
      items.push({
        id: `maid_${key}`,
        storageKey: key,
        category: 'auto_backup',
        label: '防误删滚动自动备份栈',
        detail: '保存删除/覆盖前的最近 5 份恢复点',
        bytes,
        safeToDelete: true,
      });
      continue;
    }

    let matchedPrefix = false;
    const baseKey = key.endsWith('__idb_ts') ? key.slice(0, -'__idb_ts'.length) : key;
    if (NON_CARD_GLOBAL_KEYS.has(baseKey)) {
      continue;
    }
    for (const rule of KNOWN_CARD_PREFIXES) {
      if (!baseKey.startsWith(rule.prefix)) continue;
      matchedPrefix = true;
      const cardId = baseKey.slice(rule.prefix.length);
      if (cardId && !validSet.has(cardId)) {
        items.push({
          id: `maid_${key}`,
          storageKey: key,
          category: rule.category,
          label: `${rule.label}（已删角色）`,
          detail: `角色 ID：${cardId.slice(0, 32)} 已不在角色库中`,
          bytes,
          safeToDelete: true,
          cardId,
        });
      } else if (rule.isSessionBody && !key.endsWith('__idb_ts') && bytes >= 180 * 1024) {
        items.push({
          id: `maid_${key}`,
          storageKey: key,
          category: 'large_session',
          label: `超大聊天记录（${cardId.slice(0, 20)}）`,
          detail: '建议先导出 .jsonl 备份或开启新存档释放空间（默认不自动勾选）',
          bytes,
          safeToDelete: false,
          cardId,
        });
      }
      break;
    }
    if (!matchedPrefix && key.startsWith('ycy_tavern_draft_') && bytes > 0) {
      items.push({
        id: `maid_${key}`,
        storageKey: key,
        category: 'draft',
        label: '未发送输入草稿',
        detail: key,
        bytes,
        safeToDelete: true,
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

export const cleanTavernStorageKeys = (storageKeys: readonly string[]): { removedCount: number; freedBytes: number } => {
  if (typeof localStorage === 'undefined') return { removedCount: 0, freedBytes: 0 };
  let removedCount = 0;
  let freedBytes = 0;
  for (const key of storageKeys) {
    if (!key || !key.startsWith('ycy_tavern_')) continue;
    const baseKey = key.endsWith('__idb_ts') ? key.slice(0, -'__idb_ts'.length) : key;
    if (NON_CARD_GLOBAL_KEYS.has(baseKey)) continue;
    const val = localStorage.getItem(key);
    if (val === null) continue;
    freedBytes += utf16ByteLength(key) + utf16ByteLength(val);
    try {
      if (baseKey.startsWith('ycy_tavern_auto_backups_') || baseKey.startsWith('ycy_tavern_immersive_group_')) {
        removeLargeTavernValue(baseKey);
      } else {
        localStorage.removeItem(key);
      }
      if (baseKey === TAVERN_ITEMIZED_PROMPTS_STORAGE_KEY) {
        clearItemizedPromptSnapshots();
      }
      if (baseKey === 'ycy_tavern_wi_timing_v1') {
        resetWorldbookTimingState();
      }
      if (baseKey.startsWith('ycy_tavern_chat_') && !baseKey.startsWith('ycy_tavern_chat_worldbooks_')) {
        const cid = baseKey.slice('ycy_tavern_chat_'.length);
        if (cid) void deleteTavernSessionRecord(cid).catch(() => undefined);
      } else if (baseKey.startsWith('ycy_tavern_session_idb_')) {
        const cid = baseKey.slice('ycy_tavern_session_idb_'.length);
        if (cid) void deleteTavernSessionRecord(cid).catch(() => undefined);
      } else if (baseKey.startsWith('ycy_tavern_archives_')) {
        const cid = baseKey.slice('ycy_tavern_archives_'.length);
        if (cid) void deleteTavernArchiveRecord(cid).catch(() => undefined);
      } else if (baseKey.startsWith('ycy_tavern_branch_library_')) {
        const cid = baseKey.slice('ycy_tavern_branch_library_'.length);
        if (cid) void deleteTavernBranchRecord(cid).catch(() => undefined);
      }
      removedCount += 1;
    } catch {}
  }
  return { removedCount, freedBytes };
};
