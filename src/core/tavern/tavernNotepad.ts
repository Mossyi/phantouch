import { expandTavernMacros, type TavernMacroContext } from './tavernMacros';

export const TAVERN_NOTEPAD_STORAGE_PREFIX = 'ycy_tavern_notepad_v1_';
export const TAVERN_NOTEPAD_MAX_LENGTH = 8_000;

export interface TavernNotepadState {
  content: string;
  injectToPrompt: boolean;
  depth: number;
  role: 'system' | 'user' | 'assistant';
  updatedAt: number;
}

export const DEFAULT_TAVERN_NOTEPAD_STATE: TavernNotepadState = {
  content: '',
  injectToPrompt: false,
  depth: 1,
  role: 'system',
  updatedAt: 0,
};

export const normalizeTavernNotepadState = (value: unknown): TavernNotepadState => {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    return { ...DEFAULT_TAVERN_NOTEPAD_STATE };
  }
  const raw = value as Record<string, unknown>;
  const content = typeof raw.content === 'string' ? raw.content.slice(0, TAVERN_NOTEPAD_MAX_LENGTH) : '';
  const depthRaw = Number(raw.depth);
  const depth = Number.isFinite(depthRaw) ? Math.min(20, Math.max(0, Math.round(depthRaw))) : 1;
  const role: 'system' | 'user' | 'assistant' = raw.role === 'user' || raw.role === 'assistant' ? raw.role : 'system';
  const updatedAt = Number.isFinite(Number(raw.updatedAt)) && Number(raw.updatedAt) > 0 ? Math.round(Number(raw.updatedAt)) : 0;
  return {
    content,
    injectToPrompt: raw.injectToPrompt === true,
    depth,
    role,
    updatedAt,
  };
};

export const loadTavernNotepad = (cardId: string): TavernNotepadState => {
  if (!cardId || typeof localStorage === 'undefined') return { ...DEFAULT_TAVERN_NOTEPAD_STATE };
  try {
    const raw = localStorage.getItem(`${TAVERN_NOTEPAD_STORAGE_PREFIX}${cardId}`);
    if (!raw) return { ...DEFAULT_TAVERN_NOTEPAD_STATE };
    return normalizeTavernNotepadState(JSON.parse(raw));
  } catch {
    return { ...DEFAULT_TAVERN_NOTEPAD_STATE };
  }
};

export const saveTavernNotepad = (cardId: string, state: TavernNotepadState): TavernNotepadState => {
  const normalized: TavernNotepadState = {
    ...normalizeTavernNotepadState(state),
    updatedAt: Date.now(),
  };
  if (cardId && typeof localStorage !== 'undefined') {
    try {
      if (!normalized.content.trim() && !normalized.injectToPrompt) {
        localStorage.removeItem(`${TAVERN_NOTEPAD_STORAGE_PREFIX}${cardId}`);
      } else {
        localStorage.setItem(`${TAVERN_NOTEPAD_STORAGE_PREFIX}${cardId}`, JSON.stringify(normalized));
      }
    } catch {}
  }
  return normalized;
};

export const buildTavernNotepadDepthEntry = (
  state: TavernNotepadState,
  macroContext?: TavernMacroContext,
): { id: string; depth: number; role: 'system' | 'user' | 'assistant'; order: number; content: string } | null => {
  if (!state.injectToPrompt || !state.content.trim()) return null;
  const expanded = macroContext ? expandTavernMacros(state.content, macroContext).trim() : state.content.trim();
  if (!expanded) return null;
  return {
    id: 'tavern_chat_notepad',
    depth: state.depth,
    role: state.role,
    order: 350,
    content: `【剧情便签备忘】\n${expanded}`,
  };
};
