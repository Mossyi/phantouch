/**
 * ST Dynamic Cliché & Word-Ban Guardrail (Wave 22)
 *
 * 全模型通用的负向词库禁词表（无需依赖底层 API 的 logit_bias 支持，Claude/Gemini/DeepSeek 全兼容）：
 * 1) 内置 4 套高频网文/翻译腔/AI 八股文禁词包一键开关；
 * 2) 支持用户自定义禁词与推荐替代写法；
 * 3) 以 @D1 注入词法护栏，并对最新 AI 回复执行实时违禁词命中审计。
 */

export const TAVERN_WORD_BAN_STORAGE_KEY = 'ycy_tavern_word_ban_v1';

export interface WordBanPack {
  id: string;
  name: string;
  description: string;
  phrases: string[];
}

export interface CustomWordBanEntry {
  id: string;
  phrase: string;
  replacementHint?: string;
}

export interface TavernWordBanState {
  enabled: boolean;
  enabledPackIds: string[];
  customEntries: CustomWordBanEntry[];
  updatedAt: number;
}

export interface WordBanAuditHit {
  phrase: string;
  count: number;
  replacementHint?: string;
}

export const BUILT_IN_WORD_BAN_PACKS: readonly WordBanPack[] = [
  {
    id: 'cn_webnovel_slop',
    name: '中文网文高频油腻套话',
    description: '屏蔽高频“唇角勾起一抹弧度”“眼底闪过一丝”等模板化描写',
    phrases: ['勾起一抹', '眼底闪过一丝', '嗓音低沉沙哑', '微微一怔', '空气仿佛凝固', '不由自主地', '嘴角上扬', '似笑非笑'],
  },
  {
    id: 'translationese_slop',
    name: '英文直译/翻译腔套话',
    description: '屏蔽“电流窜过脊椎”“指节泛白”“呼吸一滞”等高频译制腔',
    phrases: ['电流窜过', '指节泛白', '呼吸一滞', '心头一紧', '眼神暗了暗', '喉结滚动', '深吸一口气'],
  },
  {
    id: 'domineering_cliche',
    name: '霸总/过度煽情口癖',
    description: '屏蔽强行压迫式套词，保留自然克制的情感表达',
    phrases: ['该死的', '你逃不掉', '猎物', '宣示主权', '玩味地', '居高临下地俯视'],
  },
  {
    id: 'ai_transition_filler',
    name: 'AI 机械过渡与总结词',
    description: '屏蔽论文式/播音腔连接词与说教式收尾',
    phrases: ['总而言之', '值得注意的是', '毫无疑问', '与此同时，内心', '仿佛在诉说着', '一种难以言喻的'],
  },
];

export const createDefaultWordBanState = (): TavernWordBanState => ({
  enabled: false,
  enabledPackIds: ['cn_webnovel_slop'],
  customEntries: [],
  updatedAt: Date.now(),
});

export const collectActiveBannedPhrases = (
  state: TavernWordBanState,
): Array<{ phrase: string; replacementHint?: string }> => {
  const seen = new Set<string>();
  const result: Array<{ phrase: string; replacementHint?: string }> = [];

  for (const custom of state.customEntries) {
    const p = String(custom.phrase || '').trim();
    if (!p) continue;
    const key = p.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    result.push({ phrase: p, replacementHint: custom.replacementHint?.trim() || undefined });
  }

  const enabledSet = new Set(state.enabledPackIds);
  for (const pack of BUILT_IN_WORD_BAN_PACKS) {
    if (!enabledSet.has(pack.id)) continue;
    for (const p of pack.phrases) {
      const key = p.toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);
      result.push({ phrase: p });
    }
  }
  return result.slice(0, 60);
};

export const auditTextAgainstWordBan = (
  text: string,
  state: TavernWordBanState,
): WordBanAuditHit[] => {
  const source = String(text || '');
  if (!source.trim()) return [];
  const lower = source.toLowerCase();
  const active = collectActiveBannedPhrases(state);
  const hits: WordBanAuditHit[] = [];

  for (const item of active) {
    const needle = item.phrase.toLowerCase();
    if (!needle) continue;
    let count = 0;
    let pos = 0;
    while (true) {
      const idx = lower.indexOf(needle, pos);
      if (idx < 0) break;
      count += 1;
      pos = idx + needle.length;
    }
    if (count > 0) {
      hits.push({ phrase: item.phrase, count, replacementHint: item.replacementHint });
    }
  }
  return hits.sort((a, b) => b.count - a.count);
};

export const addCustomWordBan = (
  state: TavernWordBanState,
  phrase: string,
  replacementHint = '',
): TavernWordBanState => {
  const clean = String(phrase || '').trim().slice(0, 40);
  if (!clean) return state;
  if (state.customEntries.some((e) => e.phrase.toLowerCase() === clean.toLowerCase())) {
    return { ...state, enabled: true };
  }
  return {
    ...state,
    enabled: true,
    customEntries: [
      { id: `wb_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`, phrase: clean, replacementHint: replacementHint.trim().slice(0, 60) || undefined },
      ...state.customEntries,
    ].slice(0, 40),
    updatedAt: Date.now(),
  };
};

export const removeCustomWordBan = (
  state: TavernWordBanState,
  phraseOrId: string,
): TavernWordBanState => {
  const key = String(phraseOrId || '').trim().toLowerCase();
  return {
    ...state,
    customEntries: state.customEntries.filter(
      (e) => e.id !== phraseOrId && e.phrase.toLowerCase() !== key,
    ),
    updatedAt: Date.now(),
  };
};

export const buildWordBanPromptBlock = (state: TavernWordBanState): string => {
  if (!state.enabled) return '';
  const active = collectActiveBannedPhrases(state);
  if (active.length === 0) return '';
  const withHints = active.filter((a) => a.replacementHint);
  const plainList = active.filter((a) => !a.replacementHint).map((a) => `「${a.phrase}」`);

  const lines = ['[Lexical Guardrail — Strictly Avoid Clichés & Banned Phrases]'];
  if (plainList.length > 0) {
    lines.push(`禁止使用以下高频套话或违禁表达：${plainList.slice(0, 32).join('、')}。`);
  }
  for (const h of withHints.slice(0, 10)) {
    lines.push(`- 禁写「${h.phrase}」→ 建议改写为：${h.replacementHint}`);
  }
  lines.push('请使用更贴合具体情境、具象且新颖的动词与感官细节替代上述套词。');
  return lines.join('\n');
};

export const loadTavernWordBan = (): TavernWordBanState => {
  try {
    const raw = localStorage.getItem(TAVERN_WORD_BAN_STORAGE_KEY);
    if (!raw) return createDefaultWordBanState();
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return createDefaultWordBanState();
    return {
      enabled: Boolean(parsed.enabled),
      enabledPackIds: Array.isArray(parsed.enabledPackIds) ? parsed.enabledPackIds : ['cn_webnovel_slop'],
      customEntries: Array.isArray(parsed.customEntries) ? parsed.customEntries : [],
      updatedAt: parsed.updatedAt || Date.now(),
    };
  } catch {
    return createDefaultWordBanState();
  }
};

export const saveTavernWordBan = (state: TavernWordBanState): TavernWordBanState => {
  const next: TavernWordBanState = { ...state, updatedAt: Date.now() };
  try {
    localStorage.setItem(TAVERN_WORD_BAN_STORAGE_KEY, JSON.stringify(next));
  } catch {
    // ignore
  }
  return next;
};
