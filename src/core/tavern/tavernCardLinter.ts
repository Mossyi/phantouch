import { estimateTavernTokenCount } from './tavernMemory';
import type { TavernCharacterCard } from './tavernTypes';

/**
 * ST `CardRefinery` / `CharacterTools`：
 * 角色卡常驻 Token 占比剖析与结构健康体检（零网络开销、实时计算）。
 */

export interface TavernCardLintIssue {
  level: 'error' | 'warn' | 'tip';
  code: string;
  message: string;
}

export interface TavernCardAuditReport {
  score: number;
  permanentTokens: number;
  firstTurnTokens: number;
  totalTokens: number;
  breakdown: Array<{ label: string; tokens: number; permanent: boolean }>;
  issues: TavernCardLintIssue[];
}

export const auditTavernCharacterCard = (
  card: Partial<TavernCharacterCard>,
): TavernCardAuditReport => {
  const descTokens = estimateTavernTokenCount(card.description || '');
  const personalityTokens = estimateTavernTokenCount(card.personality || '');
  const scenarioTokens = estimateTavernTokenCount(card.scenario || '');
  const systemAddonTokens = estimateTavernTokenCount(card.systemPromptAddon || '')
    + estimateTavernTokenCount(card.postHistoryInstructions || '');
  const mesExamplesTokens = estimateTavernTokenCount(card.mesExamples || '');
  const firstMsgTokens = estimateTavernTokenCount(card.firstMessage || '');
  const altGreetingTokens = (card.alternateGreetings || []).reduce(
    (sum, g) => sum + estimateTavernTokenCount(g || ''),
    0,
  );
  const embeddedEntries = Array.isArray(card.worldBookEntries) ? card.worldBookEntries : [];
  const constantWbTokens = embeddedEntries
    .filter((e) => e.enabled && e.constant)
    .reduce((sum, e) => sum + estimateTavernTokenCount(e.content || ''), 0);
  const keywordWbTokens = embeddedEntries
    .filter((e) => e.enabled && !e.constant)
    .reduce((sum, e) => sum + estimateTavernTokenCount(e.content || ''), 0);

  const permanentTokens = descTokens + personalityTokens + scenarioTokens + systemAddonTokens + constantWbTokens;
  const firstTurnTokens = firstMsgTokens + mesExamplesTokens;
  const totalTokens = permanentTokens + firstTurnTokens + altGreetingTokens + keywordWbTokens;

  const breakdown: TavernCardAuditReport['breakdown'] = [
    { label: '角色描述 (Description)', tokens: descTokens, permanent: true },
    { label: '性格设定 (Personality)', tokens: personalityTokens, permanent: true },
    { label: '世界场景 (Scenario)', tokens: scenarioTokens, permanent: true },
    { label: '系统附加/后置指令', tokens: systemAddonTokens, permanent: true },
    { label: '常驻内置世界书', tokens: constantWbTokens, permanent: true },
    { label: '对话范例 (Examples)', tokens: mesExamplesTokens, permanent: false },
    { label: '首条开场白 (First Msg)', tokens: firstMsgTokens, permanent: false },
    { label: '备选开场白合计', tokens: altGreetingTokens, permanent: false },
    { label: '触发式内置世界书', tokens: keywordWbTokens, permanent: false },
  ].filter((row) => row.tokens > 0);

  const issues: TavernCardLintIssue[] = [];
  let score = 100;

  if (!card.name || !card.name.trim()) {
    issues.push({ level: 'error', code: 'missing_name', message: '缺少角色名称（Name）' });
    score -= 20;
  }
  if (descTokens + personalityTokens < 30) {
    issues.push({ level: 'warn', code: 'thin_profile', message: '角色描述与性格设定过短（< 30 tok），AI 较难稳定保持人设' });
    score -= 12;
  }
  if (!card.firstMessage || !card.firstMessage.trim()) {
    issues.push({ level: 'warn', code: 'missing_first_mes', message: '缺少首条开场白（First Message），新对话开局会缺乏文风锚点' });
    score -= 10;
  }
  if (permanentTokens > 3_200) {
    issues.push({
      level: 'warn',
      code: 'bloated_permanent',
      message: `常驻设定高达 ~${permanentTokens.toLocaleString()} tok（建议 < 2500 tok），可将低频背景拆入触发式世界书以省上下文`,
    });
    score -= 15;
  } else if (permanentTokens > 2_200) {
    issues.push({
      level: 'tip',
      code: 'heavy_permanent',
      message: `常驻设定约 ${permanentTokens.toLocaleString()} tok，在小上下文模型（8K/16K）下可能压缩历史轮数`,
    });
    score -= 5;
  }

  const combinedCore = `${card.description || ''}\n${card.personality || ''}\n${card.firstMessage || ''}`;
  if (combinedCore.trim() && !/\{\{\s*(?:char|user)\s*\}\}/i.test(combinedCore)) {
    issues.push({
      level: 'tip',
      code: 'no_macros',
      message: '未检测到 {{char}} / {{user}} 宏，使用标准宏可在更换玩家昵称或角色昵称时自动同步',
    });
    score -= 4;
  }

  const alts = (card.alternateGreetings || []).map((g) => g.trim()).filter(Boolean);
  if (alts.length > 0) {
    const normalizedSet = new Set(alts.map((g) => g.toLowerCase()));
    if (normalizedSet.size < alts.length) {
      issues.push({ level: 'warn', code: 'dup_greetings', message: '备选开场白中存在内容完全重复的条目' });
      score -= 6;
    }
  }

  if (/<script\b/i.test(combinedCore)) {
    issues.push({ level: 'error', code: 'unsafe_script', message: '设定正文中包含 <script> 标签，渲染时会被安全沙盒剥离' });
    score -= 15;
  }

  return {
    score: Math.max(0, Math.min(100, score)),
    permanentTokens,
    firstTurnTokens,
    totalTokens,
    breakdown,
    issues,
  };
};

/**
 * 导出精排角色卡设定集 Markdown 说明书（含常驻 Token 诊断、完整设定、开场白与内置世界书清单）。
 */
export const exportTavernCardAsMarkdownSheet = (card: Partial<TavernCharacterCard>): string => {
  const audit = auditTavernCharacterCard(card);
  const title = card.nickname ? `${card.name || '未命名角色'}（昵称：${card.nickname}）` : (card.name || '未命名角色');
  const lines: string[] = [
    `# ${title} · 角色卡设定说明书`,
    '',
    `> 版本：${card.characterVersion || '未标注'} · 常驻 Token：~${audit.permanentTokens} tok · 健康评分：${audit.score}/100`,
  ];
  if (card.tags && card.tags.length > 0) {
    lines.push(`> 标签：${card.tags.join(' / ')}`);
  }
  lines.push('');

  const addSection = (heading: string, body?: string) => {
    if (!body || !body.trim()) return;
    lines.push(`## ${heading}`, '', body.trim(), '');
  };

  addSection('角色描述 (Description)', card.description);
  addSection('性格设定 (Personality)', card.personality);
  addSection('世界与场景 (Scenario)', card.scenario);
  addSection('首条开场白 (First Message)', card.firstMessage);

  if (card.alternateGreetings && card.alternateGreetings.length > 0) {
    lines.push(`## 备用开场白 (${card.alternateGreetings.length} 条)`, '');
    card.alternateGreetings.forEach((g, idx) => {
      if (!g.trim()) return;
      lines.push(`### 备用开场白 #${idx + 1}`, '', g.trim(), '');
    });
  }

  addSection('对话范例 (Message Examples)', card.mesExamples);

  if (card.worldBookEntries && card.worldBookEntries.length > 0) {
    lines.push(`## 内置世界书词条 (${card.worldBookEntries.length} 条)`, '');
    card.worldBookEntries.forEach((entry, idx) => {
      const flag = entry.constant ? '🔵 常驻' : '🟢 触发';
      const kws = Array.isArray(entry.keywords) && entry.keywords.length > 0 ? entry.keywords.join(', ') : '无';
      lines.push(`- **#${idx + 1} ${entry.name || kws}**（${flag} · 关键词：\`${kws}\`）：${(entry.content || '').trim()}`);
    });
    lines.push('');
  }

  addSection('作者说明 (Creator Notes)', card.creatorNotes);
  return lines.join('\n').trim() + '\n';
};
