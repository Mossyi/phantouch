/**
 * 角色卡编辑「时光机修订快照」：
 * 每次修改角色卡或覆盖导入重名卡前自动留存轻量化文本字段快照（不冗余存大图 Base64），
 * 支持字段级差异对比（Diff）与一键回滚，最多每卡保留 10 个最近版本。
 */

import type { TavernCharacterCard } from './tavernTypes';

export const TAVERN_CARD_REVISIONS_KEY = 'ycy_tavern_card_revisions_v1';
export const MAX_REVISIONS_PER_CARD = 10;
export const MAX_TRACKED_CARDS = 40;

export interface TavernCardTextSnapshot {
  name: string;
  nickname?: string;
  tag: string;
  tags?: string[];
  description: string;
  personality: string;
  scenario: string;
  firstMessage: string;
  alternateGreetings?: string[];
  mesExamples?: string;
  systemPromptAddon?: string;
  postHistoryInstructions?: string;
  creatorNotes?: string;
  characterVersion?: string;
}

export interface TavernCardRevisionEntry {
  id: string;
  cardId: string;
  reason: string;
  createdAt: number;
  snapshot: TavernCardTextSnapshot;
}

export interface TavernCardFieldDiff {
  field: keyof TavernCardTextSnapshot;
  label: string;
  before: string;
  after: string;
}

const DIFF_FIELDS: Array<{ field: keyof TavernCardTextSnapshot; label: string }> = [
  { field: 'name', label: '角色名' },
  { field: 'nickname', label: '昵称' },
  { field: 'tag', label: '主标签' },
  { field: 'tags', label: '标签集' },
  { field: 'description', label: '核心人设 (Description)' },
  { field: 'personality', label: '性格摘要 (Personality)' },
  { field: 'scenario', label: '场景背景 (Scenario)' },
  { field: 'firstMessage', label: '首条开场白' },
  { field: 'alternateGreetings', label: '备用开场白' },
  { field: 'mesExamples', label: '对话示例' },
  { field: 'systemPromptAddon', label: '角色系统指令' },
  { field: 'postHistoryInstructions', label: '历史后指令 (UJB)' },
  { field: 'creatorNotes', label: '作者说明' },
  { field: 'characterVersion', label: '版本号' },
];

export const extractCardTextSnapshot = (card: TavernCharacterCard): TavernCardTextSnapshot => ({
  name: String(card.name || '').slice(0, 120),
  ...(card.nickname ? { nickname: String(card.nickname).slice(0, 80) } : {}),
  tag: String(card.tag || '').slice(0, 80),
  ...(Array.isArray(card.tags) && card.tags.length > 0 ? { tags: card.tags.slice(0, 20) } : {}),
  description: String(card.description || '').slice(0, 24_000),
  personality: String(card.personality || '').slice(0, 8_000),
  scenario: String(card.scenario || '').slice(0, 8_000),
  firstMessage: String(card.firstMessage || '').slice(0, 16_000),
  ...(Array.isArray(card.alternateGreetings) && card.alternateGreetings.length > 0
    ? { alternateGreetings: card.alternateGreetings.slice(0, 25).map((g) => String(g || '').slice(0, 8_000)) }
    : {}),
  ...(card.mesExamples ? { mesExamples: String(card.mesExamples).slice(0, 12_000) } : {}),
  ...(card.systemPromptAddon ? { systemPromptAddon: String(card.systemPromptAddon).slice(0, 8_000) } : {}),
  ...(card.postHistoryInstructions ? { postHistoryInstructions: String(card.postHistoryInstructions).slice(0, 8_000) } : {}),
  ...(card.creatorNotes ? { creatorNotes: String(card.creatorNotes).slice(0, 8_000) } : {}),
  ...(card.characterVersion ? { characterVersion: String(card.characterVersion).slice(0, 40) } : {}),
});

const stringifyFieldVal = (val: unknown): string => {
  if (Array.isArray(val)) return val.join('\n---\n');
  return String(val ?? '');
};

export const diffCardRevisionFields = (
  currentCard: TavernCharacterCard,
  snapshot: TavernCardTextSnapshot,
): TavernCardFieldDiff[] => {
  const curSnap = extractCardTextSnapshot(currentCard);
  const diffs: TavernCardFieldDiff[] = [];
  for (const { field, label } of DIFF_FIELDS) {
    const curStr = stringifyFieldVal(curSnap[field]);
    const snapStr = stringifyFieldVal(snapshot[field]);
    if (curStr !== snapStr) {
      diffs.push({ field, label, before: curStr, after: snapStr });
    }
  }
  return diffs;
};

type RevisionStoreMap = Record<string, TavernCardRevisionEntry[]>;

const readRevisionMap = (): RevisionStoreMap => {
  if (typeof localStorage === 'undefined') return {};
  try {
    const parsed = JSON.parse(localStorage.getItem(TAVERN_CARD_REVISIONS_KEY) || '{}');
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
    return parsed as RevisionStoreMap;
  } catch {
    return {};
  }
};

const writeRevisionMap = (map: RevisionStoreMap): boolean => {
  if (typeof localStorage === 'undefined') return false;
  try {
    const entries = Object.entries(map)
      .sort((a, b) => (b[1][0]?.createdAt || 0) - (a[1][0]?.createdAt || 0))
      .slice(0, MAX_TRACKED_CARDS);
    localStorage.setItem(TAVERN_CARD_REVISIONS_KEY, JSON.stringify(Object.fromEntries(entries)));
    return true;
  } catch {
    return false;
  }
};

export const listCardRevisions = (cardId: string): TavernCardRevisionEntry[] => {
  if (!cardId) return [];
  const map = readRevisionMap();
  const list = map[cardId];
  return Array.isArray(list) ? list : [];
};

export const recordCardRevision = (
  card: TavernCharacterCard,
  reason = '保存编辑前自动快照',
): TavernCardRevisionEntry | null => {
  if (!card?.id) return null;
  const snapshot = extractCardTextSnapshot(card);
  const map = readRevisionMap();
  const existing = Array.isArray(map[card.id]) ? map[card.id] : [];
  // 若与最近一份快照完全无差异，不重复堆积
  if (existing[0] && JSON.stringify(existing[0].snapshot) === JSON.stringify(snapshot)) {
    return existing[0];
  }
  const entry: TavernCardRevisionEntry = {
    id: `crev_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
    cardId: card.id,
    reason: String(reason || '自动快照').trim().slice(0, 60),
    createdAt: Date.now(),
    snapshot,
  };
  map[card.id] = [entry, ...existing].slice(0, MAX_REVISIONS_PER_CARD);
  writeRevisionMap(map);
  return entry;
};

export const deleteCardRevision = (cardId: string, revisionId: string): TavernCardRevisionEntry[] => {
  const map = readRevisionMap();
  const existing = Array.isArray(map[cardId]) ? map[cardId] : [];
  const next = existing.filter((r) => r.id !== revisionId);
  if (next.length > 0) map[cardId] = next;
  else delete map[cardId];
  writeRevisionMap(map);
  return next;
};

export const applyCardRevisionToCard = (
  currentCard: TavernCharacterCard,
  revision: TavernCardRevisionEntry,
): TavernCharacterCard => {
  const snap = revision.snapshot;
  return {
    ...currentCard,
    name: snap.name || currentCard.name,
    nickname: snap.nickname,
    tag: snap.tag || currentCard.tag,
    tags: snap.tags,
    description: snap.description,
    personality: snap.personality ?? '',
    scenario: snap.scenario ?? '',
    firstMessage: snap.firstMessage ?? '',
    alternateGreetings: snap.alternateGreetings,
    mesExamples: snap.mesExamples,
    systemPromptAddon: snap.systemPromptAddon,
    postHistoryInstructions: snap.postHistoryInstructions,
    creatorNotes: snap.creatorNotes,
    characterVersion: snap.characterVersion,
  };
};
