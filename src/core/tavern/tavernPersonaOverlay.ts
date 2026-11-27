/**
 * ST `Persona Management Extended` 临时场景人设补丁：
 * 按角色卡独立保存，在不修改玩家主档人设的前提下，为当前剧情叠加临时伪装、伤势、特殊身份或关系背景。
 */

export const TAVERN_PERSONA_OVERLAY_STORAGE_KEY = 'ycy_tavern_persona_overlay_v1';
export const MAX_PERSONA_OVERLAY_LENGTH = 1_500;

export interface TavernPersonaOverlayState {
  enabled: boolean;
  /** 临时称呼覆盖（留空则沿用主档人设名） */
  tempAlias?: string;
  /** 临时身份/状态/外貌补丁正文 */
  note: string;
  updatedAt?: number;
}

export const DEFAULT_TAVERN_PERSONA_OVERLAY: TavernPersonaOverlayState = {
  enabled: false,
  tempAlias: '',
  note: '',
};

export interface PersonaOverlayChip {
  id: string;
  label: string;
  text: string;
}

export const BUILT_IN_PERSONA_OVERLAY_CHIPS: readonly PersonaOverlayChip[] = [
  { id: 'po_disguise', label: '🕵️ 伪装身份', text: '当前正以匿名旅人的身份隐藏真实来历，举止低调谨慎。' },
  { id: 'po_injured', label: '🩹 轻伤在身', text: '左肩带有未痊愈的擦伤，动作受限但尽量掩饰不让对方察觉。' },
  { id: 'po_first_meet', label: '🤝 初次相遇', text: '与对方此前素未谋面，对彼此背景仅有零星传闻。' },
  { id: 'po_amnesia', label: '🌫️ 记忆断片', text: '丢失了近三日的记忆片段，只记得醒来时手里的那枚信物。' },
  { id: 'po_investigate', label: '🔎 暗中调查', text: '表面配合日常对话，暗中在收集关于本场景异常事件的线索。' },
];

type OverlayMap = Record<string, TavernPersonaOverlayState>;

const readOverlayMap = (): OverlayMap => {
  try {
    if (typeof localStorage === 'undefined') return {};
    const raw = localStorage.getItem(TAVERN_PERSONA_OVERLAY_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? (parsed as OverlayMap) : {};
  } catch {
    return {};
  }
};

const writeOverlayMap = (map: OverlayMap): void => {
  try {
    if (typeof localStorage === 'undefined') return;
    localStorage.setItem(TAVERN_PERSONA_OVERLAY_STORAGE_KEY, JSON.stringify(map));
  } catch {}
};

export const normalizeTavernPersonaOverlay = (raw: unknown): TavernPersonaOverlayState => {
  const obj = raw && typeof raw === 'object' && !Array.isArray(raw) ? (raw as Record<string, unknown>) : {};
  const note = typeof obj.note === 'string' ? obj.note.trim().slice(0, MAX_PERSONA_OVERLAY_LENGTH) : '';
  const tempAlias = typeof obj.tempAlias === 'string' ? obj.tempAlias.trim().slice(0, 40) : '';
  const updatedAt = typeof obj.updatedAt === 'number' && Number.isFinite(obj.updatedAt) ? obj.updatedAt : undefined;
  return {
    enabled: obj.enabled === true && (note.length > 0 || tempAlias.length > 0),
    ...(tempAlias ? { tempAlias } : {}),
    note,
    ...(updatedAt ? { updatedAt } : {}),
  };
};

export const loadTavernPersonaOverlay = (cardId: string): TavernPersonaOverlayState => {
  if (!cardId) return { ...DEFAULT_TAVERN_PERSONA_OVERLAY };
  const map = readOverlayMap();
  return normalizeTavernPersonaOverlay(map[cardId]);
};

export const saveTavernPersonaOverlay = (
  cardId: string,
  patch: Partial<TavernPersonaOverlayState>,
): TavernPersonaOverlayState => {
  if (!cardId) return normalizeTavernPersonaOverlay(patch);
  const map = readOverlayMap();
  const prev = normalizeTavernPersonaOverlay(map[cardId]);
  const next = normalizeTavernPersonaOverlay({
    ...prev,
    ...patch,
    updatedAt: Date.now(),
  });
  if (!next.note && !next.tempAlias) {
    delete map[cardId];
  } else {
    map[cardId] = next;
  }
  writeOverlayMap(map);
  return next;
};

/**
 * 拼装可注入系统提示词的临时人设补丁段落（关闭或为空时返回空字符串）。
 */
export const buildPersonaOverlayPromptSection = (
  state: TavernPersonaOverlayState | null | undefined,
): string => {
  if (!state || !state.enabled) return '';
  const lines: string[] = [];
  if (state.tempAlias?.trim()) lines.push(`临时化名/称呼：${state.tempAlias.trim()}`);
  if (state.note?.trim()) lines.push(state.note.trim());
  if (lines.length === 0) return '';
  return `【当前场景临时玩家身份补丁（仅本段剧情生效）】\n${lines.join('\n')}`;
};
