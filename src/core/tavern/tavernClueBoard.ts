/**
 * ST Mystery Clue Board & Epistemic Foreshadowing Ledger (Wave 22)
 *
 * 追踪未解伏笔、推理线索与「角色信息差（Epistemic Boundary）」——
 * 明确告知模型哪些秘密角色尚未察觉、哪些线索等待回收，有效杜绝 AI 读心/全知穿帮。
 */

export const TAVERN_CLUE_BOARD_STORAGE_KEY = 'ycy_tavern_clue_board_v1';

export type ClueStatus = 'unresolved' | 'secret_hidden_from_char' | 'resolved';

export interface TavernClueItem {
  id: string;
  title: string;
  detail: string;
  status: ClueStatus;
  entityTag?: string;
  floorRef?: number;
  resolutionNote?: string;
  createdAt: number;
}

export interface TavernClueBoardState {
  enabled: boolean;
  injectDepth: number;
  clues: TavernClueItem[];
  updatedAt: number;
}

export const CLUE_STATUS_META: Record<ClueStatus, { label: string; emoji: string; badgeClass: string }> = {
  unresolved: { label: '未解伏笔', emoji: '🔍', badgeClass: 'bg-amber-100 text-amber-800 border-amber-200' },
  secret_hidden_from_char: { label: '角色未知密情', emoji: '🤫', badgeClass: 'bg-rose-100 text-rose-800 border-rose-200' },
  resolved: { label: '已揭晓回收', emoji: '✅', badgeClass: 'bg-emerald-100 text-emerald-800 border-emerald-200' },
};

export const createDefaultClueBoardState = (): TavernClueBoardState => ({
  enabled: false,
  injectDepth: 3,
  clues: [],
  updatedAt: Date.now(),
});

export const addClueBoardItem = (
  state: TavernClueBoardState,
  title: string,
  detail = '',
  status: ClueStatus = 'unresolved',
  entityTag = '',
  floorRef?: number,
): TavernClueBoardState => {
  const cleanTitle = String(title || '').trim().slice(0, 60);
  if (!cleanTitle) return state;
  const item: TavernClueItem = {
    id: `clue_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    title: cleanTitle,
    detail: String(detail || '').trim().slice(0, 260),
    status,
    entityTag: String(entityTag || '').trim().slice(0, 24) || undefined,
    floorRef: Number.isInteger(floorRef) && (floorRef as number) > 0 ? floorRef : undefined,
    createdAt: Date.now(),
  };
  return {
    ...state,
    enabled: true,
    clues: [item, ...state.clues].slice(0, 50),
    updatedAt: Date.now(),
  };
};

export const updateClueStatus = (
  state: TavernClueBoardState,
  clueId: string,
  status: ClueStatus,
  resolutionNote?: string,
): TavernClueBoardState => ({
  ...state,
  clues: state.clues.map((c) => (
    c.id === clueId
      ? { ...c, status, resolutionNote: resolutionNote !== undefined ? resolutionNote.trim() : c.resolutionNote }
      : c
  )),
  updatedAt: Date.now(),
});

export const buildClueBoardPromptBlock = (state: TavernClueBoardState, charName = '角色'): string => {
  if (!state.enabled) return '';
  const secrets = state.clues.filter((c) => c.status === 'secret_hidden_from_char');
  const unresolved = state.clues.filter((c) => c.status === 'unresolved');
  if (secrets.length === 0 && unresolved.length === 0) return '';

  const lines = ['[Active Foreshadowing & Epistemic Boundaries]'];
  if (secrets.length > 0) {
    lines.push(`【严格信息差约束 — ${charName}目前尚不知情，禁止未查明前直接识破或读心】`);
    for (const s of secrets.slice(0, 8)) {
      lines.push(`- 🤫 ${s.title}${s.detail ? `：${s.detail}` : ''}`);
    }
  }
  if (unresolved.length > 0) {
    lines.push('【待推进/待回收的剧情伏笔与线索】');
    for (const u of unresolved.slice(0, 8)) {
      const meta = [u.entityTag ? `@${u.entityTag}` : '', u.floorRef ? `#${u.floorRef}楼` : ''].filter(Boolean).join(' ');
      lines.push(`- 🔍 ${u.title}${meta ? ` [${meta}]` : ''}${u.detail ? `：${u.detail}` : ''}`);
    }
  }
  return lines.join('\n');
};

type ClueStorageMap = Record<string, TavernClueBoardState>;

const readAllClueBoards = (): ClueStorageMap => {
  try {
    const raw = localStorage.getItem(TAVERN_CLUE_BOARD_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
};

export const loadTavernClueBoard = (cardId: string): TavernClueBoardState => {
  const all = readAllClueBoards();
  const saved = all[cardId];
  if (!saved || typeof saved !== 'object') return createDefaultClueBoardState();
  return {
    ...createDefaultClueBoardState(),
    ...saved,
    clues: Array.isArray(saved.clues) ? saved.clues : [],
    injectDepth: Number.isFinite(saved.injectDepth) ? Math.max(0, Math.min(12, Math.round(saved.injectDepth))) : 3,
  };
};

export const saveTavernClueBoard = (cardId: string, state: TavernClueBoardState): TavernClueBoardState => {
  const next: TavernClueBoardState = { ...state, updatedAt: Date.now() };
  try {
    const all = readAllClueBoards();
    all[cardId] = next;
    localStorage.setItem(TAVERN_CLUE_BOARD_STORAGE_KEY, JSON.stringify(all));
  } catch {
    // ignore
  }
  return next;
};
