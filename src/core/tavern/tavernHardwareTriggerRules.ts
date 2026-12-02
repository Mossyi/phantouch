/**
 * 幻触专属可视化「剧情关键词 / 情绪 → 硬件微反馈」自动化规则引擎
 *
 * 零 JSON、零脚本门槛：玩家可在硬件联调卡直接勾选或新建规则，将 AI 回复中的
 * 情绪（脸红/动情/薄怒/震惊等）或正文关键词映射到柔和的微脉冲/波形/跳蛋动作。
 *
 * 安全铁律：
 * 1. 所有默认预设初始 `enabled: false`，必须用户显式开启才会工作；
 * 2. 每条规则自带独立冷却（>= 5 秒）与单回合最多触发 1 条硬限；
 * 3. 下发动作全部走统一硬件安全网关（受通道上限、软衰减器与急停硬锁保护）。
 */

import type { TavernEmotionKey } from './tavernTypes';
import type { ShockTagToolName } from './tavernShockTagBridge';

export const TAVERN_HW_TRIGGER_RULES_KEY = 'ycy_tavern_hw_trigger_rules_v1';

export type TavernHwRuleMatchType = 'keyword' | 'emotion';
export type TavernHwRuleActionType = 'ems_pulse' | 'ems_wave' | 'toy_motor';

export interface TavernHardwareTriggerRule {
  id: string;
  name: string;
  enabled: boolean;
  matchType: TavernHwRuleMatchType;
  keywords: string[];
  emotion?: TavernEmotionKey;
  action: TavernHwRuleActionType;
  channel: 'A' | 'B' | 'both';
  /** 安全软上限（1..40），执行时还会叠加会话软衰减与硬件通道上限 */
  intensity: number;
  /** 单次持续时长（秒，1..10） */
  durationSec: number;
  waveName?: string;
  /** 独立冷却时长（秒，5..300） */
  cooldownSec: number;
}

export const DEFAULT_HW_TRIGGER_RULES: readonly TavernHardwareTriggerRule[] = [
  {
    id: 'hw_rule_blush_gentle',
    name: '害羞脸红 · 轻柔微震',
    enabled: false,
    matchType: 'emotion',
    keywords: [],
    emotion: 'blush',
    action: 'ems_pulse',
    channel: 'A',
    intensity: 6,
    durationSec: 2,
    cooldownSec: 25,
  },
  {
    id: 'hw_rule_aroused_wave',
    name: '亲密动情 · 呼吸波浪',
    enabled: false,
    matchType: 'emotion',
    keywords: [],
    emotion: 'aroused',
    action: 'ems_wave',
    channel: 'both',
    intensity: 10,
    durationSec: 4,
    waveName: 'breath',
    cooldownSec: 30,
  },
  {
    id: 'hw_rule_angry_warn',
    name: '严厉薄怒 · 警示微脉冲',
    enabled: false,
    matchType: 'emotion',
    keywords: [],
    emotion: 'angry',
    action: 'ems_pulse',
    channel: 'A',
    intensity: 10,
    durationSec: 2,
    cooldownSec: 30,
  },
  {
    id: 'hw_rule_keyword_punish',
    name: '惩罚暗号 · 短促提醒',
    enabled: false,
    matchType: 'keyword',
    keywords: ['惩罚', '不听话', '警示'],
    action: 'ems_pulse',
    channel: 'A',
    intensity: 12,
    durationSec: 2,
    cooldownSec: 40,
  },
];

const VALID_EMOTIONS = new Set<string>(['neutral', 'smile', 'blush', 'aroused', 'angry', 'sad', 'shocked', 'smug']);

const clampInt = (v: unknown, min: number, max: number, fallback: number): number => {
  const n = Number(v);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, Math.round(n)));
};

export const normalizeHardwareTriggerRule = (raw: unknown, idx = 0): TavernHardwareTriggerRule | null => {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const obj = raw as Partial<TavernHardwareTriggerRule>;
  const name = String(obj.name || '').trim().slice(0, 40) || `规则 #${idx + 1}`;
  const matchType: TavernHwRuleMatchType = obj.matchType === 'emotion' ? 'emotion' : 'keyword';
  const keywords = Array.isArray(obj.keywords)
    ? Array.from(new Set(obj.keywords.map((k) => String(k || '').trim().slice(0, 24)).filter(Boolean))).slice(0, 12)
    : [];
  const emotion = obj.emotion && VALID_EMOTIONS.has(obj.emotion) ? obj.emotion : 'blush';
  const action: TavernHwRuleActionType =
    obj.action === 'ems_wave' || obj.action === 'toy_motor' ? obj.action : 'ems_pulse';
  const channel: 'A' | 'B' | 'both' =
    obj.channel === 'B' || obj.channel === 'both' ? obj.channel : 'A';
  return {
    id: String(obj.id || `hw_rule_${Date.now().toString(36)}_${idx}`).slice(0, 64),
    name,
    enabled: obj.enabled === true,
    matchType,
    keywords,
    ...(matchType === 'emotion' ? { emotion } : {}),
    action,
    channel,
    intensity: clampInt(obj.intensity, 1, 40, 8),
    durationSec: clampInt(obj.durationSec, 1, 10, 2),
    ...(action === 'ems_wave' ? { waveName: String(obj.waveName || 'breath').trim().slice(0, 24) || 'breath' } : {}),
    cooldownSec: clampInt(obj.cooldownSec, 5, 300, 30),
  };
};

export const loadTavernHardwareTriggerRules = (): TavernHardwareTriggerRule[] => {
  if (typeof localStorage === 'undefined') return DEFAULT_HW_TRIGGER_RULES.map((r) => ({ ...r, keywords: [...r.keywords] }));
  try {
    const raw = localStorage.getItem(TAVERN_HW_TRIGGER_RULES_KEY);
    if (!raw) return DEFAULT_HW_TRIGGER_RULES.map((r) => ({ ...r, keywords: [...r.keywords] }));
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return DEFAULT_HW_TRIGGER_RULES.map((r) => ({ ...r, keywords: [...r.keywords] }));
    return parsed
      .map((item, i) => normalizeHardwareTriggerRule(item, i))
      .filter((r): r is TavernHardwareTriggerRule => r !== null)
      .slice(0, 24);
  } catch {
    return DEFAULT_HW_TRIGGER_RULES.map((r) => ({ ...r, keywords: [...r.keywords] }));
  }
};

export const saveTavernHardwareTriggerRules = (rules: readonly TavernHardwareTriggerRule[]): TavernHardwareTriggerRule[] => {
  const clean = rules
    .map((item, i) => normalizeHardwareTriggerRule(item, i))
    .filter((r): r is TavernHardwareTriggerRule => r !== null)
    .slice(0, 24);
  if (typeof localStorage !== 'undefined') {
    try {
      localStorage.setItem(TAVERN_HW_TRIGGER_RULES_KEY, JSON.stringify(clean));
    } catch {}
  }
  return clean;
};

export interface EvaluatedHardwareTriggerHit {
  rule: TavernHardwareTriggerRule;
  tool: ShockTagToolName;
  args: Record<string, unknown>;
  matchedReason: string;
}

const ruleCooldownMemory = new Map<string, number>();

export const resetHardwareTriggerRuleCooldowns = (): void => {
  ruleCooldownMemory.clear();
};

export const evaluateHardwareTriggerRules = (params: {
  text: string;
  emotion?: TavernEmotionKey | null;
  rules?: readonly TavernHardwareTriggerRule[];
  nowMs?: number;
  cooldownMap?: Map<string, number>;
}): EvaluatedHardwareTriggerHit | null => {
  const { text, emotion } = params;
  const rules = params.rules ?? loadTavernHardwareTriggerRules();
  const nowMs = params.nowMs ?? Date.now();
  const cdMap = params.cooldownMap ?? ruleCooldownMemory;
  const lowerText = String(text || '').toLowerCase();

  for (const rule of rules) {
    if (!rule.enabled) continue;
    const lastFired = cdMap.get(rule.id);
    if (lastFired !== undefined && nowMs - lastFired < rule.cooldownSec * 1000) continue;

    let matchedReason = '';
    if (rule.matchType === 'emotion') {
      if (emotion && rule.emotion && emotion === rule.emotion) {
        matchedReason = `情绪:${emotion}`;
      }
    } else if (rule.keywords.length > 0 && lowerText) {
      const hitKw = rule.keywords.find((kw) => kw.trim() && lowerText.includes(kw.trim().toLowerCase()));
      if (hitKw) matchedReason = `关键词:${hitKw}`;
    }

    if (!matchedReason) continue;
    cdMap.set(rule.id, nowMs);

    if (rule.action === 'ems_wave') {
      return {
        rule,
        tool: 'send_ems_wave',
        args: {
          channel: rule.channel,
          wave: rule.waveName || 'breath',
          duration: rule.durationSec,
          strength: rule.intensity,
        },
        matchedReason,
      };
    }
    if (rule.action === 'toy_motor') {
      return {
        rule,
        tool: 'set_toy_motor',
        args: {
          intensity: Math.min(100, rule.intensity * 2),
          duration: rule.durationSec,
        },
        matchedReason,
      };
    }
    return {
      rule,
      tool: 'set_ems_strength',
      args: {
        channel: rule.channel,
        strength: rule.intensity,
        duration: rule.durationSec,
      },
      matchedReason,
    };
  }
  return null;
};
