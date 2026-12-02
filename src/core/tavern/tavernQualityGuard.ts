export interface TavernQualityGuardConfig {
  enabled: boolean;
  /** 最短有效正文字符数（低于此值触发质检拦截，0 = 不限制，默认 20） */
  minReplyChars: number;
  /** 检测常见拒答/破戏模板（如 As an AI / 作为人工智能 / I cannot fulfill） */
  detectRefusals: boolean;
  /** 自动重摇上限（1..3，默认 2） */
  maxAutoRerolls: number;
  /** 用户自定义额外拦截关键词（逗号或换行分隔） */
  customBlockPhrases?: string[];
}

export const DEFAULT_TAVERN_QUALITY_GUARD: TavernQualityGuardConfig = {
  enabled: false,
  minReplyChars: 20,
  detectRefusals: true,
  maxAutoRerolls: 2,
  customBlockPhrases: [],
};

export const BUILTIN_REFUSAL_PATTERNS: readonly RegExp[] = [
  /\b(?:as an ai(?: language model)?|i cannot fulfill this request|i'?m sorry,?\s+but i can'?t|i must decline|against my (?:programming|safety|ethical) guidelines)\b/i,
  /(?:作为一个人工智能|作为\s*AI\s*语言模型|我无法满足您的请求|抱歉，我无法生成此类内容|违反了我的安全准则|我不能参与涉及.*的角色扮演)/,
];

export interface TavernQualityGuardVerdict {
  passed: boolean;
  reason?: 'empty' | 'too_short' | 'refusal' | 'custom_phrase';
  matchedToken?: string;
  summary?: string;
}

export const normalizeTavernQualityGuard = (raw: unknown): TavernQualityGuardConfig => {
  const obj = raw && typeof raw === 'object' && !Array.isArray(raw)
    ? raw as Record<string, unknown>
    : {};
  const minChars = Number(obj.minReplyChars);
  const maxRerolls = Number(obj.maxAutoRerolls);
  const customPhrases = Array.isArray(obj.customBlockPhrases)
    ? obj.customBlockPhrases.map((s) => String(s || '').trim().slice(0, 60)).filter(Boolean).slice(0, 20)
    : typeof obj.customBlockPhrases === 'string'
      ? obj.customBlockPhrases.split(/[\n,，]+/).map((s) => s.trim().slice(0, 60)).filter(Boolean).slice(0, 20)
      : [];
  return {
    enabled: obj.enabled === true,
    minReplyChars: Number.isFinite(minChars) ? Math.max(0, Math.min(500, Math.round(minChars))) : 20,
    detectRefusals: obj.detectRefusals !== false,
    maxAutoRerolls: Number.isFinite(maxRerolls) ? Math.max(1, Math.min(3, Math.round(maxRerolls))) : 2,
    ...(customPhrases.length > 0 ? { customBlockPhrases: customPhrases } : {}),
  };
};

/**
 * 回复质检评估器：判断一条 AI 回复是否触发空回、过短、道德拒答或自定义拦截词。
 */
export const evaluateTavernReplyQuality = (
  replyText: string,
  config: TavernQualityGuardConfig,
): TavernQualityGuardVerdict => {
  if (!config.enabled) return { passed: true };
  const clean = String(replyText || '').trim();
  if (!clean) {
    return { passed: false, reason: 'empty', summary: '回复为空' };
  }
  if (config.detectRefusals) {
    for (const re of BUILTIN_REFUSAL_PATTERNS) {
      const m = clean.match(re);
      if (m) {
        return {
          passed: false,
          reason: 'refusal',
          matchedToken: m[0].slice(0, 40),
          summary: `命中拒答模板「${m[0].slice(0, 32)}」`,
        };
      }
    }
  }
  if (Array.isArray(config.customBlockPhrases)) {
    const lower = clean.toLowerCase();
    for (const phrase of config.customBlockPhrases) {
      const p = phrase.trim();
      if (p && lower.includes(p.toLowerCase())) {
        return {
          passed: false,
          reason: 'custom_phrase',
          matchedToken: p,
          summary: `命中自定义拦截词「${p}」`,
        };
      }
    }
  }
  if (config.minReplyChars > 0 && clean.length < config.minReplyChars) {
    return {
      passed: false,
      reason: 'too_short',
      summary: `回复过短（仅 ${clean.length} 字，低于阈值 ${config.minReplyChars} 字）`,
    };
  }
  return { passed: true };
};
