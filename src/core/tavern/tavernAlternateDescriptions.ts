/**
 * ST 社区高赞扩展 `AlternateDescriptions`（角色卡多阶段备选人设快照）
 *
 * 允许同一张角色卡维护多套人设阶段（如「初遇」「破防」「热恋」「黑化」「IF 平行线」），
 * 支持 1 秒热切、字段 Diff 预览与 `/desc-switch <阶段名>` 在剧情中无缝推进角色演变。
 */

import type { TavernCharacterCard } from './tavernTypes';

export const TAVERN_ALT_DESCRIPTIONS_KEY = 'ycy_tavern_alt_descriptions_v1';
const MAX_VARIANTS_PER_CARD = 16;
const MAX_CARDS_STORED = 120;

export interface TavernDescriptionVariant {
  id: string;
  name: string;
  stageTag?: string;
  description: string;
  personality: string;
  scenario: string;
  systemPromptAddon?: string;
  updatedAt: number;
}

export const SUGGESTED_DESCRIPTION_STAGES = [
  '初遇阶段',
  '破防升温',
  '热恋亲密',
  '黑化反转',
  '调教服从',
  'IF 平行线',
] as const;

type VariantStore = Record<string, TavernDescriptionVariant[]>;

const sanitizeCardId = (id?: string | null): string => {
  const s = String(id || '').trim();
  return /^[a-zA-Z0-9_-]{1,120}$/.test(s) ? s : '';
};

const normalizeVariant = (raw: unknown): TavernDescriptionVariant | null => {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const obj = raw as Partial<TavernDescriptionVariant>;
  const name = String(obj.name || '').trim().slice(0, 40);
  if (!name) return null;
  const id = String(obj.id || '').trim().slice(0, 64)
    || `dv_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
  const stageTag = typeof obj.stageTag === 'string' && obj.stageTag.trim()
    ? obj.stageTag.trim().slice(0, 20)
    : undefined;
  return {
    id,
    name,
    ...(stageTag ? { stageTag } : {}),
    description: String(obj.description || '').slice(0, 16_000),
    personality: String(obj.personality || '').slice(0, 12_000),
    scenario: String(obj.scenario || '').slice(0, 12_000),
    ...(typeof obj.systemPromptAddon === 'string' && obj.systemPromptAddon.trim()
      ? { systemPromptAddon: obj.systemPromptAddon.slice(0, 8_000) }
      : {}),
    updatedAt: Number.isFinite(Number(obj.updatedAt)) ? Number(obj.updatedAt) : Date.now(),
  };
};

const readStore = (): VariantStore => {
  if (typeof localStorage === 'undefined') return {};
  try {
    const parsed = JSON.parse(localStorage.getItem(TAVERN_ALT_DESCRIPTIONS_KEY) || '{}');
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
    const out: VariantStore = {};
    let count = 0;
    for (const [k, list] of Object.entries(parsed as Record<string, unknown>)) {
      if (count >= MAX_CARDS_STORED) break;
      const cid = sanitizeCardId(k);
      if (!cid || !Array.isArray(list)) continue;
      const normalized = list
        .map(normalizeVariant)
        .filter((v): v is TavernDescriptionVariant => v !== null)
        .slice(0, MAX_VARIANTS_PER_CARD);
      if (normalized.length > 0) {
        out[cid] = normalized;
        count += 1;
      }
    }
    return out;
  } catch {
    return {};
  }
};

const writeStore = (store: VariantStore): boolean => {
  if (typeof localStorage === 'undefined') return false;
  try {
    localStorage.setItem(TAVERN_ALT_DESCRIPTIONS_KEY, JSON.stringify(store));
    return true;
  } catch {
    return false;
  }
};

export const loadCardDescriptionVariants = (cardId?: string | null): TavernDescriptionVariant[] => {
  const cid = sanitizeCardId(cardId);
  if (!cid) return [];
  return readStore()[cid] || [];
};

export const saveCardDescriptionVariant = (
  cardId: string,
  input: Omit<TavernDescriptionVariant, 'id' | 'updatedAt'> & { id?: string },
): TavernDescriptionVariant[] => {
  const cid = sanitizeCardId(cardId);
  if (!cid) return [];
  const normalized = normalizeVariant({ ...input, updatedAt: Date.now() });
  if (!normalized) return loadCardDescriptionVariants(cid);
  const store = readStore();
  const current = store[cid] || [];
  const idx = current.findIndex((item) => item.id === normalized.id || item.name === normalized.name);
  const next = idx >= 0
    ? current.map((item, i) => (i === idx ? { ...normalized, id: item.id } : item))
    : [normalized, ...current].slice(0, MAX_VARIANTS_PER_CARD);
  store[cid] = next;
  writeStore(store);
  return next;
};

export const deleteCardDescriptionVariant = (cardId: string, variantId: string): TavernDescriptionVariant[] => {
  const cid = sanitizeCardId(cardId);
  if (!cid) return [];
  const store = readStore();
  const next = (store[cid] || []).filter((item) => item.id !== variantId);
  if (next.length > 0) store[cid] = next;
  else delete store[cid];
  writeStore(store);
  return next;
};

export const snapshotCardAsDescriptionVariant = (
  card: Pick<TavernCharacterCard, 'description' | 'personality' | 'scenario' | 'systemPromptAddon'>,
  name: string,
  stageTag?: string,
): Omit<TavernDescriptionVariant, 'id' | 'updatedAt'> => ({
  name: name.trim().slice(0, 40) || '阶段快照',
  ...(stageTag?.trim() ? { stageTag: stageTag.trim().slice(0, 20) } : {}),
  description: card.description || '',
  personality: card.personality || '',
  scenario: card.scenario || '',
  ...(card.systemPromptAddon?.trim() ? { systemPromptAddon: card.systemPromptAddon } : {}),
});

export const buildCardPatchFromDescriptionVariant = (
  variant: TavernDescriptionVariant,
): Partial<TavernCharacterCard> => ({
  description: variant.description,
  personality: variant.personality,
  scenario: variant.scenario,
  systemPromptAddon: variant.systemPromptAddon || '',
});

export const diffCardAgainstVariant = (
  card: Pick<TavernCharacterCard, 'description' | 'personality' | 'scenario' | 'systemPromptAddon'>,
  variant: TavernDescriptionVariant,
): Array<{ field: string; currentLen: number; variantLen: number; changed: boolean }> => [
  { field: '角色描述', currentLen: (card.description || '').length, variantLen: variant.description.length, changed: (card.description || '') !== variant.description },
  { field: '性格特征', currentLen: (card.personality || '').length, variantLen: variant.personality.length, changed: (card.personality || '') !== variant.personality },
  { field: '场景设定', currentLen: (card.scenario || '').length, variantLen: variant.scenario.length, changed: (card.scenario || '') !== variant.scenario },
  { field: '附加指令', currentLen: (card.systemPromptAddon || '').length, variantLen: (variant.systemPromptAddon || '').length, changed: (card.systemPromptAddon || '') !== (variant.systemPromptAddon || '') },
];

export const findDescriptionVariantByQuery = (
  cardId: string,
  query: string,
): TavernDescriptionVariant | null => {
  const list = loadCardDescriptionVariants(cardId);
  const q = String(query || '').trim().toLowerCase();
  if (!q || list.length === 0) return null;
  const idxNum = Number(q);
  if (Number.isInteger(idxNum) && idxNum >= 1 && idxNum <= list.length) {
    return list[idxNum - 1] || null;
  }
  return (
    list.find((v) => v.name.toLowerCase() === q || (v.stageTag || '').toLowerCase() === q)
    || list.find((v) => v.name.toLowerCase().includes(q) || (v.stageTag || '').toLowerCase().includes(q))
    || null
  );
};
