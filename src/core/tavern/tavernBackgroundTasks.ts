/**
 * SillyTavern 1.19 `streaming-display.js` + `action-loader.js`
 * 后台流式任务迷你浮窗状态引擎（支持多任务并发、实时预览、折叠与一键中止）
 */

export type TavernBackgroundTaskStatus = 'running' | 'done' | 'stopped' | 'error';

export interface TavernBackgroundTask {
  id: string;
  label: string;
  status: TavernBackgroundTaskStatus;
  preview: string;
  startedAt: number;
  updatedAt: number;
  canStop: boolean;
}

interface InternalTask extends TavernBackgroundTask {
  onStop?: () => void;
  autoClearTimer?: ReturnType<typeof setTimeout>;
}

const taskMap = new Map<string, InternalTask>();
const listeners = new Set<(tasks: TavernBackgroundTask[]) => void>();

const snapshotTasks = (): TavernBackgroundTask[] => (
  Array.from(taskMap.values())
    .map(({ onStop: _onStop, autoClearTimer: _timer, ...pub }) => pub)
    .sort((a, b) => b.startedAt - a.startedAt)
);

const notify = () => {
  const snap = snapshotTasks();
  listeners.forEach((fn) => {
    try { fn(snap); } catch {}
  });
};

export const startTavernBackgroundTask = (params: {
  id: string;
  label: string;
  preview?: string;
  onStop?: () => void;
}): string => {
  const prev = taskMap.get(params.id);
  if (prev?.autoClearTimer) clearTimeout(prev.autoClearTimer);
  const now = Date.now();
  taskMap.set(params.id, {
    id: params.id,
    label: String(params.label || '后台任务执行中…').slice(0, 60),
    status: 'running',
    preview: String(params.preview || '').slice(0, 240),
    startedAt: now,
    updatedAt: now,
    canStop: typeof params.onStop === 'function',
    onStop: params.onStop,
  });
  notify();
  return params.id;
};

export const updateTavernBackgroundTask = (
  id: string,
  patch: { label?: string; preview?: string },
): void => {
  const task = taskMap.get(id);
  if (!task || task.status !== 'running') return;
  if (typeof patch.label === 'string' && patch.label.trim()) {
    task.label = patch.label.trim().slice(0, 60);
  }
  if (typeof patch.preview === 'string') {
    task.preview = patch.preview.slice(-240);
  }
  task.updatedAt = Date.now();
  notify();
};

export const finishTavernBackgroundTask = (
  id: string,
  status: 'done' | 'stopped' | 'error' = 'done',
  summary?: string,
  autoDismissMs = 2800,
): void => {
  const task = taskMap.get(id);
  if (!task) return;
  if (task.autoClearTimer) clearTimeout(task.autoClearTimer);
  task.status = status;
  task.canStop = false;
  task.onStop = undefined;
  if (typeof summary === 'string' && summary.trim()) {
    task.preview = summary.trim().slice(0, 240);
  }
  task.updatedAt = Date.now();
  if (autoDismissMs > 0) {
    task.autoClearTimer = setTimeout(() => {
      taskMap.delete(id);
      notify();
    }, autoDismissMs);
  }
  notify();
};

export const stopTavernBackgroundTask = (id: string): boolean => {
  const task = taskMap.get(id);
  if (!task || task.status !== 'running') return false;
  const stopper = task.onStop;
  finishTavernBackgroundTask(id, 'stopped', '已手动中止任务', 2000);
  try {
    stopper?.();
  } catch {}
  return true;
};

export const dismissTavernBackgroundTask = (id: string): void => {
  const task = taskMap.get(id);
  if (!task) return;
  if (task.autoClearTimer) clearTimeout(task.autoClearTimer);
  taskMap.delete(id);
  notify();
};

export const getTavernBackgroundTasks = (): TavernBackgroundTask[] => snapshotTasks();

export const subscribeTavernBackgroundTasks = (
  listener: (tasks: TavernBackgroundTask[]) => void,
): (() => void) => {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
};
