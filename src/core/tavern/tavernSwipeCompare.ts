/**
 * ST Swipe A/B Side-by-Side Comparator (Wave 21)
 *
 * 为多候选回复（Swipes）提供行/句级 LCS 差异对比、相似度评估、字数/对白/段落/思考链指标对比，
 * 让用户在多版本间快速甄选最佳演绎并一键采纳。
 */

export interface SwipeCandidateMetrics {
  index: number;
  charCount: number;
  paragraphCount: number;
  dialogueQuoteCount: number;
  dialogueRatio: number;
  thinkingCharCount: number;
  modelName?: string;
  durationMs?: number;
  completionTokens?: number;
}

export interface SwipeDiffHunk {
  type: 'equal' | 'added' | 'removed';
  text: string;
}

export interface SwipeComparisonResult {
  metricsA: SwipeCandidateMetrics;
  metricsB: SwipeCandidateMetrics;
  similarityPercent: number;
  charDelta: number;
  dialogueDelta: number;
  hunks: SwipeDiffHunk[];
  addedSegments: number;
  removedSegments: number;
}

const DIALOGUE_QUOTE_REGEX = /「[^」\n]+」|『[^』\n]+』|“[^”\n]+”|"[^"\n]+"/g;

export const computeSwipeMetrics = (
  text: string,
  index: number,
  info?: {
    thinking?: string;
    model?: string;
    durationMs?: number;
    usage?: { completionTokens?: number };
  } | null,
): SwipeCandidateMetrics => {
  const clean = String(text || '');
  const trimmed = clean.trim();
  const charCount = trimmed.length;
  const paragraphs = trimmed ? trimmed.split(/\n+/).map((p) => p.trim()).filter(Boolean) : [];
  const matches = trimmed.match(DIALOGUE_QUOTE_REGEX) || [];
  const dialogueChars = matches.reduce((sum, m) => sum + Math.max(0, m.length - 2), 0);
  const dialogueRatio = charCount > 0 ? Math.min(100, Math.round((dialogueChars / charCount) * 100)) : 0;

  return {
    index,
    charCount,
    paragraphCount: paragraphs.length,
    dialogueQuoteCount: matches.length,
    dialogueRatio,
    thinkingCharCount: String(info?.thinking || '').trim().length,
    modelName: info?.model || undefined,
    durationMs: typeof info?.durationMs === 'number' ? info.durationMs : undefined,
    completionTokens: typeof info?.usage?.completionTokens === 'number' ? info.usage.completionTokens : undefined,
  };
};

/** 将正文拆分为细粒度句/行片段，便于中英文精准 Diff */
export const splitSwipeIntoDiffSegments = (text: string): string[] => {
  const normalized = String(text || '').replace(/\r\n/g, '\n').trim();
  if (!normalized) return [];
  const lines = normalized.split('\n');
  const segments: string[] = [];
  for (const line of lines) {
    const t = line.trim();
    if (!t) continue;
    const parts = t.split(/(?<=[。！？!?；;…])/).map((s) => s.trim()).filter(Boolean);
    if (parts.length > 0) {
      segments.push(...parts);
    } else {
      segments.push(t);
    }
  }
  return segments.slice(0, 260);
};

export const compareTavernSwipes = (
  textA: string,
  textB: string,
  indexA = 0,
  indexB = 1,
  infoA?: { thinking?: string; model?: string; durationMs?: number; usage?: { completionTokens?: number } } | null,
  infoB?: { thinking?: string; model?: string; durationMs?: number; usage?: { completionTokens?: number } } | null,
): SwipeComparisonResult => {
  const metricsA = computeSwipeMetrics(textA, indexA, infoA);
  const metricsB = computeSwipeMetrics(textB, indexB, infoB);

  const segA = splitSwipeIntoDiffSegments(textA);
  const segB = splitSwipeIntoDiffSegments(textB);
  const m = segA.length;
  const n = segB.length;

  // Classic DP LCS on sentence segments
  const dp: number[][] = Array.from({ length: m + 1 }, () => new Array<number>(n + 1).fill(0));
  for (let i = m - 1; i >= 0; i -= 1) {
    for (let j = n - 1; j >= 0; j -= 1) {
      if (segA[i] === segB[j]) {
        dp[i][j] = dp[i + 1][j + 1] + 1;
      } else {
        dp[i][j] = dp[i + 1][j] >= dp[i][j + 1] ? dp[i + 1][j] : dp[i][j + 1];
      }
    }
  }

  const hunks: SwipeDiffHunk[] = [];
  let i = 0;
  let j = 0;
  let equalCount = 0;
  let addedSegments = 0;
  let removedSegments = 0;

  while (i < m && j < n) {
    if (segA[i] === segB[j]) {
      hunks.push({ type: 'equal', text: segA[i] });
      equalCount += 1;
      i += 1;
      j += 1;
    } else if (dp[i + 1][j] >= dp[i][j + 1]) {
      hunks.push({ type: 'removed', text: segA[i] });
      removedSegments += 1;
      i += 1;
    } else {
      hunks.push({ type: 'added', text: segB[j] });
      addedSegments += 1;
      j += 1;
    }
  }
  while (i < m) {
    hunks.push({ type: 'removed', text: segA[i] });
    removedSegments += 1;
    i += 1;
  }
  while (j < n) {
    hunks.push({ type: 'added', text: segB[j] });
    addedSegments += 1;
    j += 1;
  }

  // Fallback character-bigram Jaccard if sentence-level equality is 0 (common when prose is paraphrased)
  let similarityPercent = 0;
  if (m === 0 && n === 0) {
    similarityPercent = 100;
  } else if (equalCount > 0) {
    similarityPercent = Math.round(((2 * equalCount) / (m + n)) * 100);
  } else {
    const bigrams = (s: string) => {
      const compact = s.replace(/\s+/g, '');
      const set = new Set<string>();
      for (let k = 0; k < compact.length - 1; k += 1) {
        set.add(compact.slice(k, k + 2));
      }
      return set;
    };
    const setA = bigrams(textA);
    const setB = bigrams(textB);
    let inter = 0;
    for (const bg of setA) {
      if (setB.has(bg)) inter += 1;
    }
    const union = setA.size + setB.size - inter;
    similarityPercent = union > 0 ? Math.round((inter / union) * 100) : 0;
  }

  return {
    metricsA,
    metricsB,
    similarityPercent: Math.max(0, Math.min(100, similarityPercent)),
    charDelta: metricsB.charCount - metricsA.charCount,
    dialogueDelta: metricsB.dialogueQuoteCount - metricsA.dialogueQuoteCount,
    hunks,
    addedSegments,
    removedSegments,
  };
};
