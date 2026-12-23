export type TavernSyncOrigin = 'local' | 'remote';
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
 * 只抑制当前同步调用栈的回声。跨 await 的恢复写入必须显式传 origin。
 */
export const runWithoutSyncEcho = <T>(fn: () => T): T => {
  remoteRestoreDepth += 1;
  try {
    return fn();
  } finally {
    remoteRestoreDepth = Math.max(0, remoteRestoreDepth - 1);
  }
};

export const runWithoutSyncEchoAsync = async <T>(fn: () => Promise<T>): Promise<T> => {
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
  origin: TavernSyncOrigin = 'local',
) => {
  if (origin === 'remote' || remoteRestoreDepth > 0) return;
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
