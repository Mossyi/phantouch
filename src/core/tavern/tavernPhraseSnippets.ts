/**
 * ST `Snippets / Roleplay Phrase Bank`：
 * 高频 RP 动作短语、描写片段与 OOC 导演微调收藏夹，支持一键追加到聊天输入框且不覆盖现有草稿。
 */

export const TAVERN_PHRASE_SNIPPETS_STORAGE_KEY = 'ycy_tavern_phrase_snippets_v1';
export const MAX_CUSTOM_PHRASE_SNIPPETS = 40;

export interface TavernPhraseSnippet {
  id: string;
  label: string;
  category: 'action' | 'dialogue' | 'ooc' | 'custom';
  text: string;
  builtIn?: boolean;
}

export const BUILT_IN_PHRASE_SNIPPETS: readonly TavernPhraseSnippet[] = [
  { id: 'sn_observe', label: '🔍 静观其变', category: 'action', builtIn: true, text: '*我微微眯起眼，没有急着接话，而是静静打量着对方细微的神情变化。*' },
  { id: 'sn_sigh', label: '💨 轻叹靠近', category: 'action', builtIn: true, text: '*轻轻叹了口气，放缓脚步走到近前，压低声音开口道：* “' },
  { id: 'sn_step_back', label: '🛡️ 警觉后退', category: 'action', builtIn: true, text: '*下意识后退半步，目光迅速扫过四周环境，保持警惕地问道：* “' },
  { id: 'sn_ooc_slow', label: '🎬 放慢节奏', category: 'ooc', builtIn: true, text: '（OOC：本轮请放慢节奏，重点刻画环境氛围与人物心理细节，不要直接跳到结果）' },
  { id: 'sn_ooc_pov', label: '🎭 禁替玩家', category: 'ooc', builtIn: true, text: '（OOC：请只描写角色自身的反应与台词，把接下来的选择权留给我）' },
  { id: 'sn_ooc_twist', label: '⚡ 埋入伏笔', category: 'ooc', builtIn: true, text: '（OOC：请在下一幕中自然引入一个出人意料的细节或小悬念）' },
];

export const loadCustomPhraseSnippets = (): TavernPhraseSnippet[] => {
  try {
    if (typeof localStorage === 'undefined') return [];
    const raw = localStorage.getItem(TAVERN_PHRASE_SNIPPETS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((item): item is Record<string, unknown> => Boolean(item && typeof item === 'object'))
      .map((item, idx): TavernPhraseSnippet => ({
        id: typeof item.id === 'string' && item.id.trim() ? item.id.trim().slice(0, 60) : `sn_custom_${idx}`,
        label: typeof item.label === 'string' && item.label.trim() ? item.label.trim().slice(0, 28) : '常用短语',
        category: 'custom',
        text: typeof item.text === 'string' ? item.text.trim().slice(0, 800) : '',
      }))
      .filter((item) => item.text.length > 0)
      .slice(0, MAX_CUSTOM_PHRASE_SNIPPETS);
  } catch {
    return [];
  }
};

export const saveCustomPhraseSnippet = (label: string, text: string): TavernPhraseSnippet[] => {
  const cleanLabel = String(label || '').trim().slice(0, 28);
  const cleanText = String(text || '').trim().slice(0, 800);
  const existing = loadCustomPhraseSnippets();
  if (!cleanLabel || !cleanText) return existing;
  const deduped = existing.filter((s) => s.label.toLowerCase() !== cleanLabel.toLowerCase());
  const next: TavernPhraseSnippet[] = [
    {
      id: `sn_custom_${Date.now().toString(36)}`,
      label: cleanLabel,
      category: 'custom' as const,
      text: cleanText,
    },
    ...deduped,
  ].slice(0, MAX_CUSTOM_PHRASE_SNIPPETS);
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(TAVERN_PHRASE_SNIPPETS_STORAGE_KEY, JSON.stringify(next));
    }
  } catch {}
  return next;
};

export const deleteCustomPhraseSnippet = (id: string): TavernPhraseSnippet[] => {
  const next = loadCustomPhraseSnippets().filter((s) => s.id !== id);
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(TAVERN_PHRASE_SNIPPETS_STORAGE_KEY, JSON.stringify(next));
    }
  } catch {}
  return next;
};

export const listAllPhraseSnippets = (): TavernPhraseSnippet[] => [
  ...loadCustomPhraseSnippets(),
  ...BUILT_IN_PHRASE_SNIPPETS,
];

export const findPhraseSnippetByQuery = (query: string): TavernPhraseSnippet | null => {
  const q = String(query || '').trim().toLowerCase();
  if (!q) return null;
  const all = listAllPhraseSnippets();
  return all.find((s) => s.label.toLowerCase() === q)
    || all.find((s) => s.label.toLowerCase().includes(q) || s.text.toLowerCase().includes(q))
    || null;
};
