import {
  normalizeTavernGenerationConfig,
  sanitizeTavernCustomCss,
  type TavernChatDisplayMode,
  type TavernGenerationConfig,
} from './tavernGeneration';

export interface TavernUiThemePayload {
  schema: 'phantouch_tavern_ui_theme_v1';
  name: string;
  description?: string;
  chatDisplayMode?: TavernChatDisplayMode;
  chatFontSize?: number;
  chatLineHeight?: number;
  chatFontFamily?: 'system' | 'serif' | 'mono';
  chatMaxWidth?: 'compact' | 'standard' | 'wide' | 'full';
  chatWidthPercent?: number;
  avatarShape?: 'circle' | 'rounded' | 'portrait';
  hideChatAvatars?: boolean;
  bubbleOpacity?: number;
  bubbleBlur?: boolean;
  reduceBlurEffects?: boolean;
  fastUiMode?: boolean;
  highContrast?: boolean;
  dialogueColor?: string;
  italicsColor?: string;
  showTimestamps?: boolean;
  showMessageIds?: boolean;
  collapseCodeBlocks?: boolean;
  customCss?: string;
  exportedAt?: number;
}

export interface TavernBuiltInUiThemePreset {
  id: string;
  name: string;
  badge: string;
  description: string;
  theme: Omit<TavernUiThemePayload, 'schema' | 'exportedAt'>;
}

export const TAVERN_BUILT_IN_UI_THEMES: TavernBuiltInUiThemePreset[] = [
  {
    id: 'sakura_luxe',
    name: '🌸 樱粉轻奢',
    badge: '默认',
    description: '柔和毛玻璃气泡 + 舒适阅读字号，兼顾立体感与精致感',
    theme: {
      name: '樱粉轻奢',
      chatDisplayMode: 'bubbles',
      chatFontSize: 14,
      chatLineHeight: 1.7,
      chatFontFamily: 'system',
      chatMaxWidth: 'standard',
      chatWidthPercent: 100,
      avatarShape: 'rounded',
      hideChatAvatars: false,
      bubbleOpacity: 95,
      bubbleBlur: true,
      reduceBlurEffects: false,
      dialogueColor: '#be185d',
      italicsColor: '#64748b',
    },
  },
  {
    id: 'parchment_novel',
    name: '📖 羊皮纸小说',
    badge: '长文',
    description: '文档流排版 + 衬线字体 + 宽松行距，适合万字长文沉浸阅读',
    theme: {
      name: '羊皮纸小说',
      chatDisplayMode: 'document',
      chatFontSize: 15,
      chatLineHeight: 1.9,
      chatFontFamily: 'serif',
      chatMaxWidth: 'wide',
      chatWidthPercent: 92,
      avatarShape: 'portrait',
      hideChatAvatars: true,
      bubbleOpacity: 98,
      bubbleBlur: false,
      reduceBlurEffects: true,
      dialogueColor: '#92400e',
      italicsColor: '#78716c',
    },
  },
  {
    id: 'deep_ocean_calm',
    name: '🌙 深海低噪',
    badge: '护眼',
    description: '低刺激蓝灰配色 + 高对比度 + 柔化动效，适合深夜长聊',
    theme: {
      name: '深海低噪',
      chatDisplayMode: 'bubbles',
      chatFontSize: 14,
      chatLineHeight: 1.75,
      chatFontFamily: 'system',
      chatMaxWidth: 'standard',
      chatWidthPercent: 96,
      avatarShape: 'circle',
      hideChatAvatars: false,
      bubbleOpacity: 92,
      bubbleBlur: false,
      reduceBlurEffects: true,
      highContrast: true,
      dialogueColor: '#0369a1',
      italicsColor: '#475569',
    },
  },
  {
    id: 'minimal_fast',
    name: '⚡ 极简纯享',
    badge: '性能',
    description: '极速零毛玻璃 + 隐藏头像 + 等宽紧凑结构，长对话丝滑不掉帧',
    theme: {
      name: '极简纯享',
      chatDisplayMode: 'bubbles',
      chatFontSize: 13,
      chatLineHeight: 1.65,
      chatFontFamily: 'mono',
      chatMaxWidth: 'full',
      chatWidthPercent: 100,
      hideChatAvatars: true,
      bubbleOpacity: 100,
      bubbleBlur: false,
      reduceBlurEffects: true,
      fastUiMode: true,
    },
  },
];

const HEX_COLOR_RE = /^#[0-9a-fA-F]{6}$/;

export const extractTavernUiThemeFromGeneration = (
  gen: TavernGenerationConfig,
  name = '我的酒馆主题',
): TavernUiThemePayload => ({
  schema: 'phantouch_tavern_ui_theme_v1',
  name: name.trim().slice(0, 48) || '我的酒馆主题',
  ...(gen.chatDisplayMode ? { chatDisplayMode: gen.chatDisplayMode } : {}),
  ...(gen.chatFontSize !== undefined ? { chatFontSize: gen.chatFontSize } : {}),
  ...(gen.chatLineHeight !== undefined ? { chatLineHeight: gen.chatLineHeight } : {}),
  ...(gen.chatFontFamily ? { chatFontFamily: gen.chatFontFamily } : {}),
  ...(gen.chatMaxWidth ? { chatMaxWidth: gen.chatMaxWidth } : {}),
  ...(gen.chatWidthPercent !== undefined ? { chatWidthPercent: gen.chatWidthPercent } : {}),
  ...(gen.avatarShape ? { avatarShape: gen.avatarShape } : {}),
  hideChatAvatars: gen.hideChatAvatars === true,
  ...(gen.bubbleOpacity !== undefined ? { bubbleOpacity: gen.bubbleOpacity } : {}),
  bubbleBlur: gen.bubbleBlur !== false,
  reduceBlurEffects: gen.reduceBlurEffects === true,
  fastUiMode: gen.fastUiMode === true,
  highContrast: gen.highContrast === true,
  ...(gen.dialogueColor ? { dialogueColor: gen.dialogueColor } : {}),
  ...(gen.italicsColor ? { italicsColor: gen.italicsColor } : {}),
  showTimestamps: gen.showTimestamps === true,
  showMessageIds: gen.showMessageIds === true,
  collapseCodeBlocks: gen.collapseCodeBlocks === true,
  ...(gen.customCss ? { customCss: gen.customCss } : {}),
  exportedAt: Date.now(),
});

export const serializeTavernUiThemeJson = (
  gen: TavernGenerationConfig,
  name = '我的酒馆主题',
): string => JSON.stringify(extractTavernUiThemeFromGeneration(gen, name), null, 2);

export const parseTavernUiThemeJson = (
  rawText: string,
): { theme: TavernUiThemePayload | null; error?: string } => {
  try {
    const parsed = JSON.parse(rawText);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return { theme: null, error: '主题 JSON 必须是对象结构' };
    }
    const obj = parsed as Record<string, unknown>;
    const name = typeof obj.name === 'string' && obj.name.trim()
      ? obj.name.trim().slice(0, 48)
      : '导入的酒馆主题';
    // 兼容 ST 主题常见别名字段（如 main_text_color / quote_text_color / blur_strength / chat_width）
    const dialogueColorRaw = typeof obj.dialogueColor === 'string'
      ? obj.dialogueColor.trim()
      : (typeof obj.quote_text_color === 'string' ? obj.quote_text_color.trim() : '');
    const italicsColorRaw = typeof obj.italicsColor === 'string'
      ? obj.italicsColor.trim()
      : (typeof obj.italics_text_color === 'string' ? obj.italics_text_color.trim() : '');
    const customCssRaw = typeof obj.customCss === 'string'
      ? obj.customCss
      : (typeof obj.custom_css === 'string' ? obj.custom_css : '');
    const hasKnownField = [
      'chatDisplayMode', 'chatFontSize', 'chatLineHeight', 'chatFontFamily',
      'chatMaxWidth', 'chatWidthPercent', 'avatarShape', 'hideChatAvatars',
      'bubbleOpacity', 'bubbleBlur', 'reduceBlurEffects', 'fastUiMode', 'highContrast',
      'dialogueColor', 'italicsColor', 'quote_text_color', 'italics_text_color',
      'customCss', 'custom_css', 'showTimestamps', 'showMessageIds', 'collapseCodeBlocks',
    ].some((k) => k in obj);
    if (!hasKnownField) {
      return { theme: null, error: '未识别到有效的视觉主题配置字段' };
    }
    const theme: TavernUiThemePayload = {
      schema: 'phantouch_tavern_ui_theme_v1',
      name,
      ...(obj.chatDisplayMode === 'bubbles' || obj.chatDisplayMode === 'document' || obj.chatDisplayMode === 'single'
        ? { chatDisplayMode: obj.chatDisplayMode }
        : {}),
      ...(typeof obj.chatFontSize === 'number' && Number.isFinite(obj.chatFontSize)
        ? { chatFontSize: Math.min(20, Math.max(12, Math.round(obj.chatFontSize))) }
        : {}),
      ...(typeof obj.chatLineHeight === 'number' && Number.isFinite(obj.chatLineHeight)
        ? { chatLineHeight: Math.round(Math.min(2.2, Math.max(1.4, obj.chatLineHeight)) * 100) / 100 }
        : {}),
      ...(obj.chatFontFamily === 'system' || obj.chatFontFamily === 'serif' || obj.chatFontFamily === 'mono'
        ? { chatFontFamily: obj.chatFontFamily }
        : {}),
      ...(obj.chatMaxWidth === 'compact' || obj.chatMaxWidth === 'standard' || obj.chatMaxWidth === 'wide' || obj.chatMaxWidth === 'full'
        ? { chatMaxWidth: obj.chatMaxWidth }
        : {}),
      ...(typeof obj.chatWidthPercent === 'number' && Number.isFinite(obj.chatWidthPercent)
        ? { chatWidthPercent: Math.min(100, Math.max(60, Math.round(obj.chatWidthPercent))) }
        : {}),
      ...(obj.avatarShape === 'circle' || obj.avatarShape === 'rounded' || obj.avatarShape === 'portrait'
        ? { avatarShape: obj.avatarShape }
        : {}),
      ...(typeof obj.hideChatAvatars === 'boolean' ? { hideChatAvatars: obj.hideChatAvatars } : {}),
      ...(typeof obj.bubbleOpacity === 'number' && Number.isFinite(obj.bubbleOpacity)
        ? { bubbleOpacity: Math.min(100, Math.max(60, Math.round(obj.bubbleOpacity))) }
        : {}),
      ...(typeof obj.bubbleBlur === 'boolean' ? { bubbleBlur: obj.bubbleBlur } : {}),
      ...(typeof obj.reduceBlurEffects === 'boolean' ? { reduceBlurEffects: obj.reduceBlurEffects } : {}),
      ...(typeof obj.fastUiMode === 'boolean' ? { fastUiMode: obj.fastUiMode } : {}),
      ...(typeof obj.highContrast === 'boolean' ? { highContrast: obj.highContrast } : {}),
      ...(HEX_COLOR_RE.test(dialogueColorRaw) ? { dialogueColor: dialogueColorRaw } : {}),
      ...(HEX_COLOR_RE.test(italicsColorRaw) ? { italicsColor: italicsColorRaw } : {}),
      ...(typeof obj.showTimestamps === 'boolean' ? { showTimestamps: obj.showTimestamps } : {}),
      ...(typeof obj.showMessageIds === 'boolean' ? { showMessageIds: obj.showMessageIds } : {}),
      ...(typeof obj.collapseCodeBlocks === 'boolean' ? { collapseCodeBlocks: obj.collapseCodeBlocks } : {}),
      ...(customCssRaw.trim() ? { customCss: sanitizeTavernCustomCss(customCssRaw) } : {}),
    };
    return { theme };
  } catch {
    return { theme: null, error: '主题 JSON 解析失败，请检查文件格式' };
  }
};

export const applyTavernUiThemeToGeneration = (
  current: TavernGenerationConfig,
  theme: Omit<TavernUiThemePayload, 'schema' | 'exportedAt'>,
): TavernGenerationConfig => normalizeTavernGenerationConfig({
  ...current,
  chatDisplayMode: theme.chatDisplayMode ?? 'bubbles',
  chatFontSize: theme.chatFontSize,
  chatLineHeight: theme.chatLineHeight,
  chatFontFamily: theme.chatFontFamily === 'system' ? undefined : theme.chatFontFamily,
  chatMaxWidth: theme.chatMaxWidth,
  chatWidthPercent: theme.chatWidthPercent,
  avatarShape: theme.avatarShape,
  hideChatAvatars: theme.hideChatAvatars === true ? true : undefined,
  bubbleOpacity: theme.bubbleOpacity,
  bubbleBlur: theme.bubbleBlur === false ? false : undefined,
  reduceBlurEffects: theme.reduceBlurEffects === true ? true : undefined,
  fastUiMode: theme.fastUiMode === true ? true : undefined,
  highContrast: theme.highContrast === true ? true : undefined,
  dialogueColor: theme.dialogueColor,
  italicsColor: theme.italicsColor,
  ...(theme.showTimestamps !== undefined ? { showTimestamps: theme.showTimestamps || undefined } : {}),
  ...(theme.showMessageIds !== undefined ? { showMessageIds: theme.showMessageIds || undefined } : {}),
  ...(theme.collapseCodeBlocks !== undefined ? { collapseCodeBlocks: theme.collapseCodeBlocks || undefined } : {}),
  ...(theme.customCss !== undefined ? { customCss: theme.customCss || undefined } : {}),
});
