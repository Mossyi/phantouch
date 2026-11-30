/**
 * 角色级独立主题配色 / 气泡样式覆盖（Per-Character Theme & Bubble Style Override）
 *
 * 为不同角色卡保存独立的视觉皮肤（内置 6 套精选主题预设 + 气泡/文档/单屏模式覆盖 + 头像形状 +
 * 主题色/气泡底色/字色/台词染色/圆角 + 安全净化后的自定义 CSS），切换角色自动实时生效。
 */

import {
  sanitizeTavernCustomCss,
  type TavernAvatarShape,
  type TavernChatDisplayMode,
} from './tavernGeneration';

export interface TavernCardThemeOverride {
  presetId?: string;
  chatDisplayMode?: 'inherit' | TavernChatDisplayMode;
  avatarShape?: 'inherit' | TavernAvatarShape;
  accentColor?: string;
  aiBubbleBg?: string;
  aiBubbleText?: string;
  userBubbleBg?: string;
  userBubbleText?: string;
  dialogueColor?: string;
  italicsColor?: string;
  bubbleRadius?: number;
  customCss?: string;
}

export interface TavernCardThemePreset {
  id: string;
  name: string;
  badge: string;
  swatch: string;
  override: TavernCardThemeOverride;
}

export const TAVERN_CARD_THEME_PRESETS: readonly TavernCardThemePreset[] = [
  {
    id: 'sakura',
    name: '樱花物语',
    badge: '粉嫩柔光',
    swatch: '#ec4899',
    override: {
      presetId: 'sakura',
      chatDisplayMode: 'bubbles',
      avatarShape: 'circle',
      accentColor: '#ec4899',
      aiBubbleBg: '#fff5f8',
      aiBubbleText: '#3b1d2e',
      userBubbleBg: '#fce7f3',
      userBubbleText: '#500724',
      dialogueColor: '#db2777',
      italicsColor: '#9d6b84',
      bubbleRadius: 20,
    },
  },
  {
    id: 'cyber_neon',
    name: '赛博霓虹',
    badge: '深空电光',
    swatch: '#06b6d4',
    override: {
      presetId: 'cyber_neon',
      chatDisplayMode: 'bubbles',
      avatarShape: 'rounded',
      accentColor: '#06b6d4',
      aiBubbleBg: '#0f172a',
      aiBubbleText: '#e2e8f0',
      userBubbleBg: '#1e1b4b',
      userBubbleText: '#e0e7ff',
      dialogueColor: '#22d3ee',
      italicsColor: '#94a3b8',
      bubbleRadius: 14,
    },
  },
  {
    id: 'ink_parchment',
    name: '古卷羊皮',
    badge: '轻小说文档',
    swatch: '#b45309',
    override: {
      presetId: 'ink_parchment',
      chatDisplayMode: 'document',
      avatarShape: 'portrait',
      accentColor: '#b45309',
      aiBubbleBg: '#fdf6e3',
      aiBubbleText: '#3e2c1c',
      userBubbleBg: '#f5ebd1',
      userBubbleText: '#4a3420',
      dialogueColor: '#9a3412',
      italicsColor: '#78624b',
      bubbleRadius: 12,
    },
  },
  {
    id: 'midnight_velvet',
    name: '午夜天鹅绒',
    badge: '暗紫梦境',
    swatch: '#8b5cf6',
    override: {
      presetId: 'midnight_velvet',
      chatDisplayMode: 'bubbles',
      avatarShape: 'portrait',
      accentColor: '#8b5cf6',
      aiBubbleBg: '#1e1633',
      aiBubbleText: '#f1ebff',
      userBubbleBg: '#312054',
      userBubbleText: '#f5f3ff',
      dialogueColor: '#c4b5fd',
      italicsColor: '#a78bfa',
      bubbleRadius: 18,
    },
  },
  {
    id: 'emerald_forest',
    name: '翡翠秘境',
    badge: '森系清透',
    swatch: '#10b981',
    override: {
      presetId: 'emerald_forest',
      chatDisplayMode: 'bubbles',
      avatarShape: 'rounded',
      accentColor: '#10b981',
      aiBubbleBg: '#ecfdf5',
      aiBubbleText: '#064e3b',
      userBubbleBg: '#d1fae5',
      userBubbleText: '#065f46',
      dialogueColor: '#047857',
      italicsColor: '#4b7b6b',
      bubbleRadius: 18,
    },
  },
  {
    id: 'crimson_gothic',
    name: '绯红哥特',
    badge: '暗红魅影',
    swatch: '#e11d48',
    override: {
      presetId: 'crimson_gothic',
      chatDisplayMode: 'bubbles',
      avatarShape: 'portrait',
      accentColor: '#e11d48',
      aiBubbleBg: '#1f0d16',
      aiBubbleText: '#fce7f3',
      userBubbleBg: '#4c0519',
      userBubbleText: '#ffe4e6',
      dialogueColor: '#fb7185',
      italicsColor: '#fda4af',
      bubbleRadius: 16,
    },
  },
  {
    id: 'celestial_macaron',
    name: '马卡龙星空',
    badge: 'ST 经典梦幻',
    swatch: '#a78bfa',
    override: {
      presetId: 'celestial_macaron',
      chatDisplayMode: 'bubbles',
      avatarShape: 'circle',
      accentColor: '#a78bfa',
      aiBubbleBg: '#f6f3ff',
      aiBubbleText: '#31234a',
      userBubbleBg: '#ffeef7',
      userBubbleText: '#4a1d39',
      dialogueColor: '#7c3aed',
      italicsColor: '#8b74a8',
      bubbleRadius: 20,
    },
  },
  {
    id: 'cappuccino',
    name: '卡布奇诺',
    badge: 'ST 暖咖护眼',
    swatch: '#a16207',
    override: {
      presetId: 'cappuccino',
      chatDisplayMode: 'document',
      avatarShape: 'rounded',
      accentColor: '#b45309',
      aiBubbleBg: '#2b221e',
      aiBubbleText: '#f3e7d8',
      userBubbleBg: '#3c2f29',
      userBubbleText: '#faeeda',
      dialogueColor: '#f59e0b',
      italicsColor: '#c7b29c',
      bubbleRadius: 14,
    },
  },
  {
    id: 'st_azure',
    name: '蔚蓝深海',
    badge: 'ST 经典蓝调',
    swatch: '#0284c7',
    override: {
      presetId: 'st_azure',
      chatDisplayMode: 'bubbles',
      avatarShape: 'rounded',
      accentColor: '#0284c7',
      aiBubbleBg: '#0c1e35',
      aiBubbleText: '#e0f2fe',
      userBubbleBg: '#16355a',
      userBubbleText: '#f0f9ff',
      dialogueColor: '#38bdf8',
      italicsColor: '#93c5fd',
      bubbleRadius: 16,
    },
  },
  {
    id: 'dark_lite',
    name: '极简暗夜',
    badge: 'ST 零干扰暗黑',
    swatch: '#475569',
    override: {
      presetId: 'dark_lite',
      chatDisplayMode: 'document',
      avatarShape: 'rounded',
      accentColor: '#64748b',
      aiBubbleBg: '#18181b',
      aiBubbleText: '#e4e4e7',
      userBubbleBg: '#27272a',
      userBubbleText: '#f4f4f5',
      dialogueColor: '#f8fafc',
      italicsColor: '#a1a1aa',
      bubbleRadius: 12,
    },
  },
];

const CARD_THEMES_STORAGE_KEY = 'ycy_tavern_card_themes_v1';
const MAX_STORED_CARD_THEMES = 200;

const sanitizeHexColor = (value: unknown): string | undefined => {
  if (typeof value !== 'string') return undefined;
  const trimmed = value.trim();
  return /^#[0-9a-fA-F]{6}$/.test(trimmed) ? trimmed.toLowerCase() : undefined;
};

export const normalizeCardThemeOverride = (value: unknown): TavernCardThemeOverride | null => {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const raw = value as Record<string, unknown>;
  const out: TavernCardThemeOverride = {};

  if (typeof raw.presetId === 'string' && raw.presetId.trim()) {
    out.presetId = raw.presetId.trim().slice(0, 48);
  }
  if (raw.chatDisplayMode === 'inherit' || raw.chatDisplayMode === 'bubbles' || raw.chatDisplayMode === 'document' || raw.chatDisplayMode === 'single') {
    if (raw.chatDisplayMode !== 'inherit') out.chatDisplayMode = raw.chatDisplayMode;
  }
  if (raw.avatarShape === 'inherit' || raw.avatarShape === 'circle' || raw.avatarShape === 'rounded' || raw.avatarShape === 'portrait') {
    if (raw.avatarShape !== 'inherit') out.avatarShape = raw.avatarShape;
  }

  const accentColor = sanitizeHexColor(raw.accentColor);
  if (accentColor) out.accentColor = accentColor;
  const aiBubbleBg = sanitizeHexColor(raw.aiBubbleBg);
  if (aiBubbleBg) out.aiBubbleBg = aiBubbleBg;
  const aiBubbleText = sanitizeHexColor(raw.aiBubbleText);
  if (aiBubbleText) out.aiBubbleText = aiBubbleText;
  const userBubbleBg = sanitizeHexColor(raw.userBubbleBg);
  if (userBubbleBg) out.userBubbleBg = userBubbleBg;
  const userBubbleText = sanitizeHexColor(raw.userBubbleText);
  if (userBubbleText) out.userBubbleText = userBubbleText;
  const dialogueColor = sanitizeHexColor(raw.dialogueColor);
  if (dialogueColor) out.dialogueColor = dialogueColor;
  const italicsColor = sanitizeHexColor(raw.italicsColor);
  if (italicsColor) out.italicsColor = italicsColor;

  if (typeof raw.bubbleRadius === 'number' && Number.isFinite(raw.bubbleRadius)) {
    out.bubbleRadius = Math.max(6, Math.min(28, Math.round(raw.bubbleRadius)));
  }

  const cleanedCss = sanitizeTavernCustomCss(typeof raw.customCss === 'string' ? raw.customCss : '');
  if (cleanedCss) out.customCss = cleanedCss;

  return Object.keys(out).length > 0 ? out : null;
};

const readThemeMap = (): Record<string, TavernCardThemeOverride> => {
  if (typeof localStorage === 'undefined') return {};
  try {
    const raw = localStorage.getItem(CARD_THEMES_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
    const result: Record<string, TavernCardThemeOverride> = {};
    for (const [k, v] of Object.entries(parsed as Record<string, unknown>)) {
      if (!k || k.length > 120) continue;
      const norm = normalizeCardThemeOverride(v);
      if (norm) result[k] = norm;
    }
    return result;
  } catch {
    return {};
  }
};

export const loadCardThemeOverride = (cardId?: string | null): TavernCardThemeOverride | null => {
  if (!cardId) return null;
  return readThemeMap()[cardId] || null;
};

export const saveCardThemeOverride = (
  cardId: string,
  override: TavernCardThemeOverride | null,
): TavernCardThemeOverride | null => {
  if (!cardId || typeof localStorage === 'undefined') return null;
  const map = readThemeMap();
  const normalized = override ? normalizeCardThemeOverride(override) : null;
  if (normalized) {
    map[cardId] = normalized;
    const keys = Object.keys(map);
    if (keys.length > MAX_STORED_CARD_THEMES) {
      for (const oldKey of keys.slice(0, keys.length - MAX_STORED_CARD_THEMES)) {
        if (oldKey !== cardId) delete map[oldKey];
      }
    }
  } else {
    delete map[cardId];
  }
  try {
    localStorage.setItem(CARD_THEMES_STORAGE_KEY, JSON.stringify(map));
  } catch {
    // 忽略配额错误
  }
  return normalized;
};

/**
 * 将角色级主题覆盖编译为作用域严格限定在 `.tavern-chat-root` 的安全 CSS。
 */
export const buildCardThemeScopedCss = (override?: TavernCardThemeOverride | null): string => {
  const norm = normalizeCardThemeOverride(override);
  if (!norm) return '';
  const rules: string[] = [];
  // Emit explicit selectors for older Android WebViews as well as modern engines.
  const scopedMessages = (role: 'ai' | 'user', suffix = '') =>
    [`.liquid-bubble-${role}`, `.tavern-document-${role}`]
      .flatMap((selector) => ['html[data-theme] ', ''].map((prefix) => `${prefix}.tavern-chat-root ${selector}${suffix}`))
      .join(', ');

  if (norm.accentColor) {
    rules.push(`html[data-theme] .tavern-chat-root, .tavern-chat-root { --tavern-card-accent: ${norm.accentColor}; }`);
    rules.push(`${scopedMessages('ai')} { border-color: ${norm.accentColor}44 !important; }`);
  }
  if (norm.aiBubbleBg || norm.aiBubbleText || norm.bubbleRadius !== undefined) {
    const props: string[] = [];
    if (norm.aiBubbleBg) props.push(`background: ${norm.aiBubbleBg} !important;`);
    if (norm.aiBubbleText) props.push(`color: ${norm.aiBubbleText} !important;`);
    if (norm.bubbleRadius !== undefined) props.push(`border-radius: ${norm.bubbleRadius}px !important;`);
    rules.push(`${scopedMessages('ai')} { ${props.join(' ')} }`);
    if (norm.aiBubbleText) {
      rules.push(`${scopedMessages('ai', ' .text-slate-800')} { color: ${norm.aiBubbleText} !important; }`);
    }
  }
  if (norm.userBubbleBg || norm.userBubbleText || norm.bubbleRadius !== undefined) {
    const props: string[] = [];
    if (norm.userBubbleBg) props.push(`background: ${norm.userBubbleBg} !important;`);
    if (norm.userBubbleText) props.push(`color: ${norm.userBubbleText} !important;`);
    if (norm.bubbleRadius !== undefined) props.push(`border-radius: ${norm.bubbleRadius}px !important;`);
    rules.push(`${scopedMessages('user')} { ${props.join(' ')} }`);
    if (norm.userBubbleText) {
      rules.push(`${scopedMessages('user', ' .text-white')} { color: ${norm.userBubbleText} !important; }`);
    }
  }
  if (norm.aiBubbleText || norm.userBubbleText) {
    if (norm.aiBubbleText) rules.push(`.tavern-chat-root .tavern-document-ai .tavern-document-name { color: ${norm.aiBubbleText} !important; }`);
    if (norm.userBubbleText) rules.push(`.tavern-chat-root .tavern-document-user .tavern-document-name { color: ${norm.userBubbleText} !important; }`);
  }
  if (norm.dialogueColor) {
    rules.push(`html[data-theme] .tavern-chat-root .tavern-dialogue-quote, .tavern-chat-root .tavern-dialogue-quote { color: ${norm.dialogueColor} !important; }`);
  }
  if (norm.italicsColor) {
    rules.push(`html[data-theme] .tavern-chat-root .tavern-narrative-italic, .tavern-chat-root .tavern-narrative-italic, ${scopedMessages('ai', ' em')} { color: ${norm.italicsColor} !important; }`);
  }
  if (norm.chatDisplayMode === 'single') {
    rules.push('.tavern-chat-root .tavern-msg-row:not(:last-of-type) { display: none !important; }');
    rules.push('.tavern-chat-root .tavern-msg-row:last-of-type { margin-top: auto; }');
  }
  if (norm.avatarShape === 'circle') {
    rules.push(`.tavern-chat-root .tavern-msg-avatar { border-radius: 9999px !important; }`);
  } else if (norm.avatarShape === 'rounded') {
    rules.push(`.tavern-chat-root .tavern-msg-avatar { border-radius: 10px !important; }`);
  } else if (norm.avatarShape === 'portrait') {
    rules.push(`.tavern-chat-root .tavern-msg-avatar { border-radius: 10px !important; height: 48px !important; width: 34px !important; }`);
  }
  if (norm.customCss) {
    // 强制将自定义 CSS 的顶层选择器限定在 .tavern-chat-root 作用域内，防止污染全局急停/导航栏
    const scopedCustom = norm.customCss
      .replace(/(^|[}\n])\s*([^@{}\n][^{}]*)\{/g, (_m, sep: string, rawSel: string) => {
        const scopedSel = rawSel
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean)
          .map((s) => (s.includes('.tavern-chat-root') ? s : `.tavern-chat-root ${s}`))
          .join(', ');
        return `${sep}${scopedSel} {`;
      });
    rules.push(scopedCustom);
  }

  return rules.join('\n');
};
