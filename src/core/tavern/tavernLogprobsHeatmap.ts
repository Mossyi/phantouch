/**
 * ST `tokenprobs.js` 词元置信度热力图与整楼困惑度（Perplexity）分析器
 *
 * 将 OpenAI 兼容接口返回的逐词 logprob 转换为直观的四档置信色阶与困惑度评分，
 * 便于玩家一眼识别模型“犹豫 / 潜在幻觉”片段，并一键衔接分歧词重续。
 */

import type { TavernMessageTokenLogprob } from './tavernTypes';

export type LogprobHeatTier = 'high' | 'medium' | 'low' | 'risk';

export interface LogprobHeatToken {
  index: number;
  token: string;
  logprob: number;
  prob: number;
  pct: number;
  tier: LogprobHeatTier;
  /** Tailwind 背景+边框色类 */
  chipClass: string;
  topAlternatives: Array<{ token: string; pct: number }>;
}

export interface LogprobsHeatmapAnalysis {
  tokens: LogprobHeatToken[];
  tokenCount: number;
  avgConfidencePct: number;
  perplexity: number;
  lowConfidenceCount: number;
  riskTokenIndices: number[];
  qualityLabel: string;
}

const clampLogprob = (lp: number): number => {
  if (!Number.isFinite(lp)) return -10;
  return Math.min(0, Math.max(-20, lp));
};

export const classifyLogprobTier = (prob: number): { tier: LogprobHeatTier; chipClass: string } => {
  if (prob >= 0.75) {
    return { tier: 'high', chipClass: 'bg-emerald-100/80 text-emerald-950 border-emerald-200/80' };
  }
  if (prob >= 0.4) {
    return { tier: 'medium', chipClass: 'bg-amber-100/85 text-amber-950 border-amber-300/80' };
  }
  if (prob >= 0.15) {
    return { tier: 'low', chipClass: 'bg-orange-100/90 text-orange-950 border-orange-300' };
  }
  return { tier: 'risk', chipClass: 'bg-rose-200/90 text-rose-950 border-rose-400 font-semibold' };
};

export const analyzeLogprobsHeatmap = (
  rawTokens?: readonly TavernMessageTokenLogprob[] | null,
): LogprobsHeatmapAnalysis => {
  if (!Array.isArray(rawTokens) || rawTokens.length === 0) {
    return {
      tokens: [],
      tokenCount: 0,
      avgConfidencePct: 0,
      perplexity: 1,
      lowConfidenceCount: 0,
      riskTokenIndices: [],
      qualityLabel: '无数据',
    };
  }

  const tokens: LogprobHeatToken[] = [];
  let sumLogprob = 0;
  let sumProb = 0;
  let lowConfidenceCount = 0;
  const riskTokenIndices: number[] = [];

  for (let i = 0; i < rawTokens.length; i += 1) {
    const item = rawTokens[i];
    if (!item || typeof item.token !== 'string') continue;
    const lp = clampLogprob(Number(item.logprob));
    const prob = Math.exp(lp);
    const pct = Math.round(prob * 1000) / 10;
    const { tier, chipClass } = classifyLogprobTier(prob);
    sumLogprob += lp;
    sumProb += prob;
    if (tier === 'low' || tier === 'risk') lowConfidenceCount += 1;
    if (tier === 'risk') riskTokenIndices.push(tokens.length);

    const topAlternatives = Array.isArray(item.topLogprobs)
      ? item.topLogprobs.slice(0, 5).map((alt: { token: string; logprob: number }) => ({
          token: String(alt.token ?? ''),
          pct: Math.round(Math.exp(clampLogprob(Number(alt.logprob))) * 1000) / 10,
        }))
      : [];

    tokens.push({
      index: tokens.length,
      token: item.token,
      logprob: lp,
      prob,
      pct,
      tier,
      chipClass,
      topAlternatives,
    });
  }

  const n = tokens.length || 1;
  const avgConfidencePct = Math.round((sumProb / n) * 1000) / 10;
  const perplexity = Math.round(Math.exp(-sumLogprob / n) * 100) / 100;
  const qualityLabel =
    perplexity <= 1.35 ? '极稳确信'
      : perplexity <= 2.1 ? '流畅自然'
        : perplexity <= 3.5 ? '高创意发散'
          : '高波动/易幻觉';

  return {
    tokens,
    tokenCount: tokens.length,
    avgConfidencePct,
    perplexity,
    lowConfidenceCount,
    riskTokenIndices,
    qualityLabel,
  };
};
