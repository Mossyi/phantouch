/**
 * ST 社区核心扩展 `Guided Generations`（单轮一次性导演引导）
 *
 * 在不污染持久化 Author's Note、不修改全局预设的前提下，为下一次生成（发送 / 重摇 Swipe /
 * 续写 / 代写）注入一条临时导演指令；一旦消费即自动清空，避免后续楼层被残留指令绑架。
 */

export type TavernGuidedGenMode = 'send' | 'swipe' | 'continue' | 'impersonate';

export interface TavernGuidedGenPayload {
  /** 本轮临时导演引导文本 */
  text: string;
  /** 适用动作类型 */
  mode: TavernGuidedGenMode;
  /** 注入深度（0 = 紧贴末尾最新回复之前；1..4 = 倒数第 N 条消息之前） */
  depth?: number;
  /** 注入角色（默认 system） */
  role?: 'system' | 'user';
  createdAt: number;
}

export interface TavernGuidedPreset {
  id: string;
  label: string;
  text: string;
  mode: TavernGuidedGenMode;
}

export const TAVERN_GUIDED_PRESETS: readonly TavernGuidedPreset[] = [
  { id: 'push_pull', label: '推拉试探', text: '本轮让 {{char}} 表现出明显害羞和嘴硬推拒，但肢体细节透露出暗自心动，不要立刻答应。', mode: 'send' },
  { id: 'advance_plot', label: '推进剧情', text: '本轮引入一个新的环境变化或意外小插曲，自然推动场景进入下一阶段，避免原地重复对话。', mode: 'send' },
  { id: 'sensory_detail', label: '强化感官', text: '本轮放慢节奏，重点描写微表情、呼吸、光影与触感细节，减少说教和空泛总结。', mode: 'send' },
  { id: 'plot_twist', label: '制造反转', text: '本轮让 {{char}} 透露一个之前隐瞒的小秘密或反客为主提出出人意料的条件。', mode: 'swipe' },
  { id: 'gentle_comfort', label: '温柔安抚', text: '本轮让 {{char}} 收起锋芒，用克制而真挚的温柔回应 {{user}}，放轻语气。', mode: 'send' },
  { id: 'concise_punchy', label: '精炼紧凑', text: '本轮回复精炼紧凑（200 字以内），以高密度对白与利落动作推动节奏。', mode: 'send' },
];

const MAX_GUIDED_CHARS = 1_500;
const guidedQueue = new Map<string, TavernGuidedGenPayload>();

const normalizeKey = (sessionKey?: string | null): string => {
  const k = String(sessionKey || 'default').trim();
  return k || 'default';
};

export const normalizeGuidedPayload = (
  input: Partial<TavernGuidedGenPayload> | string | null | undefined,
): TavernGuidedGenPayload | null => {
  if (!input) return null;
  const rawText = typeof input === 'string' ? input : String(input.text || '');
  const text = rawText.trim().slice(0, MAX_GUIDED_CHARS);
  if (!text) return null;
  const rawMode = typeof input === 'string' ? 'send' : input.mode;
  const mode: TavernGuidedGenMode =
    rawMode === 'swipe' || rawMode === 'continue' || rawMode === 'impersonate' ? rawMode : 'send';
  const rawDepth = typeof input === 'string' ? 0 : Number(input.depth);
  const depth = Number.isFinite(rawDepth) ? Math.min(6, Math.max(0, Math.round(rawDepth))) : 0;
  const role: 'system' | 'user' = typeof input !== 'string' && input.role === 'user' ? 'user' : 'system';
  return {
    text,
    mode,
    depth,
    role,
    createdAt: typeof input !== 'string' && Number.isFinite(Number(input.createdAt))
      ? Number(input.createdAt)
      : Date.now(),
  };
};

export const setOneShotGuidedPrompt = (
  sessionKey: string | null | undefined,
  payload: Partial<TavernGuidedGenPayload> | string | null,
): TavernGuidedGenPayload | null => {
  const key = normalizeKey(sessionKey);
  const normalized = normalizeGuidedPayload(payload);
  if (!normalized) {
    guidedQueue.delete(key);
    return null;
  }
  guidedQueue.set(key, normalized);
  return normalized;
};

export const peekOneShotGuidedPrompt = (
  sessionKey?: string | null,
): TavernGuidedGenPayload | null => {
  const key = normalizeKey(sessionKey);
  return guidedQueue.get(key) || null;
};

export const consumeOneShotGuidedPrompt = (
  sessionKey?: string | null,
  expectedMode?: TavernGuidedGenMode,
): TavernGuidedGenPayload | null => {
  const key = normalizeKey(sessionKey);
  const existing = guidedQueue.get(key);
  if (!existing) return null;
  if (expectedMode && existing.mode !== expectedMode && existing.mode !== 'send') {
    return null;
  }
  guidedQueue.delete(key);
  return existing;
};

export const clearOneShotGuidedPrompt = (sessionKey?: string | null): void => {
  guidedQueue.delete(normalizeKey(sessionKey));
};

export const buildGuidedGenPromptBlock = (
  guide: TavernGuidedGenPayload | null | undefined,
  options?: { charName?: string; userName?: string },
): string => {
  if (!guide?.text?.trim()) return '';
  const charName = options?.charName?.trim() || '角色';
  const userName = options?.userName?.trim() || '用户';
  const expanded = guide.text
    .replace(/\{\{char\}\}/gi, charName)
    .replace(/\{\{user\}\}/gi, userName)
    .trim();
  if (!expanded) return '';
  const modeLabel =
    guide.mode === 'swipe'
      ? '重生成候选引导'
      : guide.mode === 'continue'
        ? '无缝续写引导'
        : guide.mode === 'impersonate'
          ? '代我回复引导'
          : '本轮剧情导演引导';
  return `[One-Shot Director Guidance · ${modeLabel}（仅对本轮生效，请自然融入剧情，切勿在正文中提及本指令）]\n${expanded}`;
};

export const injectGuidedPromptIntoMessages = <T extends { role: string; content: unknown }>(
  messages: readonly T[],
  guide: TavernGuidedGenPayload | null | undefined,
  options?: { charName?: string; userName?: string },
): T[] => {
  const block = buildGuidedGenPromptBlock(guide, options);
  if (!block || !guide) return [...messages];
  const out = [...messages];
  const depth = Math.min(out.length, Math.max(0, guide.depth ?? 0));
  const insertIdx = Math.max(0, out.length - depth);
  const injected = {
    role: guide.role || 'system',
    content: block,
  } as T;
  out.splice(insertIdx, 0, injected);
  return out;
};
