import React, { useEffect, useState } from 'react';
import { ChevronDown, ChevronUp, Square, X } from 'lucide-react';
import {
  dismissTavernBackgroundTask,
  getTavernBackgroundTasks,
  stopTavernBackgroundTask,
  subscribeTavernBackgroundTasks,
  type TavernBackgroundTask,
} from '../../core/tavern/tavernBackgroundTasks';

/**
 * ST 1.19 `streaming-display.js` + `action-loader.js`
 * 后台流式任务悬浮状态条（支持记忆总结 / 批量翻译 / 伴聊画图 / 字段构思实时进度预览与一键中止）
 */
export const TavernStreamingDisplayBar: React.FC = () => {
  const [tasks, setTasks] = useState<TavernBackgroundTask[]>(() => getTavernBackgroundTasks());
  const [minimized, setMinimized] = useState(false);

  useEffect(() => {
    setTasks(getTavernBackgroundTasks());
    return subscribeTavernBackgroundTasks(setTasks);
  }, []);

  if (tasks.length === 0) return null;

  return (
    <div
      data-streaming-display-bar="true"
      className="relative z-20 shrink-0 space-y-1 border-b border-indigo-100/90 bg-gradient-to-r from-indigo-50/95 via-white/95 to-pink-50/95 px-3 py-1.5 backdrop-blur-sm"
    >
      {tasks.map((task) => {
        const isRunning = task.status === 'running';
        const dotColor = isRunning
          ? 'bg-indigo-500 animate-pulse'
          : task.status === 'done'
            ? 'bg-emerald-500'
            : task.status === 'stopped'
              ? 'bg-amber-500'
              : 'bg-rose-500';
        return (
          <div key={task.id} className="space-y-1">
            <div className="flex items-center justify-between gap-2 text-[10.5px]">
              <div className="flex min-w-0 flex-1 items-center gap-1.5">
                <span className={`h-2 w-2 shrink-0 rounded-full ${dotColor}`} />
                <span className="truncate font-black text-slate-800">{task.label}</span>
              </div>
              <div className="flex shrink-0 items-center gap-1">
                {isRunning && task.canStop && (
                  <button
                    type="button"
                    onClick={() => stopTavernBackgroundTask(task.id)}
                    aria-label={`中止后台任务：${task.label}`}
                    className="inline-flex items-center gap-1 rounded-lg border border-rose-200 bg-rose-50 px-2 py-0.5 text-[9.5px] font-black text-rose-700 hover:bg-rose-100 active:scale-95"
                  >
                    <Square className="h-2.5 w-2.5 fill-current" />
                    中止
                  </button>
                )}
                {task.preview && (
                  <button
                    type="button"
                    onClick={() => setMinimized((v) => !v)}
                    aria-label={minimized ? '展开任务预览' : '折叠任务预览'}
                    className="rounded-lg p-0.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                  >
                    {minimized ? <ChevronDown className="h-3.5 w-3.5" /> : <ChevronUp className="h-3.5 w-3.5" />}
                  </button>
                )}
                {!isRunning && (
                  <button
                    type="button"
                    onClick={() => dismissTavernBackgroundTask(task.id)}
                    aria-label="关闭任务提示"
                    className="rounded-lg p-0.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>
            </div>
            {!minimized && task.preview && (
              <p className="line-clamp-2 rounded-lg bg-white/85 px-2 py-1 font-mono text-[9.5px] leading-relaxed text-slate-600 border border-indigo-100/70">
                {task.preview}
              </p>
            )}
          </div>
        );
      })}
    </div>
  );
};
