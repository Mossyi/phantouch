import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Check, Loader2, Sparkles, Swords, X } from 'lucide-react';
import type { TavernConnectionProfile } from '../../core/tavern/tavernConnectionProfiles';
import { estimateTavernTokenCount } from '../../core/tavern/tavernMemory';

export interface ModelArenaRunOutput {
  content: string;
  thinking?: string;
  modelLabel: string;
  latencyMs: number;
  error?: string;
}

export interface TavernModelArenaModalProps {
  open: boolean;
  onClose: () => void;
  currentModelLabel: string;
  profiles: TavernConnectionProfile[];
  initialPrompt: string;
  captureBattleGuard: () => (() => boolean) | null;
  onRunModel: (
    profileId: string | '__current__',
    prompt: string,
    signal: AbortSignal,
  ) => Promise<ModelArenaRunOutput>;
  onAdoptResult: (payload: {
    userPrompt: string;
    winner: ModelArenaRunOutput;
    runnerUp?: ModelArenaRunOutput;
    keepBothAsSwipes: boolean;
    isCurrent: () => boolean;
  }) => Promise<string | null>;
}

export const TavernModelArenaModal: React.FC<TavernModelArenaModalProps> = ({
  open,
  onClose,
  currentModelLabel,
  profiles,
  initialPrompt,
  captureBattleGuard,
  onRunModel,
  onAdoptResult,
}) => {
  const [prompt, setPrompt] = useState(initialPrompt);
  const [leftProfileId, setLeftProfileId] = useState<string>('__current__');
  const [rightProfileId, setRightProfileId] = useState<string>(() => profiles[0]?.id || '__current__');

  const [running, setRunning] = useState(false);
  const [adopting, setAdopting] = useState(false);
  const [status, setStatus] = useState<string | null>(null);
  const [battlePrompt, setBattlePrompt] = useState('');
  const [leftResult, setLeftResult] = useState<ModelArenaRunOutput | null>(null);
  const [rightResult, setRightResult] = useState<ModelArenaRunOutput | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const arenaRoundRef = useRef<{ userPrompt: string; isCurrent: () => boolean } | null>(null);
  const adoptingRef = useRef(false);

  useEffect(() => {
    if (open) setPrompt((prev) => prev || initialPrompt);
  }, [open, initialPrompt]);

  // The parent recreates the profile array during unrelated renders. Only closing ends a round.
  useEffect(() => {
    if (!open) {
      setRunning(false);
      adoptingRef.current = false;
      setAdopting(false);
      setBattlePrompt('');
      setLeftResult(null);
      setRightResult(null);
      setStatus(null);
    }
    return () => {
      abortRef.current?.abort();
      abortRef.current = null;
      arenaRoundRef.current = null;
    };
  }, [open]);

  if (!open) return null;

  const stopBattle = () => {
    abortRef.current?.abort();
    abortRef.current = null;
    setRunning(false);
  };
  const closeArena = () => {
    if (adoptingRef.current) return;
    stopBattle();
    arenaRoundRef.current = null;
    onClose();
  };

  const handleBattle = async () => {
    const cleanPrompt = prompt.trim();
    if (!cleanPrompt || abortRef.current || adoptingRef.current) return;
    const isCurrent = captureBattleGuard();
    if (!isCurrent) {
      setStatus('请等当前对话操作完成后再开始擂台');
      return;
    }
    const ctrl = new AbortController();
    const round = { userPrompt: cleanPrompt, isCurrent };
    abortRef.current = ctrl;
    arenaRoundRef.current = round;
    setStatus(null);
    setBattlePrompt(round.userPrompt);
    setRunning(true);
    setLeftResult(null);
    setRightResult(null);

    const runSide = async (
      pid: string,
      setter: React.Dispatch<React.SetStateAction<ModelArenaRunOutput | null>>,
    ) => {
      try {
        const res = await onRunModel(pid, round.userPrompt, ctrl.signal);
        if (!ctrl.signal.aborted && arenaRoundRef.current === round && round.isCurrent()) setter(res);
      } catch (err) {
        if (!ctrl.signal.aborted && arenaRoundRef.current === round && round.isCurrent()) {
          setter({
            content: '',
            modelLabel: pid === '__current__' ? currentModelLabel : (profiles.find((p) => p.id === pid)?.name || pid),
            latencyMs: 0,
            error: err instanceof Error ? err.message : '请求失败',
          });
        }
      }
    };

    await Promise.allSettled([
      runSide(leftProfileId, setLeftResult),
      runSide(rightProfileId, setRightResult),
    ]);
    if (abortRef.current === ctrl) {
      abortRef.current = null;
      setRunning(false);
      if (!round.isCurrent()) {
        setLeftResult(null);
        setRightResult(null);
        setStatus('对话已变化，请重新开始擂台');
      }
    }
  };

  const handleAdopt = async (winner: ModelArenaRunOutput, runnerUp?: ModelArenaRunOutput) => {
    if (abortRef.current || adoptingRef.current) return;
    const round = arenaRoundRef.current;
    if (!round?.isCurrent()) {
      setStatus('对话已变化，未采纳，请重新开始擂台');
      return;
    }
    adoptingRef.current = true;
    setAdopting(true);
    setStatus(null);
    try {
      const error = await onAdoptResult({
        ...round,
        winner, runnerUp,
        keepBothAsSwipes: Boolean(runnerUp),
      });
      if (arenaRoundRef.current !== round) return;
      if (error) setStatus(error);
      else onClose();
    } catch {
      if (arenaRoundRef.current === round) setStatus('未能保存采纳结果，请重试');
    } finally {
      adoptingRef.current = false;
      if (arenaRoundRef.current === round) setAdopting(false);
    }
  };

  const canAdoptLeft = Boolean(leftResult && !leftResult.error && leftResult.content.trim());
  const canAdoptRight = Boolean(rightResult && !rightResult.error && rightResult.content.trim());

  const canAdoptBoth = Boolean(canAdoptLeft && canAdoptRight && leftResult?.content.trim() !== rightResult?.content.trim());
  const modal = (
    <div
      className="fixed inset-0 z-[110] flex items-center justify-center bg-black/60 p-3 backdrop-blur-sm"
      onClick={closeArena}
    >
      <div
        className="flex max-h-[88vh] supports-[height:100dvh]:max-h-[88dvh] w-full max-w-2xl flex-col overflow-hidden rounded-3xl border border-pink-200 bg-white shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <header className="flex shrink-0 items-center justify-between gap-2 border-b border-pink-100 bg-gradient-to-r from-rose-50 via-white to-violet-50 px-4 py-3">
          <div className="min-w-0">
            <h3 className="flex items-center gap-1.5 text-sm font-black text-slate-800">
              <Swords className="h-4 w-4 text-rose-500" />
              多模型双通道 A/B 擂台（Model Arena）
            </h3>
            <p className="text-[10px] text-slate-500">同一句输入并发请求两路模型，对比文笔与速度后一键采纳或双保留为 Swipe。</p>
          </div>
          <button
            type="button"
            onClick={closeArena}
            aria-label="关闭模型擂台"
            className="rounded-xl border border-pink-100 bg-white p-1.5 text-slate-500 hover:text-slate-800"
          >
            <X className="h-4 w-4" />
          </button>
        </header>

        <div data-allow-scroll="true" className="min-h-0 flex-1 space-y-3 overflow-y-auto p-4">
          {status && <p role="status" className="rounded-xl bg-amber-50 p-2 text-[11px] text-amber-900">{status}</p>}
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            <label className="block rounded-xl border border-rose-200/80 bg-rose-50/40 p-2 text-[11px]">
              <span className="font-bold text-rose-700">🅰️ 左侧模型</span>
              <select
                value={leftProfileId}
                disabled={running || adopting}
                onChange={(e) => setLeftProfileId(e.target.value)}
                className="mt-1 w-full rounded-lg border border-rose-200 bg-white px-2 py-1 text-xs text-slate-800"
              >
                <option value="__current__">当前生效：{currentModelLabel}</option>
                {profiles.map((p) => (
                  <option key={p.id} value={p.id}>{p.name} ({p.model})</option>
                ))}
              </select>
            </label>
            <label className="block rounded-xl border border-violet-200/80 bg-violet-50/40 p-2 text-[11px]">
              <span className="font-bold text-violet-700">🅱️ 右侧挑战模型</span>
              <select
                value={rightProfileId}
                disabled={running || adopting}
                onChange={(e) => setRightProfileId(e.target.value)}
                className="mt-1 w-full rounded-lg border border-violet-200 bg-white px-2 py-1 text-xs text-slate-800"
              >
                <option value="__current__">当前生效：{currentModelLabel}</option>
                {profiles.map((p) => (
                  <option key={p.id} value={p.id}>{p.name} ({p.model})</option>
                ))}
              </select>
            </label>
          </div>

          <div>
            <textarea
              rows={2}
              disabled={adopting}
              value={prompt}
              onChange={(e) => setPrompt(e.target.value)}
              placeholder="输入本轮测试剧情或玩家台词…"
              className="w-full resize-none rounded-xl border border-slate-200 bg-slate-50/60 p-2.5 text-xs text-slate-800 outline-none focus:border-pink-400 focus:bg-white"
            />
            <div className="mt-1.5 flex items-center justify-between gap-2">
              <span className="text-[10px] text-slate-400">
                {profiles.length === 0 ? '提示：在 API 页保存多个连接方案后可跨厂商同场对比；当前也可同模型双抽对比。' : `已加载 ${profiles.length} 套连接方案`}
              </span>
              <div className="flex items-center gap-1.5">
                {running && (
                  <button
                    type="button"
                    onClick={stopBattle}
                    className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-1.5 text-[11px] font-bold text-rose-600"
                  >
                    中止
                  </button>
                )}
                <button
                  type="button"
                  disabled={running || adopting || !prompt.trim()}
                  onClick={() => void handleBattle()}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-rose-500 to-violet-600 px-3.5 py-1.5 text-xs font-black text-white shadow-sm disabled:opacity-50"
                >
                  {running ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Sparkles className="h-3.5 w-3.5" />}
                  {running ? '双路并发生成中…' : '⚔️ 开始双路对决'}
                </button>
              </div>
            </div>
          </div>

          {battlePrompt && (leftResult || rightResult || running) && (
            <p className="truncate text-[10px] text-slate-500" title={battlePrompt}>本轮输入：{battlePrompt}</p>
          )}
          {(leftResult || rightResult || running) && (
            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
              {([
                { side: 'left' as const, badge: '🅰️ 左侧', tone: 'rose', res: leftResult },
                { side: 'right' as const, badge: '🅱️ 右侧', tone: 'violet', res: rightResult },
              ]).map(({ side, badge, tone, res }) => (
                <div
                  key={side}
                  className={`flex flex-col rounded-2xl border p-2.5 ${
                    tone === 'rose' ? 'border-rose-200 bg-rose-50/30' : 'border-violet-200 bg-violet-50/30'
                  }`}
                >
                  <div className="mb-1.5 flex items-center justify-between gap-1 text-[10px]">
                    <span className={`truncate font-black ${tone === 'rose' ? 'text-rose-700' : 'text-violet-700'}`}>
                      {badge} · {res?.modelLabel || '等待回复…'}
                    </span>
                    {res && !res.error && (
                      <span className="shrink-0 rounded bg-white px-1.5 py-0.5 font-mono text-[9px] text-slate-500">
                        {(res.latencyMs / 1000).toFixed(1)}s · {estimateTavernTokenCount(res.content)}t
                      </span>
                    )}
                  </div>
                  <div data-allow-scroll="true" className="max-h-52 min-h-[96px] flex-1 overflow-y-auto whitespace-pre-wrap rounded-xl border border-white/80 bg-white/90 p-2 text-[11px] leading-relaxed text-slate-800">
                    {!res ? (
                      <span className="text-slate-400">生成中…</span>
                    ) : res.error ? (
                      <span className="text-rose-600">❌ {res.error}</span>
                    ) : (
                      res.content
                    )}
                  </div>
                  {res && !res.error && res.content.trim() && (
                    <button
                      type="button"
                      disabled={running || adopting}
                      onClick={() => void handleAdopt(res)}
                      className={`mt-2 inline-flex w-full items-center justify-center gap-1 rounded-xl py-1.5 text-[11px] font-black text-white ${
                        tone === 'rose' ? 'bg-rose-500 hover:bg-rose-600' : 'bg-violet-600 hover:bg-violet-700'
                      }`}
                    >
                      <Check className="h-3.5 w-3.5" /> 🏆 采纳{side === 'left' ? '左侧' : '右侧'}写入对话
                    </button>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>

        <footer className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-t border-pink-100 bg-slate-50/70 px-4 py-2.5">
          <span className="text-[10px] text-slate-500">采纳后会同时写入本轮用户输入与所选 AI 回复。</span>
          <div className="flex items-center gap-2">
            {canAdoptBoth && (
              <button
                type="button"
                disabled={running || adopting}
                onClick={() => void handleAdopt(leftResult!, rightResult!)}
                className="rounded-xl border border-pink-300 bg-pink-50 px-3 py-1.5 text-[11px] font-black text-pink-700 hover:bg-pink-100"
              >
                🔀 全部保留为双 Swipe
              </button>
            )}
            <button
              type="button"
              onClick={closeArena}
              className="rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-[11px] font-bold text-slate-600"
            >
              关闭
            </button>
          </div>
        </footer>
      </div>
    </div>
  );

  return typeof document !== 'undefined' ? createPortal(modal, document.body) : modal;
};
