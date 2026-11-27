/**
 * ST Chat-Statistics / RP Session Writing Analytics (Wave 21)
 *
 * 区别于 /perf（延迟/吐字速度）和 /cost（API 花费）与 /inrep（套话体检）：
 * 聚焦角色扮演文学创作维度——玩家 vs AI 篇幅占比、对白率 vs 旁白描写比、
 * 最长精彩楼层、高频剧情意象词（Top 12 停用词过滤）、阅读时长估算与 Markdown 复盘报告导出。
 */

export interface TavernAnalyticsMessageInput {
  id?: string;
  role: string;
  content: string;
  timestamp?: number;
  pinnedToContext?: boolean;
  privateNote?: string;
  candidates?: string[];
  candidateReplies?: string[];
}

export interface WritingKeywordStat {
  word: string;
  count: number;
}

export interface TavernWritingAnalyticsReport {
  totalFloors: number;
  userFloors: number;
  assistantFloors: number;
  totalChars: number;
  userChars: number;
  assistantChars: number;
  userCharPercent: number;
  assistantCharPercent: number;
  avgUserChars: number;
  avgAssistantChars: number;
  dialogueChars: number;
  narrationChars: number;
  dialoguePercent: number;
  dialogueQuoteCount: number;
  estimatedReadMinutes: number;
  pinnedCount: number;
  multiSwipeFloors: number;
  totalSwipesGenerated: number;
  privateNotesCount: number;
  longestFloor: { floor: number; role: string; chars: number; preview: string } | null;
  topMotifs: WritingKeywordStat[];
  spanDays: number;
}

const DIALOGUE_REGEX = /「[^」\n]+」|『[^』\n]+』|“[^”\n]+”|"[^"\n]+"/g;

const STOP_WORDS = new Set([
  '一个', '没有', '自己', '什么', '不是', '已经', '现在', '这样', '那样', '时候', '觉得', '知道',
  '因为', '所以', '但是', '如果', '还是', '可以', '只是', '一下', '看着', '说道', '起来', '出来',
  '过来', '回去', '这么', '那么', '然后', '而且', '似乎', '仿佛', '忽然', '突然', '微微', '轻轻',
  'the', 'and', 'that', 'with', 'from', 'this', 'your', 'have', 'were', 'they', 'their', 'what',
  'into', 'about', 'there', 'would', 'could', 'should', 'while', 'where', 'which',
]);

export const computeTavernWritingAnalytics = (messages: readonly TavernAnalyticsMessageInput[]): TavernWritingAnalyticsReport => {
  const list = Array.isArray(messages) ? messages : [];
  let userFloors = 0;
  let assistantFloors = 0;
  let userChars = 0;
  let assistantChars = 0;
  let dialogueChars = 0;
  let dialogueQuoteCount = 0;
  let pinnedCount = 0;
  let multiSwipeFloors = 0;
  let totalSwipesGenerated = 0;
  let privateNotesCount = 0;
  let minTs = Number.POSITIVE_INFINITY;
  let maxTs = 0;
  let longestFloor: TavernWritingAnalyticsReport['longestFloor'] = null;

  const motifCounts = new Map<string, number>();

  for (let idx = 0; idx < list.length; idx += 1) {
    const m = list[idx];
    const text = String(m.content || '').trim();
    const len = text.length;
    if (m.role === 'user') {
      userFloors += 1;
      userChars += len;
    } else if (m.role === 'assistant') {
      assistantFloors += 1;
      assistantChars += len;
    }
    if (m.pinnedToContext) pinnedCount += 1;
    if (m.privateNote && m.privateNote.trim()) privateNotesCount += 1;
    const swipeArr = Array.isArray(m.candidateReplies) ? m.candidateReplies : m.candidates;
    const swipeLen = Array.isArray(swipeArr) ? swipeArr.length : 1;
    if (swipeLen > 1) {
      multiSwipeFloors += 1;
      totalSwipesGenerated += swipeLen;
    }
    if (typeof m.timestamp === 'number' && m.timestamp > 0) {
      if (m.timestamp < minTs) minTs = m.timestamp;
      if (m.timestamp > maxTs) maxTs = m.timestamp;
    }

    if (len > (longestFloor?.chars ?? -1)) {
      longestFloor = {
        floor: idx + 1,
        role: m.role,
        chars: len,
        preview: text.replace(/\s+/g, ' ').slice(0, 80),
      };
    }

    const quotes = text.match(DIALOGUE_REGEX) || [];
    dialogueQuoteCount += quotes.length;
    for (const q of quotes) {
      dialogueChars += Math.max(0, q.length - 2);
    }

    // Extract 2–4 char CJK tokens (by splitting around punctuation/common particles) + >=4 letter English words
    const cjkRuns = text.match(/[\u4e00-\u9fa5]{2,}/g) || [];
    for (const run of cjkRuns) {
      const subParts = run.split(/[的了是在和与就也都很着过把被给从向对为将让使把她他它你我]/).filter((p) => p.length >= 2 && p.length <= 4);
      for (const tok of subParts) {
        if (STOP_WORDS.has(tok)) continue;
        motifCounts.set(tok, (motifCounts.get(tok) || 0) + 1);
      }
    }
    const enWords = text.toLowerCase().match(/[a-z]{4,18}/g) || [];
    for (const w of enWords) {
      if (STOP_WORDS.has(w)) continue;
      motifCounts.set(w, (motifCounts.get(w) || 0) + 1);
    }
  }

  const totalChars = userChars + assistantChars;
  const userCharPercent = totalChars > 0 ? Math.round((userChars / totalChars) * 100) : 0;
  const assistantCharPercent = totalChars > 0 ? 100 - userCharPercent : 0;
  const clampedDialogue = Math.min(totalChars, dialogueChars);
  const narrationChars = Math.max(0, totalChars - clampedDialogue);
  const dialoguePercent = totalChars > 0 ? Math.round((clampedDialogue / totalChars) * 100) : 0;
  const estimatedReadMinutes = Math.max(1, Math.round(totalChars / 450));
  const spanDays = Number.isFinite(minTs) && maxTs > minTs
    ? Math.max(1, Math.ceil((maxTs - minTs) / 86_400_000))
    : (list.length > 0 ? 1 : 0);

  const topMotifs = [...motifCounts.entries()]
    .filter(([, count]) => count >= 2)
    .sort((a, b) => b[1] - a[1] || b[0].length - a[0].length)
    .slice(0, 12)
    .map(([word, count]) => ({ word, count }));

  return {
    totalFloors: list.length,
    userFloors,
    assistantFloors,
    totalChars,
    userChars,
    assistantChars,
    userCharPercent,
    assistantCharPercent,
    avgUserChars: userFloors > 0 ? Math.round(userChars / userFloors) : 0,
    avgAssistantChars: assistantFloors > 0 ? Math.round(assistantChars / assistantFloors) : 0,
    dialogueChars: clampedDialogue,
    narrationChars,
    dialoguePercent,
    dialogueQuoteCount,
    estimatedReadMinutes,
    pinnedCount,
    multiSwipeFloors,
    totalSwipesGenerated,
    privateNotesCount,
    longestFloor,
    topMotifs,
    spanDays,
  };
};

export const formatWritingAnalyticsMarkdown = (
  report: TavernWritingAnalyticsReport,
  charName: string,
): string => {
  const lines = [
    `# 📊 《${charName}》剧情创作统计复盘`,
    '',
    `- **总楼层**：${report.totalFloors} 楼（玩家 ${report.userFloors} / AI ${report.assistantFloors}）`,
    `- **总字数**：${report.totalChars.toLocaleString()} 字（约需阅读 ${report.estimatedReadMinutes} 分钟）`,
    `- **篇幅占比**：玩家 ${report.userCharPercent}%（均 ${report.avgUserChars} 字/楼） vs AI ${report.assistantCharPercent}%（均 ${report.avgAssistantChars} 字/楼）`,
    `- **文体分布**：对白占 ${report.dialoguePercent}%（共 ${report.dialogueQuoteCount} 句对白） / 旁白描写占 ${100 - report.dialoguePercent}%`,
    `- **精修印记**：已钉选上下文 ${report.pinnedCount} 楼 · 多候选重绘 ${report.multiSwipeFloors} 楼（累计 ${report.totalSwipesGenerated} 个版本） · 私人批注 ${report.privateNotesCount} 条`,
  ];
  if (report.longestFloor) {
    lines.push(`- **最长高光楼层**：#${report.longestFloor.floor}（${report.longestFloor.chars} 字）—「${report.longestFloor.preview}…」`);
  }
  if (report.topMotifs.length > 0) {
    lines.push('', '## 🔖 高频意象与关键词', '');
    lines.push(report.topMotifs.map((m) => `\`${m.word}\` ×${m.count}`).join(' · '));
  }
  return lines.join('\n');
};
