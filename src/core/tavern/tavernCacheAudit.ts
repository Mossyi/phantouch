export type CacheAuditSeverity = 'high' | 'medium' | 'info';

export interface TavernCacheAuditFinding {
  id: string;
  severity: CacheAuditSeverity;
  source: string;
  token: string;
  title: string;
  suggestion: string;
}

export interface TavernCacheAuditReport {
  score: number;
  grade: 'A' | 'B' | 'C' | 'D';
  highCount: number;
  mediumCount: number;
  infoCount: number;
  estimatedWasteHint: string;
  findings: TavernCacheAuditFinding[];
}

export interface TavernCacheAuditInput {
  systemPrompt?: string;
  presetEntries?: Array<{
    name: string;
    enabled: boolean;
    position: string;
    content: string;
  }>;
  authorNote?: {
    enabled?: boolean;
    text?: string;
    position?: string;
  };
  worldbookMatches?: Array<{
    bookName: string;
    entryName: string;
    constant?: boolean;
    position?: string;
    content: string;
  }>;
  enablePromptCache?: boolean;
  modelId?: string;
}

const VOLATILE_TIME_PATTERNS: Array<{ re: RegExp; token: string; label: string }> = [
  { re: /\{\{\s*(?:time|isotime|time_UTC[+-]?\d*)\s*\}\}/i, token: '{{time}}', label: '实时分钟级时间宏' },
  { re: /\{\{\s*idle_duration\s*\}\}/i, token: '{{idle_duration}}', label: '空闲时长宏（每轮变化）' },
  { re: /\{\{\s*datetimeformat\b[^}]*\}\}/i, token: '{{datetimeformat}}', label: '动态格式化时间宏' },
];

const VOLATILE_RNG_PATTERNS: Array<{ re: RegExp; token: string; label: string }> = [
  { re: /\{\{\s*random\s*(?:::|:)[^}]+\}\}/i, token: '{{random}}', label: '非确定性随机抽取宏' },
  { re: /\{\{\s*roll\s*(?:::|:)[^}]+\}\}/i, token: '{{roll}}', label: '实时掷骰宏' },
];

const VOLATILE_LAST_MSG_PATTERNS: Array<{ re: RegExp; token: string; label: string }> = [
  { re: /\{\{\s*(?:lastMessage|lastUserMessage|lastCharMessage|lastMessageId|lastSwipeId)\s*\}\}/i, token: '{{lastMessage*}}', label: '末条消息引用宏' },
];

/**
 * ST 1.19+ Prompt Cache 断点健康体检仪：
 * 扫描位于历史缓存断点之前的静态前缀（系统提示词、前置预设条目、蓝灯常驻世界书等），
 * 识别每轮都会破坏 Claude / Gemini / DeepSeek / OpenRouter 前缀缓存的“缓存杀手”。
 */
export const auditTavernPromptCache = (input: TavernCacheAuditInput): TavernCacheAuditReport => {
  const findings: TavernCacheAuditFinding[] = [];
  const seen = new Set<string>();

  const pushFinding = (f: Omit<TavernCacheAuditFinding, 'id'>) => {
    const key = `${f.severity}::${f.source}::${f.token}`;
    if (seen.has(key)) return;
    seen.add(key);
    findings.push({ id: `ca_${findings.length + 1}`, ...f });
  };

  const scanStaticText = (source: string, text: string) => {
    if (!text || !text.trim()) return;
    for (const p of VOLATILE_TIME_PATTERNS) {
      if (p.re.test(text)) {
        pushFinding({
          severity: 'high',
          source,
          token: p.token,
          title: `${source} 中包含 ${p.label}（${p.token}）`,
          suggestion: '该宏每分钟/每轮都在变，会直接击穿前缀缓存。建议改移至聊天内 @D0 / @D1 深度注入，或仅保留日期 {{date}}。',
        });
      }
    }
    for (const p of VOLATILE_RNG_PATTERNS) {
      if (p.re.test(text)) {
        pushFinding({
          severity: 'high',
          source,
          token: p.token,
          title: `${source} 中包含 ${p.label}（${p.token}）`,
          suggestion: '前缀区每次随机出不同文本会导致 100% 缓存失效。建议改用按会话稳定的 {{pick::...}}，或挪到 @D0 尾注。',
        });
      }
    }
    for (const p of VOLATILE_LAST_MSG_PATTERNS) {
      if (p.re.test(text)) {
        pushFinding({
          severity: 'high',
          source,
          token: p.token,
          title: `${source} 中包含 ${p.label}（${p.token}）`,
          suggestion: '引用最新楼层的宏放在顶部系统区会让整段设定每轮重算计费，建议移至聊天内 @D0 深度注入。',
        });
      }
    }
  };

  if (input.systemPrompt) {
    scanStaticText('系统主提示词', input.systemPrompt);
  }

  for (const entry of input.presetEntries || []) {
    if (!entry.enabled) continue;
    if (entry.position === 'before_system' || entry.position === 'after_system') {
      scanStaticText(`预设「${entry.name || '未命名'}」`, entry.content);
    }
  }

  const topDynamicLore: string[] = [];
  for (const match of input.worldbookMatches || []) {
    const isTopPos = match.position === 'before_char' || match.position === 'after_char' || match.position === 'top';
    if (match.constant || isTopPos) {
      scanStaticText(`世界书「${match.entryName}」`, match.content);
    }
    if (!match.constant && isTopPos) {
      topDynamicLore.push(match.entryName);
    }
  }

  if (topDynamicLore.length >= 2) {
    pushFinding({
      severity: 'medium',
      source: '世界书插入位置',
      token: `${topDynamicLore.length} 条动态绿灯`,
      title: `${topDynamicLore.length} 条动态触发世界书（${topDynamicLore.slice(0, 3).join('、')}${topDynamicLore.length > 3 ? '…' : ''}）插在顶部设定区`,
      suggestion: '动态绿灯词条随对话频繁进出，若插在角色设定前会反复破坏前置缓存。建议改为聊天内 @D2～@D4 深度注入。',
    });
  }

  if (input.authorNote?.enabled && input.authorNote.text?.trim()) {
    const pos = input.authorNote.position || 'in_chat';
    if (pos === 'before_scenario' || pos === 'after_scenario' || pos === 'top') {
      pushFinding({
        severity: 'medium',
        source: '作者注释 (Author Note)',
        token: `position=${pos}`,
        title: '作者注释位于顶部静态设定区，每次微调剧情引导都会刷新整段前缀缓存',
        suggestion: '将作者注释设为「聊天内 @D 深度注入」（如 @D2～@D4），即可随时修改引导同时保住前文缓存命中。',
      });
    }
  }

  const modelLower = String(input.modelId || '').toLowerCase();
  const supportsExplicitCache = /(claude|anthropic|gemini|openrouter|deepseek)/.test(modelLower);
  if (input.enablePromptCache === false && supportsExplicitCache) {
    pushFinding({
      severity: 'info',
      source: '模型通道设置',
      token: 'enablePromptCache=false',
      title: `当前模型（${input.modelId}）支持提示词缓存，但尚未开启`,
      suggestion: '前往「设置 → 接口设置」开启 Prompt Cache，长对话输入成本通常可降低 60%～90%。',
    });
  }

  const highCount = findings.filter((f) => f.severity === 'high').length;
  const mediumCount = findings.filter((f) => f.severity === 'medium').length;
  const infoCount = findings.filter((f) => f.severity === 'info').length;

  const score = Math.max(0, Math.min(100, 100 - highCount * 28 - mediumCount * 12 - infoCount * 5));
  const grade: TavernCacheAuditReport['grade'] = score >= 88 ? 'A' : score >= 70 ? 'B' : score >= 45 ? 'C' : 'D';
  const estimatedWasteHint = highCount > 0
    ? '存在高危缓存杀手，每轮前缀可能无法命中缓存（额外成本约 3x～10x）'
    : mediumCount > 0
      ? '存在中度抖动源，部分回合前缀缓存会重建（建议优化插入深度）'
      : '静态前缀干净稳定，非常适合长对话高命中率 Prompt Caching';

  return {
    score,
    grade,
    highCount,
    mediumCount,
    infoCount,
    estimatedWasteHint,
    findings,
  };
};
