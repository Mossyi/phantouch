export type TavernSyncItemKind = 'card' | 'session' | 'archive' | 'worldbooks' | 'presets';

export interface TavernSyncMutationDetail {
  kind: TavernSyncItemKind;
  id: string;
  action: 'upsert' | 'delete';
  timestamp: number;
}

export const TAVERN_SYNC_MUTATION_EVENT = 'ycy:tavern-sync-mutation';

let remoteRestoreDepth = 0;

/**
 * 在执行远端拉取恢复期间抑制回声上报，避免刚从 NAS 恢复的数据又立刻触发上传。
 */
export const runWithoutSyncEcho = async <T>(fn: () => Promise<T> | T): Promise<T> => {
  remoteRestoreDepth += 1;
  try {
    return await fn();
  } finally {
    remoteRestoreDepth = Math.max(0, remoteRestoreDepth - 1);
  }
};

export const isSuppressingSyncEcho = (): boolean => remoteRestoreDepth > 0;

export const emitTavernSyncMutation = (
  kind: TavernSyncItemKind,
  id = 'all',
  action: 'upsert' | 'delete' = 'upsert',
) => {
  if (remoteRestoreDepth > 0) return;
  if (typeof window === 'undefined' || typeof CustomEvent === 'undefined') return;
  try {
    const detail: TavernSyncMutationDetail = {
      kind,
      id,
      action,
      timestamp: Date.now(),
    };
    window.dispatchEvent(new CustomEvent<TavernSyncMutationDetail>(TAVERN_SYNC_MUTATION_EVENT, { detail }));
  } catch {
    // Non-fatal in headless/test environments.
  }
};
