/**
 * ST 群聊/多角色人物关系网（Group Cast Relationship Matrix）：
 * 按角色卡/群聊独立持久化两两角色关系与隐藏立场，并在对话中自动注入 @D3，彻底杜绝多角色串台或立场失忆。
 */

export const TAVERN_GROUP_RELATIONS_STORAGE_KEY = 'ycy_tavern_group_relations_v1';
export const MAX_RELATIONS_PER_SCENE = 24;

export type TavernRelationAttitude = 'ally' | 'romantic' | 'rival' | 'secret' | 'neutral';

export interface TavernRelationLink {
  id: string;
  fromName: string;
  toName: string;
  attitude: TavernRelationAttitude;
  label: string;
  note?: string;
}

export interface TavernGroupRelationsState {
  enabled: boolean;
  links: TavernRelationLink[];
  updatedAt?: number;
}

export const TAVERN_RELATION_ATTITUDE_LABELS: Record<TavernRelationAttitude, string> = {
  ally: '🤝 盟友/信赖',
  romantic: '💕 倾慕/暧昧',
  rival: '⚔️ 竞争/敌对',
  secret: '🕵️ 隐秘/暗线',
  neutral: '⚖️ 中立/疏离',
};

export const DEFAULT_TAVERN_GROUP_RELATIONS: TavernGroupRelationsState = {
  enabled: true,
  links: [],
};

const validAttitude = (val: unknown): TavernRelationAttitude => (
  val === 'ally' || val === 'romantic' || val === 'rival' || val === 'secret' || val === 'neutral'
    ? val
    : 'neutral'
);

export const normalizeTavernGroupRelations = (raw: unknown): TavernGroupRelationsState => {
  const obj = raw && typeof raw === 'object' && !Array.isArray(raw) ? (raw as Record<string, unknown>) : {};
  const rawLinks = Array.isArray(obj.links) ? obj.links : [];
  const links: TavernRelationLink[] = rawLinks
    .filter((l): l is Record<string, unknown> => Boolean(l && typeof l === 'object'))
    .slice(0, MAX_RELATIONS_PER_SCENE)
    .map((l, idx) => ({
      id: typeof l.id === 'string' && l.id.trim() ? l.id.trim().slice(0, 60) : `rel_${idx}`,
      fromName: typeof l.fromName === 'string' ? l.fromName.trim().slice(0, 32) : '',
      toName: typeof l.toName === 'string' ? l.toName.trim().slice(0, 32) : '',
      attitude: validAttitude(l.attitude),
      label: typeof l.label === 'string' ? l.label.trim().slice(0, 40) : '',
      ...(typeof l.note === 'string' && l.note.trim() ? { note: l.note.trim().slice(0, 160) } : {}),
    }))
    .filter((l) => l.fromName && l.toName);

  return {
    enabled: obj.enabled !== false,
    links,
    ...(typeof obj.updatedAt === 'number' && Number.isFinite(obj.updatedAt) ? { updatedAt: obj.updatedAt } : {}),
  };
};

type RelationsMap = Record<string, TavernGroupRelationsState>;

const readMap = (): RelationsMap => {
  try {
    if (typeof localStorage === 'undefined') return {};
    const raw = localStorage.getItem(TAVERN_GROUP_RELATIONS_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? (parsed as RelationsMap) : {};
  } catch {
    return {};
  }
};

export const loadTavernGroupRelations = (cardId: string): TavernGroupRelationsState => {
  if (!cardId) return { ...DEFAULT_TAVERN_GROUP_RELATIONS };
  return normalizeTavernGroupRelations(readMap()[cardId]);
};

export const saveTavernGroupRelations = (
  cardId: string,
  state: TavernGroupRelationsState,
): TavernGroupRelationsState => {
  const normalized = normalizeTavernGroupRelations({ ...state, updatedAt: Date.now() });
  if (!cardId) return normalized;
  try {
    if (typeof localStorage !== 'undefined') {
      const map = readMap();
      map[cardId] = normalized;
      localStorage.setItem(TAVERN_GROUP_RELATIONS_STORAGE_KEY, JSON.stringify(map));
    }
  } catch {}
  return normalized;
};

export const buildGroupRelationsDepthEntry = (
  state: TavernGroupRelationsState | null | undefined,
): { id: string; depth: number; role: 'system'; order: number; content: string } | null => {
  if (!state || !state.enabled || state.links.length === 0) return null;
  const rows = state.links.map((link) => {
    const tag = link.label || TAVERN_RELATION_ATTITUDE_LABELS[link.attitude];
    return `- ${link.fromName} → ${link.toName}（${tag}）${link.note ? `：${link.note}` : ''}`;
  });
  return {
    id: 'tavern_group_relations',
    depth: 3,
    role: 'system',
    order: 24,
    content: [
      '【当前场景人物关系网约束】',
      ...rows,
      '请严格遵守各角色之间的称呼、立场与隐藏关系，切勿混淆彼此态度。',
    ].join('\n'),
  };
};
