import { readLargeTavernValue, readLargeTavernValueAsync, writeLargeTavernValueAsync } from './tavernLargeStorage';
import {
  IMMERSIVE_GROUP_PLAY, IMMERSIVE_SKETCH_PLAY, IMMERSIVE_TEMPLATE_CATEGORIES, normalizeImmersiveTemplateId,
  type CustomImmersiveTemplateId, type ImmersiveTemplate, type ImmersiveTemplateOverrides,
} from './immersiveTemplates';

export const IMMERSIVE_TEMPLATE_STORAGE_KEY = 'ycy_tavern_immersive_templates';
export const MAX_CUSTOM_IMMERSIVE_TEMPLATES = 50;

const cleanLabel = (value: unknown, limit: number) => typeof value === 'string'
  ? value.replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, limit) : '';

const labelPair = (value: unknown): ImmersiveTemplate['group'] => Array.isArray(value)
  ? [cleanLabel(value[0], 20), cleanLabel(value[1], 32)]
  : [cleanLabel(value, 20), ''];

const luminance = (hex: string): number => {
  const channel = (offset: number) => {
    const value = parseInt(hex.slice(offset, offset + 2), 16) / 255;
    return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
  };
  return channel(1) * 0.2126 + channel(3) * 0.7152 + channel(5) * 0.0722;
};

export const readImmersiveTemplateDefinition = (value: unknown): ImmersiveTemplate | null => {
  if (!value || typeof value !== 'object') return null;
  const raw = value as Record<string, unknown>;
  const title = cleanLabel(raw.title, 24);
  const group = labelPair(raw.group);
  const sketch = labelPair(raw.sketch);
  const memory = labelPair(raw.memory);
  const moves = labelPair(raw.moves);
  const colors = raw.colors;
  if (![title, group[0], sketch[0], memory[0], moves[0]].every(Boolean) ||
    !Array.isArray(colors) || colors.length !== 3 || !colors.every(color => typeof color === 'string' && /^#[0-9a-f]{6}$/i.test(color))) return null;
  const base = luminance(colors[0]);
  const panel = luminance(colors[1]);
  const accent = luminance(colors[2]);
  if ((Math.min(accent, luminance('#e4dcd6')) + 0.05) / (Math.max(base, panel) + 0.05) < 4.5) return null;
  const groupPlay = Object.keys(IMMERSIVE_GROUP_PLAY).find(key => key === raw.groupPlay) as ImmersiveTemplate['groupPlay'] | undefined;
  const sketchPlay = Object.keys(IMMERSIVE_SKETCH_PLAY).find(key => key === raw.sketchPlay) as ImmersiveTemplate['sketchPlay'] | undefined;
  if (!groupPlay || !sketchPlay) return null;
  return {
    title, category: IMMERSIVE_TEMPLATE_CATEGORIES.find(category => category === raw.category) || '其他',
    colors: [colors[0], colors[1], colors[2]], group, sketch, memory, moves, groupPlay, sketchPlay,
  };
};

export const parseGeneratedImmersiveTemplate = (text: string): ImmersiveTemplate | null => {
  const start = text.indexOf('{');
  const end = text.lastIndexOf('}');
  if (start === -1 || end <= start || end - start > 8_000) return null;
  try { return readImmersiveTemplateDefinition(JSON.parse(text.slice(start, end + 1))); }
  catch { return null; }
};

const parseLibrary = (serialized: string | null): ImmersiveTemplateOverrides => {
  const templates: ImmersiveTemplateOverrides = {};
  try {
    const data: unknown = JSON.parse(serialized || '{}');
    if (!data || typeof data !== 'object' || Array.isArray(data)) return templates;
    let customCount = 0;
    for (const [key, value] of Object.entries(data)) {
      const id = normalizeImmersiveTemplateId(key);
      if (!id || (id.startsWith('custom_') && customCount >= MAX_CUSTOM_IMMERSIVE_TEMPLATES)) continue;
      const template = readImmersiveTemplateDefinition(value);
      if (!template) continue;
      templates[id] = template;
      if (id.startsWith('custom_')) customCount++;
    }
  } catch {}
  return templates;
};

export const loadImmersiveTemplateLibrary = () => parseLibrary(readLargeTavernValue(IMMERSIVE_TEMPLATE_STORAGE_KEY));
export const loadImmersiveTemplateLibraryAsync = async () => parseLibrary(await readLargeTavernValueAsync(IMMERSIVE_TEMPLATE_STORAGE_KEY));
export const saveImmersiveTemplateLibrary = async (templates: ImmersiveTemplateOverrides) => (
  await writeLargeTavernValueAsync(IMMERSIVE_TEMPLATE_STORAGE_KEY, JSON.stringify(templates))
).persisted;

export const createCustomImmersiveTemplateId = (): CustomImmersiveTemplateId => (
  `custom_${globalThis.crypto?.randomUUID?.().replace(/-/g, '') || `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 12)}`}`
);

export const IMMERSIVE_TEMPLATE_DESIGN_PROMPT = [
  '你是界面模板设计助手。根据用户的描述只返回一个 JSON 对象。生成配色、栏目名称和两种现成的互动玩法。',
  '不要生成剧情、人物设定、开场白、正文、提示词、命令、HTML 或 CSS。',
  'title 为 1 到 24 字符模板名。colors 是 3 个 #RRGGBB，依次为深色背景、深色面板和高对比浅色强调色。',
  'group、sketch、memory、moves 分别为来讯、片段、记忆和下一步的栏目名，每项是 ["中文名","可选副标题"]。',
  `category 必须是 ${IMMERSIVE_TEMPLATE_CATEGORIES.join('、')} 之一。`,
  `groupPlay 必须选 ${Object.entries(IMMERSIVE_GROUP_PLAY).map(([key, label]) => `${key}（${label}）`).join('、')} 之一。`,
  `sketchPlay 必须选 ${Object.entries(IMMERSIVE_SKETCH_PLAY).map(([key, label]) => `${key}（${label}）`).join('、')} 之一。`,
].join('\n');
