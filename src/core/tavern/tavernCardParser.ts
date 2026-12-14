import { TavernCharacterCard, TavernCharacterExpressions, TavernEmotionKey, type TavernPixelPreset } from './tavernTypes';
import { expandTavernMacros } from './tavernMacros';
import { renderTavernStoryString, type TavernStoryStringTemplateId } from './tavernStoryString';
import {
  normalizeExpressions,
  normalizeSceneWallpaper,
  normalizeSceneWallpaperOverlay,
  normalizeSceneWallpaperFit,
  normalizeSceneWallpaperBlur,
} from './tavernData';
import { readCardTwists } from './tavernRpgFun';
import { importStRegexScripts, type SillyTavernRegexScript } from './tavernRegexScripts';
import { TAVERN_EMOTION_KEYS } from './tavernEmotions';
import {
  buildZipBytes,
  MAX_PNG_CARD_BYTES,
  embedCardMetadataIntoPng,
  extractPngCardTextChunks,
  parseZipEntries,
} from './zipAndPngUtils';
import {
  DEFAULT_TAVERN_WORLDBOOK_TOKEN_BUDGET,
  buildTavernWorldbookInjection,
  importTavernWorldbooks,
  loadTavernWorldbooks,
  normalizeTavernWorldbookEntry,
  type TavernWorldbook,
  type TavernWorldbookDepthEntry,
  type TavernWorldbookDroppedMatch,
  type TavernWorldbookMatch,
  type TavernWorldbookPosition,
  type TavernWorldbookScanData,
} from './tavernWorldbooks';
import type { TavernMacroContext } from './tavernMacros';

export interface PixelTavernPluginAction {
  id: string;
  label: string;
  message: string;
  preventAutoExecute?: boolean;
}

export interface PixelTavernPluginBundle {
  id: string;
  name: string;
  description: string;
  prompt?: string;
  actions: PixelTavernPluginAction[];
}

export interface TavernZipBundleResult {
  card: TavernCharacterCard | null;
  cards: TavernCharacterCard[];
  extraWorldbooks: TavernWorldbook[];
  extraRegexScripts: SillyTavernRegexScript[];
  extraPresetJsons: Array<{ name: string; jsonText: string }>;
  pixelPlugins: PixelTavernPluginBundle[];
}

const mapWorldbookPositionValue = (rawPos: unknown): TavernWorldbookPosition | null => {
  if (rawPos === 0 || rawPos === '0' || rawPos === 'before_char') return 'before_char';
  if (rawPos === 1 || rawPos === '1' || rawPos === 'after_char') return 'after_char';
  if (rawPos === 2 || rawPos === '2' || rawPos === 'before_an' || rawPos === 'an_top') return 'before_an';
  if (rawPos === 3 || rawPos === '3' || rawPos === 'after_an' || rawPos === 'an_bottom') return 'after_an';
  if (rawPos === 4 || rawPos === '4' || rawPos === 'in_chat' || rawPos === 'at_depth') return 'in_chat';
  if (rawPos === 5 || rawPos === '5' || rawPos === 'before_em' || rawPos === 'em_top') return 'before_em';
  if (rawPos === 6 || rawPos === '6' || rawPos === 'after_em' || rawPos === 'em_bottom') return 'after_em';
  if (rawPos === 7 || rawPos === '7' || rawPos === 'outlet') return 'outlet';
  return null;
};

const exportWorldbookPositionCode = (position?: TavernWorldbookPosition): number => {
  switch (position) {
    case undefined:
    case 'before_char': return 0;
    case 'before_an': return 2;
    case 'after_an': return 3;
    case 'in_chat': return 4;
    case 'before_em': return 5;
    case 'after_em': return 6;
    case 'outlet': return 7;
    default: return 1;
  }
};

const toFiniteNumber = (value: unknown): number | undefined => {
  if (value === null || value === undefined || value === '' || typeof value === 'boolean') return undefined;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : undefined;
};

/**
 * 解析像素酒馆声明式插件 JSON（format === 'pixel-tavern-plugin' 或含 actions/commands + prompt）。
 */
export const parsePixelTavernPluginJson = (value: unknown): PixelTavernPluginBundle | null => {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const raw = value as Record<string, unknown>;
  const fmt = String(raw.format || raw.type || raw.kind || '').toLowerCase();
  const rawActions = Array.isArray(raw.actions) ? raw.actions : (Array.isArray(raw.commands) ? raw.commands : []);
  const rawPrompt = typeof raw.prompt === 'string'
    ? raw.prompt.trim()
    : (typeof raw.systemPrompt === 'string' ? raw.systemPrompt.trim() : '');
  const isDeclaredPlugin = fmt.includes('pixel-tavern-plugin') || fmt === 'pixel_plugin' || fmt === 'tavern-plugin';
  if (!isDeclaredPlugin && rawActions.length === 0) return null;
  const actions: PixelTavernPluginAction[] = [];
  for (let i = 0; i < rawActions.length && actions.length < 30; i += 1) {
    const item = rawActions[i];
    if (!item || typeof item !== 'object' || Array.isArray(item)) continue;
    const rec = item as Record<string, unknown>;
    const label = typeof rec.label === 'string' && rec.label.trim()
      ? rec.label.trim().slice(0, 40)
      : (typeof rec.name === 'string' && rec.name.trim() ? rec.name.trim().slice(0, 40) : '');
    const message = typeof rec.command === 'string' && rec.command.trim()
      ? rec.command.trim().slice(0, 4_000)
      : (typeof rec.message === 'string' && rec.message.trim()
        ? rec.message.trim().slice(0, 4_000)
        : (typeof rec.input === 'string' && rec.input.trim() ? rec.input.trim().slice(0, 4_000) : ''));
    if (!label || !message) continue;
    actions.push({
      id: typeof rec.id === 'string' && rec.id.trim() ? rec.id.trim().slice(0, 64) : `pxact_${i}`,
      label,
      message,
      ...(rec.autoSend === false || rec.preventAutoExecute === true ? { preventAutoExecute: true } : {}),
    });
  }
  if (!isDeclaredPlugin && actions.length === 0 && !rawPrompt) return null;
  if (actions.length === 0 && !rawPrompt) return null;
  return {
    id: typeof raw.id === 'string' && raw.id.trim() ? raw.id.trim().slice(0, 80) : `pxplugin_${Date.now().toString(36)}`,
    name: typeof raw.name === 'string' && raw.name.trim() ? raw.name.trim().slice(0, 80) : '像素酒馆插件',
    description: typeof raw.description === 'string' ? raw.description.trim().slice(0, 300) : '',
    ...(rawPrompt ? { prompt: rawPrompt.slice(0, 12_000) } : {}),
    actions,
  };
};

/**
 * 役次元 SillyTavern 兼容角色卡解析与可选硬件联动引擎
 */
export class TavernCardParser {
  private static cleanText(value: unknown, fallback: string, maxLength: number): string {
    return typeof value === 'string' && value.trim() ? value.trim().slice(0, maxLength) : fallback;
  }

  private static decodeBase64Utf8(value: string): string {
    let clean = value.replace(/\s+/g, '').replace(/-/g, '+').replace(/_/g, '/');
    while (clean.length % 4 !== 0) {
      clean += '=';
    }
    const binary = atob(clean);
    const bytes = Uint8Array.from(binary, (character) => character.charCodeAt(0));
    return new TextDecoder('utf-8', { fatal: false }).decode(bytes);
  }

  private static createId(): string {
    const suffix = typeof crypto !== 'undefined' && crypto.randomUUID
      ? crypto.randomUUID()
      : `${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
    return `card_${suffix}`;
  }

  private static cleanStringList(value: unknown, maxItems: number, maxLength: number): string[] {
    if (!Array.isArray(value)) return [];
    return value
      .filter((item): item is string => typeof item === 'string')
      .map((item) => item.trim().slice(0, maxLength))
      .filter(Boolean)
      .slice(0, maxItems);
  }

  private static cleanImageList(value: unknown, maxItems = 8): string[] | undefined {
    if (!Array.isArray(value)) return undefined;
    const images = [...new Set(value
      .filter((item): item is string => typeof item === 'string')
      .map((item) => item.trim())
      .filter((item) => /^data:image\/(?:png|jpe?g|webp|gif);base64,/i.test(item) && item.length <= 300_000 || /^https:\/\//i.test(item) && item.length <= 2048))]
      .slice(0, maxItems);
    return images.length > 0 ? images : undefined;
  }

  private static entryList(value: unknown): unknown[] {
    if (Array.isArray(value)) return value;
    // SillyTavern 的 character_book.entries 通常是以 uid 为键的对象，不是数组。
    if (value && typeof value === 'object') return Object.values(value as Record<string, unknown>);
    return [];
  }

  private static splitKeywordToken(item: string): string[] {
    const trimmed = item.trim();
    if (!trimmed) return [];
    // 正则关键词（如 /sword{1,3}/i）保持完整，不按逗号切分
    if (/^\s*\/[\s\S]+\/[gimsuydv]{0,8}\s*$/.test(trimmed)) return [trimmed];
    return trimmed.split(/[,，;；\n]+/);
  }

  private static cleanKeywordList(value: unknown, maxItems = 40, maxLength = 120): string[] {
    const raw = Array.isArray(value)
      ? value.flatMap((item) => (typeof item === 'string' ? this.splitKeywordToken(item) : []))
      : typeof value === 'string'
        ? this.splitKeywordToken(value)
        : [];
    return [...new Set(raw
      .map((item) => item.trim().slice(0, maxLength))
      .filter(Boolean))]
      .slice(0, maxItems);
  }

  private static parseWorldBookEntries(value: unknown): TavernCharacterCard['worldBookEntries'] {
    const entries = this.entryList(value).slice(0, 500).map((rawEntry, index) => {
      if (!rawEntry || typeof rawEntry !== 'object' || Array.isArray(rawEntry)) return null;
      const entry = rawEntry as Record<string, unknown>;
      const ext = entry.extensions && typeof entry.extensions === 'object' && !Array.isArray(entry.extensions)
        ? entry.extensions as Record<string, unknown>
        : {};
      const normalized = normalizeTavernWorldbookEntry(entry, index);
      if (!normalized) return null;
      const rawPos = ext.position !== undefined && ext.position !== null && ext.position !== ''
        ? ext.position
        : entry.position;
      const position: TavernWorldbookPosition = mapWorldbookPositionValue(rawPos)
        ?? mapWorldbookPositionValue(entry.position)
        ?? 'before_char';
      const orderNum = toFiniteNumber(entry.insertion_order ?? entry.order ?? entry.priority);

      return {
        id: `cardbook_${index}_${String(entry.id ?? entry.uid ?? index).replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 60)}`,
        ...(normalized.name ? { name: normalized.name } : {}),
        keywords: normalized.keywords,
        ...(normalized.secondaryKeywords.length > 0 ? { secondaryKeywords: normalized.secondaryKeywords } : {}),
        content: normalized.content,
        ...(normalized.constant ? { constant: true } : {}),
        ...(normalized.caseSensitive ? { caseSensitive: true } : {}),
        ...(orderNum !== undefined ? { order: Math.min(9999, Math.max(0, Math.round(orderNum))) } : {}),
        ...(position !== 'before_char' ? { position } : {}),
        ...(normalized.outletName ? { outletName: normalized.outletName } : {}),
        ...(normalized.depth !== undefined ? { depth: normalized.depth } : {}),
        ...(normalized.role && normalized.role !== 'system' ? { role: normalized.role } : {}),
        ...(normalized.selectiveLogic ? { selectiveLogic: normalized.selectiveLogic } : {}),
        ...(normalized.matchWholeWords ? { matchWholeWords: true } : {}),
        ...(normalized.useRegex ? { useRegex: true } : {}),
        ...(normalized.probability !== undefined && normalized.probability < 100 ? { probability: normalized.probability } : {}),
        ...(normalized.sticky ? { sticky: normalized.sticky } : {}),
        ...(normalized.cooldown ? { cooldown: normalized.cooldown } : {}),
        ...(normalized.delay ? { delay: normalized.delay } : {}),
        ...(normalized.excludeRecursion ? { excludeRecursion: true } : {}),
        ...(normalized.preventRecursion ? { preventRecursion: true } : {}),
        ...(normalized.delayUntilRecursion !== undefined ? { delayUntilRecursion: normalized.delayUntilRecursion } : {}),
        ...(normalized.scanDepth !== undefined ? { scanDepth: normalized.scanDepth } : {}),
        ...(normalized.group ? { group: normalized.group } : {}),
        ...(normalized.groupOverride ? { groupOverride: true } : {}),
        ...(normalized.groupWeight !== undefined ? { groupWeight: normalized.groupWeight } : {}),
        ...(normalized.useGroupScoring ? { useGroupScoring: true } : {}),
        ...(normalized.ignoreBudget ? { ignoreBudget: true } : {}),
        ...(normalized.triggers ? { triggers: normalized.triggers } : {}),
        ...(normalized.characterFilter ? { characterFilter: normalized.characterFilter } : {}),
        ...(normalized.matchPersonaDescription ? { matchPersonaDescription: true } : {}),
        ...(normalized.matchCharacterDescription ? { matchCharacterDescription: true } : {}),
        ...(normalized.matchCharacterPersonality ? { matchCharacterPersonality: true } : {}),
        ...(normalized.matchCharacterDepthPrompt ? { matchCharacterDepthPrompt: true } : {}),
        ...(normalized.matchScenario ? { matchScenario: true } : {}),
        ...(normalized.matchCreatorNotes ? { matchCreatorNotes: true } : {}),
        ...(normalized.decorators?.length ? { decorators: normalized.decorators } : {}),
        ...(normalized.vectorized ? { vectorized: true } : {}),
        ...(normalized.automationId ? { automationId: normalized.automationId } : {}),
        enabled: normalized.enabled,
      };
    }).filter((entry): entry is NonNullable<typeof entry> => entry !== null);
    return entries.length > 0 ? entries : undefined;
  }

  private static parseDepthPrompt(value: unknown): TavernCharacterCard['depthPrompt'] {
    if (!value || typeof value !== 'object' || Array.isArray(value)) return undefined;
    const raw = value as Record<string, unknown>;
    const prompt = typeof raw.prompt === 'string' ? raw.prompt.trim().slice(0, 12_000) : '';
    if (!prompt) return undefined;
    const depthNum = toFiniteNumber(raw.depth);
    const depth = depthNum !== undefined ? Math.min(20, Math.max(0, Math.round(depthNum))) : 4;
    const roleRaw = raw.role;
    const role: 'system' | 'user' | 'assistant' =
      roleRaw === 'user' || roleRaw === 1 ? 'user' : (roleRaw === 'assistant' || roleRaw === 2 ? 'assistant' : 'system');
    return { prompt, depth, role };
  }

  private static parsePixelTavernPresets(value: unknown): TavernPixelPreset[] | undefined {
    const rawList = Array.isArray(value) ? value : (value && typeof value === 'object' ? [value] : []);
    if (rawList.length === 0) return undefined;
    const presets: TavernPixelPreset[] = [];
    for (let i = 0; i < rawList.length && presets.length < 8; i += 1) {
      const item = rawList[i];
      if (!item || typeof item !== 'object' || Array.isArray(item)) continue;
      const rec = item as Record<string, unknown>;
      const name = this.cleanText(rec.name, `像素预设 ${i + 1}`, 80);
      const model = this.cleanText(rec.model, '', 80) || undefined;
      const numBound = (v: unknown, min: number, max: number, roundInt = false): number | undefined => {
        if (v === null || v === undefined || v === '') return undefined;
        const n = Number(v);
        if (!Number.isFinite(n)) return undefined;
        const clamped = Math.min(max, Math.max(min, n));
        return roundInt ? Math.round(clamped) : Math.round(clamped * 100) / 100;
      };
      const temperature = numBound(rec.temperature, 0, 2);
      const topP = numBound(rec.top_p ?? rec.topP, 0.05, 1);
      const maxTokens = numBound(rec.max_tokens ?? rec.maxTokens ?? rec.openai_max_tokens, 128, 8_192, true);
      const frequencyPenalty = numBound(rec.frequency_penalty ?? rec.frequencyPenalty, 0, 2);
      const presencePenalty = numBound(rec.presence_penalty ?? rec.presencePenalty, 0, 2);
      const systemPrompt = this.cleanText(rec.system_prompt ?? rec.systemPrompt, '', 20_000) || undefined;
      const postHistoryInstructions = this.cleanText(rec.post_history_instructions ?? rec.postHistoryInstructions, '', 20_000) || undefined;
      const prompts = Array.isArray(rec.prompts)
        ? rec.prompts
            .filter((p): p is Record<string, unknown> => Boolean(p && typeof p === 'object' && !Array.isArray(p) && typeof (p as any).content === 'string' && (p as any).content.trim()))
            .slice(0, 30)
            .map((p) => {
              const roleRaw = String(p.role || 'system').toLowerCase();
              const role: 'system' | 'user' | 'assistant' = roleRaw === 'user' ? 'user' : (roleRaw === 'assistant' ? 'assistant' : 'system');
              return {
                ...(typeof p.identifier === 'string' && p.identifier.trim() ? { identifier: p.identifier.trim().slice(0, 64) } : {}),
                ...(typeof p.name === 'string' && p.name.trim() ? { name: p.name.trim().slice(0, 80) } : {}),
                role,
                content: String(p.content).trim().slice(0, 12_000),
                enabled: p.enabled !== false,
              };
            })
        : undefined;
      if (!systemPrompt && !postHistoryInstructions && !(prompts && prompts.length > 0)) continue;
      presets.push({
        name,
        ...(model ? { model } : {}),
        ...(temperature !== undefined ? { temperature } : {}),
        ...(topP !== undefined ? { topP } : {}),
        ...(maxTokens !== undefined ? { maxTokens } : {}),
        ...(frequencyPenalty !== undefined ? { frequencyPenalty } : {}),
        ...(presencePenalty !== undefined ? { presencePenalty } : {}),
        ...(systemPrompt ? { systemPrompt } : {}),
        ...(postHistoryInstructions ? { postHistoryInstructions } : {}),
        ...(prompts && prompts.length > 0 ? { prompts } : {}),
      });
    }
    return presets.length > 0 ? presets : undefined;
  }

  private static async createAvatarDataUrl(file: File): Promise<string> {
    const objectUrl = URL.createObjectURL(file);
    try {
      const image = new Image();
      image.decoding = 'async';
      await new Promise<void>((resolve, reject) => {
        image.onload = () => resolve();
        image.onerror = () => reject(new Error('角色卡图片无法解码'));
        image.src = objectUrl;
      });
      const size = 256;
      const canvas = document.createElement('canvas');
      canvas.width = size;
      canvas.height = size;
      const context = canvas.getContext('2d');
      if (!context) throw new Error('浏览器不支持图片缩放');
      if (!image.naturalWidth || !image.naturalHeight) throw new Error('角色卡图片尺寸无效');
      const scale = Math.max(size / image.naturalWidth, size / image.naturalHeight);
      const width = image.naturalWidth * scale;
      const height = image.naturalHeight * scale;
      context.drawImage(image, (size - width) / 2, (size - height) / 2, width, height);
      return canvas.toDataURL('image/webp', 0.82);
    } finally {
      URL.revokeObjectURL(objectUrl);
    }
  }

  /**
   * 解析 JSON 格式角色卡 (支持 Character Card V2 / V3、RisuAI、Pixel Tavern、DZMM 与常见社区导出包)
   */
  static parseJsonCard(jsonStr: string): TavernCharacterCard | null {
    try {
      const cleanedJson = String(jsonStr || '').replace(/^\uFEFF/, '').trim();
      if (!cleanedJson || cleanedJson.length > 6_000_000) throw new Error('角色卡 JSON 超过 6 MB 限制');
      const data = JSON.parse(cleanedJson);
      const charData = data?.data || data?.character || data; // V2/V3、DZMM Studio 与常见社区导出包
      if (!charData || typeof charData !== 'object' || Array.isArray(charData)) return null;
      // 防止把纯世界书、ST/像素预设、ST 正则或像素酒馆声明式插件 JSON 误识别成空壳角色卡
      const isDeclaredNonCardFormat = !data?.spec && (
        String(data?.format || data?.type || '').toLowerCase().includes('plugin')
        || Array.isArray(data?.prompts)
        || Array.isArray(data?.promptTemplate)
        || Array.isArray(data?.presets)
        || typeof data?.findRegex === 'string'
      );
      if (isDeclaredNonCardFormat) return null;
      const hasCardSpecificFields = [
        charData.description,
        charData.introduction,
        charData.first_mes,
        charData.firstMessage,
        charData.greeting,
        charData.opening_message,
        charData.personality,
        charData.scenario,
      ].some((value) => typeof value === 'string' && value.trim())
        || (Array.isArray(charData.alternate_greetings) && charData.alternate_greetings.some((v: unknown) => typeof v === 'string' && v.trim()));
      const looksLikePureWorldbook = !hasCardSpecificFields && Boolean(charData.entries);
      const looksLikePluginOrRegex = !hasCardSpecificFields && (Array.isArray(charData.actions) || Array.isArray(charData.regex_scripts));
      if (looksLikePureWorldbook || looksLikePluginOrRegex) return null;
      if (!hasCardSpecificFields && !(typeof charData.name === 'string' && charData.name.trim())) {
        return null;
      }

      const cardId = this.createId();
      const parsedTags = Array.isArray(charData.tags)
        ? this.cleanStringList(charData.tags, 30, 40)
        : (typeof charData.tag === 'string' && charData.tag.trim()
          ? this.cleanStringList(charData.tag.split('/'), 30, 40)
          : []);
      const regexScripts = importStRegexScripts(
        charData.extensions?.regex_scripts || data?.extensions?.regex_scripts || charData.regex_scripts,
        cardId,
      );
      const rawBookObj = [
        charData.character_book,
        charData.world_book,
        charData.worldbook,
        charData.lorebook,
        data?.character_book,
        data?.world_book,
      ].find((b) => b && typeof b === 'object' && !Array.isArray(b)) as Record<string, unknown> | undefined;
      const worldBookEntries = this.parseWorldBookEntries(rawBookObj?.entries);
      const worldBookName = typeof rawBookObj?.name === 'string' && rawBookObj.name.trim()
        ? rawBookObj.name.trim().slice(0, 100)
        : undefined;
      const rawScanDepth = Number(rawBookObj?.scan_depth ?? rawBookObj?.scanDepth);
      const worldBookScanDepth = Number.isFinite(rawScanDepth) && rawScanDepth >= 1
        ? Math.min(40, Math.max(1, Math.round(rawScanDepth)))
        : undefined;
      const rawTokenBudget = Number(rawBookObj?.token_budget ?? rawBookObj?.tokenBudget);
      const worldBookTokenBudget = Number.isFinite(rawTokenBudget) && rawTokenBudget >= 128
        ? Math.min(8_192, Math.max(128, Math.round(rawTokenBudget)))
        : undefined;
      // 对齐 SillyTavern：character_book.recursive_scanning 显式为 true 时开启递归扫描，避免总览型蓝灯条目雪崩触发全书
      const worldBookRecursiveScan = worldBookEntries?.length
        ? (rawBookObj?.recursive_scanning === true || rawBookObj?.recursiveScan === true)
        : undefined;
      const depthPrompt = this.parseDepthPrompt(
        charData.extensions?.depth_prompt || data?.extensions?.depth_prompt || charData.depth_prompt,
      );
      const pixelTavernPresets = this.parsePixelTavernPresets(
        charData.extensions?.pixel_tavern_presets || data?.extensions?.pixel_tavern_presets || charData.pixel_tavern_presets,
      );

      // 当角色卡自身未写 system_prompt / post_history_instructions，但附带像素酒馆推荐预设时，自动提取核心人设指令作兜底
      const primaryPixelPreset = pixelTavernPresets?.[0];
      const rawSystemPromptAddon = this.cleanText(
        charData.system_prompt || charData.systemPrompt || charData.system_instruction || charData.instructions,
        '',
        32_000,
      );
      const fallbackPixelSystemPrompt = !rawSystemPromptAddon && primaryPixelPreset
        ? (() => {
            const parts: string[] = [];
            const seen = new Set<string>();
            const pushUnique = (text?: string) => {
              const trimmed = (text || '').trim();
              if (!trimmed || seen.has(trimmed)) return;
              seen.add(trimmed);
              parts.push(trimmed);
            };
            pushUnique(primaryPixelPreset.systemPrompt);
            for (const p of primaryPixelPreset.prompts || []) {
              if (p.enabled !== false && p.role === 'system') pushUnique(p.content);
            }
            return parts.join('\n\n').slice(0, 32_000);
          })()
        : '';
      const resolvedSystemPromptAddon = rawSystemPromptAddon || fallbackPixelSystemPrompt;
      const rawPostHistory = this.cleanText(charData.post_history_instructions, '', 32_000);
      const resolvedPostHistory = rawPostHistory || (primaryPixelPreset?.postHistoryInstructions?.slice(0, 32_000) || '');

      const rawFirstMes = this.cleanText(
        charData.first_mes || charData.firstMessage || charData.greeting || charData.opening_message,
        '',
        40_000,
      );
      const rawAltGreetings = Array.isArray(charData.alternate_greetings)
        ? charData.alternate_greetings
            .filter((item: unknown): item is string => typeof item === 'string' && Boolean(item.trim()))
            .map((item: string) => item.trim().slice(0, 40_000))
            .slice(0, 30)
        : [];
      // 若第三方卡把 first_mes 留空而将正式开场白全放在 alternate_greetings，则自动扶正第 1 条，避免塞入硬编码默认问候语
      const resolvedFirstMessage = rawFirstMes || rawAltGreetings[0] || '你好，旅人。欢迎来到魅魔酒馆。';
      const resolvedAltGreetings = rawFirstMes
        ? (rawAltGreetings.length > 0 ? rawAltGreetings : undefined)
        : (rawAltGreetings.length > 1 ? rawAltGreetings.slice(1) : undefined);
      const groupOnlyGreetings = Array.isArray(charData.group_only_greetings)
        ? charData.group_only_greetings
            .filter((item: unknown): item is string => typeof item === 'string' && Boolean(item.trim()))
            .map((item: string) => item.trim().slice(0, 40_000))
            .slice(0, 15)
        : [];
      const nickname = this.cleanText(charData.nickname, '', 80) || undefined;

      return {
        id: cardId,
        name: this.cleanText(charData.name, '未命名酒馆角色', 100),
        ...(nickname ? { nickname } : {}),
        avatar: (() => {
          const rawAv = this.cleanText(charData.avatar || charData.avatar_url || charData.cover, '🎴', 300000);
          return rawAv.toLowerCase() === 'none' ? '🎴' : rawAv;
        })(),
        tag: parsedTags.length > 0
          ? parsedTags.join('/').slice(0, 120)
          : typeof charData.tag === 'string' && charData.tag.trim()
            ? this.cleanText(charData.tag, 'SillyTavern角色', 120)
            : this.cleanText(rawBookObj?.name, 'SillyTavern角色', 120),
        ...(parsedTags.length > 0 ? { tags: parsedTags } : {}),
        ...(regexScripts.length > 0 ? { regexScripts } : {}),
        ...(pixelTavernPresets?.length ? { pixelTavernPresets } : {}),
        ...(depthPrompt ? { depthPrompt } : {}),
        description: this.cleanText(charData.description || charData.introduction || charData.intro, '', 32_000),
        personality: this.cleanText(charData.personality, '', 12_000),
        scenario: this.cleanText(charData.scenario, '', 12_000),
        firstMessage: resolvedFirstMessage,
        mesExamples: this.cleanText(charData.mes_example || charData.message_examples || charData.example_dialogue, '', 32_000),
        systemPromptAddon: resolvedSystemPromptAddon,
        postHistoryInstructions: resolvedPostHistory,
        alternateGreetings: resolvedAltGreetings,
        ...(groupOnlyGreetings.length > 0 ? { groupOnlyGreetings } : {}),
        creatorNotes: this.cleanText(charData.creator_notes || charData.notes, '', 16_000),
        introduction: this.cleanText(charData.introduction || charData.description || charData.intro, '', 32_000),
        detailedDescription: this.cleanText(charData.detailed_description || charData.detailedDescription || charData.detail || charData.background, '', 32_000),
        suggestedReplies: this.cleanStringList(charData.suggested_replies || charData.suggestedReplies || charData.starter_messages, 12, 500),
        galleryImages: this.cleanImageList(charData.gallery || charData.gallery_images || charData.images || charData.image_urls),
        voiceSettings: charData.voice && typeof charData.voice === 'object'
          ? {
              enabled: charData.voice.enabled === true || charData.voice.enable === true,
              engine: ['siliconflow', 'volcengine_tts'].includes(String(charData.voice.engine || charData.voice.provider || charData.voice.tts_engine))
                ? (charData.voice.engine || charData.voice.provider || charData.voice.tts_engine) as 'siliconflow' | 'volcengine_tts'
                : undefined,
              voiceId: this.cleanText(charData.voice.voice_id || charData.voice.voiceId, '', 200) || undefined,
              voiceName: this.cleanText(charData.voice.voice_name || charData.voice.voiceName || charData.voice.name, '', 100) || undefined,
              profileId: this.cleanText(charData.voice.profile_id || charData.voice.profileId, '', 100) || undefined,
              speed: (() => { const n = toFiniteNumber(charData.voice.speed); return n !== undefined ? Math.min(2, Math.max(0.5, n)) : undefined; })(),
              pitch: (() => { const n = toFiniteNumber(charData.voice.pitch); return n !== undefined ? Math.min(2, Math.max(0.5, n)) : undefined; })(),
              gain: (() => { const n = toFiniteNumber(charData.voice.gain); return n !== undefined ? Math.min(10, Math.max(-10, n)) : undefined; })(),
            }
          : undefined,
        dzmmPublishMeta: charData.publish && typeof charData.publish === 'object'
          ? {
              visibility: ['private', 'unlisted', 'public'].includes(String(charData.publish.visibility)) ? charData.publish.visibility : undefined,
              category: this.cleanText(charData.publish.category, '', 100) || undefined,
            }
          : undefined,
        worldBookEntries,
        ...(worldBookName ? { worldBookName } : {}),
        ...(worldBookScanDepth ? { worldBookScanDepth } : {}),
        ...(worldBookTokenBudget ? { worldBookTokenBudget } : {}),
        ...(worldBookRecursiveScan !== undefined ? { worldBookRecursiveScan } : {}),
        sceneWallpaper: normalizeSceneWallpaper(charData.sceneWallpaper || charData.scene_wallpaper || charData.extensions?.yiciyuan?.sceneWallpaper || data?.extensions?.yiciyuan?.sceneWallpaper),
        sceneWallpaperOverlay: normalizeSceneWallpaperOverlay(charData.sceneWallpaperOverlay ?? charData.scene_wallpaper_overlay ?? charData.extensions?.yiciyuan?.sceneWallpaperOverlay ?? data?.extensions?.yiciyuan?.sceneWallpaperOverlay),
        sceneWallpaperFit: normalizeSceneWallpaperFit(charData.sceneWallpaperFit ?? charData.scene_wallpaper_fit ?? charData.extensions?.yiciyuan?.sceneWallpaperFit),
        sceneWallpaperBlur: normalizeSceneWallpaperBlur(charData.sceneWallpaperBlur ?? charData.scene_wallpaper_blur ?? charData.extensions?.yiciyuan?.sceneWallpaperBlur),
        expressions: normalizeExpressions(charData.expressions || charData.extensions?.yiciyuan?.expressions || data?.extensions?.yiciyuan?.expressions),
        // 社区角色卡中的提示词不应在未确认时获得硬件权限。
        hardwareEnchanted: false,
        ...(readCardTwists(charData).length ? { rpgTwists: readCardTwists(charData).map(({ id, text }) => ({ id, text })) } : {}),
        creator: this.cleanText(charData.creator, '社区创作者', 100),
        ...(typeof charData.character_version === 'string' && charData.character_version.trim()
          ? { characterVersion: charData.character_version.trim().slice(0, 64) }
          : {}),
        ...(() => {
          const ext = charData.extensions && typeof charData.extensions === 'object'
            ? (charData.extensions as Record<string, unknown>)
            : undefined;
          const rawTalk = toFiniteNumber(ext?.talkativeness ?? charData.talkativeness);
          const rawFav = ext?.fav ?? charData.fav ?? data?.fav;
          return {
            ...(rawTalk !== undefined && rawTalk >= 0 && rawTalk <= 1
              ? { talkativeness: Math.round(rawTalk * 100) / 100 }
              : {}),
            ...(rawFav === true ? { pinned: true } : {}),
          };
        })(),
        source: 'imported_json',
      };
    } catch (e) {
      console.error('JSON 角色卡解析失败:', e);
      return null;
    }
  }

  /**
   * 导出 Character Card V2 JSON，便于在 SillyTavern / 兼容平台之间迁移。
   * 若角色卡绑定了世界书管理器里的最新世界书，自动将最新条目回填到 `character_book`。
   */
  static exportJsonCard(card: TavernCharacterCard, externalWorldbooks?: readonly TavernWorldbook[]): string {
    const books = externalWorldbooks ?? loadTavernWorldbooks();
    const linkedBook = card.linkedWorldbookId
      ? books.find((b) => b.id === card.linkedWorldbookId)
      : undefined;
    const exportEntries = linkedBook?.entries.length
      ? linkedBook.entries.map((entry, index) => {
          const resolvedPos: TavernWorldbookPosition = entry.position ?? 'before_char';
          return {
            keys: entry.keywords,
            secondary_keys: entry.secondaryKeywords || [],
            content: entry.content,
            enabled: entry.enabled,
            insertion_order: entry.priority ?? index * 10,
            case_sensitive: entry.caseSensitive === true,
            use_regex: entry.useRegex === true,
            constant: Boolean(entry.constant),
            name: entry.name || entry.keywords[0] || `条目 ${index + 1}`,
            priority: entry.priority ?? 100,
            id: index,
            comment: entry.name || '',
            selective: Boolean(entry.secondaryKeywords?.length),
            position: resolvedPos === 'before_char' ? 'before_char' : 'after_char',
            extensions: {
              position: exportWorldbookPositionCode(resolvedPos),
              depth: entry.depth ?? 4,
              role: entry.role === 'user' ? 1 : (entry.role === 'assistant' ? 2 : 0),
              selectiveLogic: entry.selectiveLogic === 'not_all' ? 1 : (entry.selectiveLogic === 'not_any' ? 2 : (entry.selectiveLogic === 'and_all' ? 3 : 0)),
              match_whole_words: entry.matchWholeWords === true,
              probability: entry.probability ?? 100,
              useProbability: (entry.probability ?? 100) < 100,
              sticky: entry.sticky ?? 0,
              cooldown: entry.cooldown ?? 0,
              delay: entry.delay ?? 0,
              exclude_recursion: entry.excludeRecursion === true,
              prevent_recursion: entry.preventRecursion === true,
              ...(entry.outletName ? { outletName: entry.outletName } : {}),
              ...(entry.group ? { group: entry.group } : {}),
              ...(entry.groupOverride ? { group_override: true } : {}),
              ...(entry.groupWeight !== undefined ? { group_weight: entry.groupWeight } : {}),
              ...(entry.useGroupScoring ? { use_group_scoring: true } : {}),
              ...(entry.ignoreBudget ? { ignore_budget: true } : {}),
              ...(entry.delayUntilRecursion !== undefined ? { delay_until_recursion: entry.delayUntilRecursion } : {}),
              ...(entry.scanDepth !== undefined ? { scan_depth: entry.scanDepth } : {}),
              ...(entry.triggers ? { triggers: entry.triggers } : {}),
              ...(entry.characterFilter ? { characterFilter: entry.characterFilter } : {}),
              ...(entry.matchPersonaDescription ? { match_persona_description: true } : {}),
              ...(entry.matchCharacterDescription ? { match_character_description: true } : {}),
              ...(entry.matchCharacterPersonality ? { match_character_personality: true } : {}),
              ...(entry.matchCharacterDepthPrompt ? { match_character_depth_prompt: true } : {}),
              ...(entry.matchScenario ? { match_scenario: true } : {}),
              ...(entry.matchCreatorNotes ? { match_creator_notes: true } : {}),
              ...(entry.decorators?.length ? { decorators: entry.decorators } : {}),
              ...(entry.vectorized ? { vectorized: true } : {}),
              ...(entry.automationId ? { automation_id: entry.automationId } : {}),
            },
          };
        })
      : card.worldBookEntries?.length
        ? card.worldBookEntries.map((entry, index) => {
            const resolvedPos: TavernWorldbookPosition = entry.position ?? 'before_char';
            return {
              keys: entry.keywords,
              secondary_keys: entry.secondaryKeywords || [],
              content: entry.content,
              enabled: entry.enabled,
              insertion_order: entry.order ?? index * 10,
              case_sensitive: entry.caseSensitive === true,
              use_regex: entry.useRegex === true,
              constant: Boolean(entry.constant),
              name: entry.name || entry.keywords[0] || `条目 ${index + 1}`,
              priority: entry.order ?? 100,
              id: index,
              comment: entry.name || '',
              selective: Boolean(entry.secondaryKeywords?.length),
              position: resolvedPos === 'before_char' ? 'before_char' : 'after_char',
              extensions: {
                position: exportWorldbookPositionCode(resolvedPos),
                depth: entry.depth ?? 4,
                role: entry.role === 'user' ? 1 : (entry.role === 'assistant' ? 2 : 0),
                selectiveLogic: entry.selectiveLogic === 'not_all' ? 1 : (entry.selectiveLogic === 'not_any' ? 2 : (entry.selectiveLogic === 'and_all' ? 3 : 0)),
                match_whole_words: entry.matchWholeWords === true,
                probability: entry.probability ?? 100,
                useProbability: (entry.probability ?? 100) < 100,
                sticky: entry.sticky ?? 0,
                cooldown: entry.cooldown ?? 0,
                delay: entry.delay ?? 0,
                exclude_recursion: entry.excludeRecursion === true,
                prevent_recursion: entry.preventRecursion === true,
                ...(entry.outletName ? { outletName: entry.outletName } : {}),
                ...(entry.group ? { group: entry.group } : {}),
                ...(entry.groupOverride ? { group_override: true } : {}),
                ...(entry.groupWeight !== undefined ? { group_weight: entry.groupWeight } : {}),
                ...(entry.useGroupScoring ? { use_group_scoring: true } : {}),
                ...(entry.ignoreBudget ? { ignore_budget: true } : {}),
                ...(entry.delayUntilRecursion !== undefined ? { delay_until_recursion: entry.delayUntilRecursion } : {}),
                ...(entry.scanDepth !== undefined ? { scan_depth: entry.scanDepth } : {}),
                ...(entry.triggers ? { triggers: entry.triggers } : {}),
                ...(entry.characterFilter ? { characterFilter: entry.characterFilter } : {}),
                ...(entry.matchPersonaDescription ? { match_persona_description: true } : {}),
                ...(entry.matchCharacterDescription ? { match_character_description: true } : {}),
                ...(entry.matchCharacterPersonality ? { match_character_personality: true } : {}),
                ...(entry.matchCharacterDepthPrompt ? { match_character_depth_prompt: true } : {}),
                ...(entry.matchScenario ? { match_scenario: true } : {}),
                ...(entry.matchCreatorNotes ? { match_creator_notes: true } : {}),
                ...(entry.decorators?.length ? { decorators: entry.decorators } : {}),
                ...(entry.vectorized ? { vectorized: true } : {}),
                ...(entry.automationId ? { automation_id: entry.automationId } : {}),
              },
            };
          })
        : undefined;

    const payload = {
      spec: 'chara_card_v2',
      spec_version: '2.0',
      data: {
        name: card.name,
        ...(card.nickname ? { nickname: card.nickname } : {}),
        avatar: card.avatar || '🎴',
        description: card.description,
        personality: card.personality,
        scenario: card.scenario,
        first_mes: card.firstMessage,
        mes_example: card.mesExamples || '',
        creator: card.creator || '幻触用户',
        creator_notes: card.creatorNotes || '由幻触 App 导出的 Character Card V2 JSON。',
        system_prompt: card.systemPromptAddon || '',
        post_history_instructions: card.postHistoryInstructions || '',
        alternate_greetings: card.alternateGreetings || [],
        ...(card.groupOnlyGreetings?.length ? { group_only_greetings: card.groupOnlyGreetings } : {}),
        character_book: exportEntries?.length ? {
          name: linkedBook?.name || card.worldBookName || `${card.name} 世界书`,
          description: linkedBook?.description || '角色卡内置世界书',
          scan_depth: linkedBook?.scanDepth ?? card.worldBookScanDepth ?? 8,
          token_budget: linkedBook?.tokenBudget ?? card.worldBookTokenBudget ?? DEFAULT_TAVERN_WORLDBOOK_TOKEN_BUDGET,
          recursive_scanning: linkedBook ? linkedBook.recursiveScan === true : card.worldBookRecursiveScan === true,
          extensions: {},
          entries: exportEntries,
        } : undefined,
        tags: [...new Set([...(card.tags || []), ...card.tag.split('/').map((tag) => tag.trim())])].filter(Boolean).slice(0, 30),
        // Extra fields are ignored by SillyTavern and preserved by DZMM-style importers.
        introduction: card.introduction || card.description,
        detailed_description: card.detailedDescription || '',
        suggested_replies: card.suggestedReplies || [],
        gallery: card.galleryImages || [],
        voice: card.voiceSettings ? {
          enabled: card.voiceSettings.enabled,
          engine: card.voiceSettings.engine || '',
          voice_id: card.voiceSettings.voiceId || '',
          voice_name: card.voiceSettings.voiceName || '',
          profile_id: card.voiceSettings.profileId || '',
          speed: card.voiceSettings.speed,
          pitch: card.voiceSettings.pitch,
          gain: card.voiceSettings.gain,
        } : undefined,
        publish: card.dzmmPublishMeta ? {
          visibility: card.dzmmPublishMeta.visibility || 'private',
          category: card.dzmmPublishMeta.category || '',
        } : undefined,
        scene_wallpaper: card.sceneWallpaper,
        scene_wallpaper_overlay: card.sceneWallpaperOverlay,
        expressions: card.expressions,
        character_version: card.characterVersion || '1.0',
        extensions: {
          fav: Boolean(card.pinned),
          ...(typeof card.talkativeness === 'number' && Number.isFinite(card.talkativeness)
            ? { talkativeness: card.talkativeness }
            : {}),
          ...(card.regexScripts?.length ? { regex_scripts: card.regexScripts } : {}),
          ...(card.pixelTavernPresets?.length
            ? {
                pixel_tavern_presets: card.pixelTavernPresets.map((p) => ({
                  name: p.name,
                  ...(p.model ? { model: p.model } : {}),
                  ...(p.temperature !== undefined ? { temperature: p.temperature } : {}),
                  ...(p.topP !== undefined ? { top_p: p.topP } : {}),
                  ...(p.maxTokens !== undefined ? { max_tokens: p.maxTokens } : {}),
                  ...(p.frequencyPenalty !== undefined ? { frequency_penalty: p.frequencyPenalty } : {}),
                  ...(p.presencePenalty !== undefined ? { presence_penalty: p.presencePenalty } : {}),
                  ...(p.systemPrompt ? { system_prompt: p.systemPrompt } : {}),
                  ...(p.postHistoryInstructions ? { post_history_instructions: p.postHistoryInstructions } : {}),
                  ...(p.prompts?.length ? { prompts: p.prompts } : {}),
                })),
              }
            : {}),
          ...(card.depthPrompt?.prompt ? { depth_prompt: card.depthPrompt } : {}),
          yiciyuan: {
            exported_at: new Date().toISOString(),
            sceneWallpaperFit: normalizeSceneWallpaperFit(card.sceneWallpaperFit),
            sceneWallpaperBlur: normalizeSceneWallpaperBlur(card.sceneWallpaperBlur),
            hardware_enchanted: false,
            ...(!/^data:image\//i.test(card.avatar || '') && card.avatar ? { avatar: card.avatar } : {}),
            ...(card.sceneWallpaperOverlay !== undefined ? { sceneWallpaperOverlay: card.sceneWallpaperOverlay } : {}),
            ...(card.rpgTwists?.length ? { rpgTwists: card.rpgTwists } : {}),
          },
        },
      },
    };
    return JSON.stringify(payload, null, 2);
  }

  /**
   * 从 PNG 的 tEXt 块取出角色 JSON。同时有 ccv3 和旧版 chara 时用 ccv3。
   */
  static readEmbeddedCharacterJson(bytes: Uint8Array): string | null {
    const signature = [137, 80, 78, 71, 13, 10, 26, 10];
    if (bytes.length < 8 || !signature.every((value, index) => bytes[index] === value)) return null;
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    const found: Partial<Record<'chara' | 'ccv3', string>> = {};
    let offset = 8;
    while (offset + 12 <= bytes.length) {
      const length = view.getUint32(offset, false);
      if (offset + 12 + length > bytes.length) break;
      const type = new TextDecoder('latin1').decode(bytes.subarray(offset + 4, offset + 8));
      if (type === 'tEXt' && length > 0 && length <= 5_000_000) {
        const chunk = bytes.subarray(offset + 8, offset + 8 + length);
        const separator = chunk.indexOf(0);
        if (separator > 0) {
          const keyword = new TextDecoder('latin1').decode(chunk.subarray(0, separator));
          if ((keyword === 'chara' || keyword === 'ccv3') && !found[keyword]) {
            const contentSlice = chunk.subarray(separator + 1);
            found[keyword] = contentSlice.length > 0 && contentSlice[0] === 123
              ? new TextDecoder('utf-8', { fatal: false }).decode(contentSlice).trim()
              : new TextDecoder('latin1').decode(contentSlice).trim();
          }
        }
      }
      offset += length + 12;
    }
    const decodePayload = (payload: string): string => {
      if (payload.trim().startsWith('{')) return payload;
      try {
        return this.decodeBase64Utf8(payload);
      } catch {
        return payload;
      }
    };
    // ccv3 优先，但它损坏时仍回退到同文件里的旧 chara，避免整张卡导入失败。
    for (const candidate of [found.ccv3, found.chara]) {
      if (!candidate) continue;
      const json = decodePayload(candidate);
      if (this.parseJsonCard(json)) return json;
    }
    return null;
  }

  /**
   * 异步读取 PNG 中的 tEXt 与 iTXt（含未压缩与 zlib 压缩）chara / ccv3 元数据块。
   */
  static async readEmbeddedCharacterJsonAsync(buffer: ArrayBuffer): Promise<string | null> {
    const decodePayload = (payload: string): string => {
      const trimmed = payload.trim();
      if (trimmed.startsWith('{')) return trimmed;
      try {
        return this.decodeBase64Utf8(trimmed);
      } catch {
        return trimmed;
      }
    };
    try {
      const chunks = await extractPngCardTextChunks(buffer);
      for (const candidate of [chunks.ccv3, chunks.chara]) {
        if (!candidate) continue;
        const json = decodePayload(candidate);
        if (this.parseJsonCard(json)) return json;
      }
    } catch {
      // ignore and fall back to sync tEXt reader
    }
    return this.readEmbeddedCharacterJson(new Uint8Array(buffer));
  }

  /**
   * Wave 53: 从已有 ArrayBuffer 直接构建 PNG 角色卡（避免 URL 导入场景下 3 次重复解析与 FileReader 拷贝）。
   */
  static async parsePngCardFromBuffer(
    buffer: ArrayBuffer,
    fileName = 'card.png',
    preExtractedJson?: string | null,
  ): Promise<TavernCharacterCard | null> {
    if (buffer.byteLength > MAX_PNG_CARD_BYTES) throw new Error('PNG 角色卡不能超过 10 MB');
    try {
      const encodedCard = preExtractedJson !== undefined
        ? preExtractedJson
        : await this.readEmbeddedCharacterJsonAsync(buffer);
      if (!encodedCard) return null;
      const card = TavernCardParser.parseJsonCard(encodedCard);
      if (!card) return null;
      card.source = 'imported_png';
      if (typeof File !== 'undefined' && typeof Image !== 'undefined' && typeof document !== 'undefined') {
        const file = new File([buffer], fileName, { type: 'image/png' });
        card.avatar = await this.createAvatarDataUrl(file);
      } else {
        card.avatar = this.bytesToDataUrl(new Uint8Array(buffer), 'image/png');
      }
      return card;
    } catch (e) {
      console.error('PNG 角色卡解析异常:', e);
      return null;
    }
  }

  /**
   * 解析 PNG 格式角色卡（提取常见 tEXt 与 iTXt 数据块中的 chara / ccv3 元数据）
   */
  static async parsePngCard(file: File): Promise<TavernCharacterCard | null> {
    if (file.size > MAX_PNG_CARD_BYTES) throw new Error('PNG 角色卡不能超过 10 MB');
    return new Promise((resolve) => {
      const reader = new FileReader();
      reader.onload = async () => {
        try {
          const buffer = reader.result as ArrayBuffer;
          const encodedCard = await this.readEmbeddedCharacterJsonAsync(buffer);

          if (encodedCard) {
            const card = TavernCardParser.parseJsonCard(encodedCard);
            if (card) {
              card.source = 'imported_png';
              card.avatar = await this.createAvatarDataUrl(file);
              resolve(card);
              return;
            }
          }

          // 普通 PNG 不是角色卡，不能凭文件名伪造角色设定。
          resolve(null);
        } catch (e) {
          console.error('PNG 角色卡解析异常:', e);
          resolve(null);
        }
      };
      reader.onerror = () => resolve(null);
      reader.readAsArrayBuffer(file);
    });
  }

  private static bytesToDataUrl(bytes: Uint8Array, mime: string): string {
    let binary = '';
    const chunkSize = 0x8000;
    for (let i = 0; i < bytes.length; i += chunkSize) {
      binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
    }
    return `data:${mime};base64,${btoa(binary)}`;
  }

  private static guessImageMime(path: string): string | null {
    const lower = path.toLowerCase();
    if (lower.endsWith('.png')) return 'image/png';
    if (lower.endsWith('.webp')) return 'image/webp';
    if (lower.endsWith('.jpg') || lower.endsWith('.jpeg')) return 'image/jpeg';
    if (lower.endsWith('.gif')) return 'image/gif';
    return null;
  }

  private static async parseCharxFromEntries(entries: Map<string, Uint8Array>): Promise<TavernCharacterCard | null> {
    let cardJsonKey = entries.has('card.json') ? 'card.json' : '';
    let cardJsonBytes: Uint8Array | undefined = entries.get('card.json');
    if (!cardJsonBytes) {
      for (const [key, val] of entries.entries()) {
        if (key.toLowerCase() === 'card.json' || key.toLowerCase().endsWith('/card.json')) {
          cardJsonKey = key;
          cardJsonBytes = val;
          break;
        }
      }
    }
    if (!cardJsonBytes) return null;
    const rootPrefix = cardJsonKey.includes('/')
      ? cardJsonKey.slice(0, cardJsonKey.lastIndexOf('/') + 1).toLowerCase()
      : '';
    const normalizeRelLower = (entryPath: string): string => {
      const low = entryPath.toLowerCase();
      return rootPrefix && low.startsWith(rootPrefix) ? low.slice(rootPrefix.length) : low;
    };
    const jsonText = new TextDecoder('utf-8', { fatal: false }).decode(cardJsonBytes).replace(/^\uFEFF/, '');
    const card = this.parseJsonCard(jsonText);
    if (!card) return null;

    // 提取主头像、情绪差分立绘与 V3 额外资产（背景/CG/自定义立绘），优先遵循 data.assets 声明的 type 与 name
    let iconPath = '';
    let fallbackImagePath = '';
    const emotionAssets: TavernCharacterExpressions = { ...(card.expressions || {}) };
    const v3Assets: Record<string, string> = {};
    const parsedJsonRoot = (() => {
      try { return JSON.parse(jsonText); } catch { return null; }
    })();
    const declaredAssets = Array.isArray(parsedJsonRoot?.data?.assets) ? parsedJsonRoot.data.assets : [];
    const assetUriNameMap = new Map<string, string>();
    const assetUriTypeMap = new Map<string, string>();
    const declaredIconUris = new Set<string>();
    const declaredEmotionUris = new Map<string, string>();
    for (const asset of declaredAssets) {
      if (!asset || typeof asset !== 'object') continue;
      const uri = typeof asset.uri === 'string'
        ? asset.uri.replace(/^(?:embeded|embedded):\/\//i, '').replace(/^__asset:/i, '').replace(/^\.\//, '').toLowerCase()
        : '';
      const name = typeof asset.name === 'string' ? asset.name.trim().slice(0, 80) : '';
      const type = typeof asset.type === 'string' ? asset.type.trim().toLowerCase() : '';
      if (uri && name) assetUriNameMap.set(uri, name);
      if (uri && type) assetUriTypeMap.set(uri, type);
      if (uri && type === 'icon') declaredIconUris.add(uri);
      if (uri && type === 'emotion') declaredEmotionUris.set(uri, name || uri);
    }

    // 先确定主头像路径（优先 data.assets[type=icon]），避免把兜底主头像重复塞进 v3Assets 占用双倍空间
    for (const [entryPath, bytes] of entries.entries()) {
      const mime = this.guessImageMime(entryPath);
      if (!mime || bytes.byteLength === 0) continue;
      if (rootPrefix && !entryPath.toLowerCase().startsWith(rootPrefix)) continue;
      const lower = normalizeRelLower(entryPath);
      const declaredType = assetUriTypeMap.get(lower);
      if (declaredType && declaredType !== 'icon') continue;
      if (!fallbackImagePath) fallbackImagePath = entryPath;
      if (declaredIconUris.has(lower)) {
        iconPath = entryPath;
        break;
      }
      if (!iconPath && (lower.includes('assets/icon/') || lower.includes('/main.') || lower.startsWith('icon.'))) {
        iconPath = entryPath;
      }
    }
    const chosenAvatarPath = iconPath || (card.avatar === '🎴' ? fallbackImagePath : '');

    const CHARX_EMOTION_SYNONYMS: Record<string, TavernEmotionKey> = {
      happy: 'smile',
      joy: 'smile',
      shy: 'blush',
      embarrassed: 'blush',
      surprised: 'shocked',
      mad: 'angry',
      cry: 'sad',
      tease: 'smug',
    };

    for (const [entryPath, bytes] of entries.entries()) {
      const mime = this.guessImageMime(entryPath);
      if (!mime || bytes.byteLength === 0) continue;
      if (rootPrefix && !entryPath.toLowerCase().startsWith(rootPrefix)) continue;
      const lower = normalizeRelLower(entryPath);
      const declaredEmotionName = declaredEmotionUris.get(lower);
      const declaredType = assetUriTypeMap.get(lower);
      const isExplicitNonEmotionAsset = Boolean(declaredType && declaredType !== 'emotion');
      const isEmotionCandidate = declaredEmotionName !== undefined
        || (!isExplicitNonEmotionAsset && (
          lower.includes('emotion')
          || lower.includes('expression')
          || lower.includes('sprite')
        ));
      let storedAsEmotion = false;
      if (isEmotionCandidate) {
        const searchHint = `${declaredEmotionName || ''} ${lower}`.toLowerCase();
        const matchedEmotion = TAVERN_EMOTION_KEYS.find((emotion) => searchHint.includes(emotion))
          || Object.entries(CHARX_EMOTION_SYNONYMS).find(([alias]) => searchHint.includes(alias))?.[1];
        if (matchedEmotion && !emotionAssets[matchedEmotion]) {
          if (bytes.byteLength <= 280_000) {
            emotionAssets[matchedEmotion] = this.bytesToDataUrl(bytes, mime);
            storedAsEmotion = true;
          } else if (bytes.byteLength <= 4_000_000 && typeof document !== 'undefined' && typeof File !== 'undefined') {
            try {
              const safeCopy = new Uint8Array(bytes.byteLength);
              safeCopy.set(bytes);
              const compressed = await this.createAvatarDataUrl(new File([safeCopy], 'sprite.png', { type: mime }));
              if (compressed && compressed.length <= 360_000) {
                emotionAssets[matchedEmotion] = compressed;
                storedAsEmotion = true;
              }
            } catch {}
          }
        }
      }
      if (
        !storedAsEmotion
        && entryPath !== chosenAvatarPath
        && bytes.byteLength <= 4_000_000
        && Object.keys(v3Assets).length < 16
        && !declaredIconUris.has(lower)
        && !lower.includes('assets/icon/')
        && (isExplicitNonEmotionAsset || !lower.includes('/main.'))
      ) {
        const declaredName = assetUriNameMap.get(lower);
        const baseName = entryPath.split('/').pop()?.replace(/\.[a-z0-9]+$/i, '') || entryPath;
        const assetKey = (declaredName || baseName).slice(0, 80);
        if (assetKey && !v3Assets[assetKey]) {
          if (bytes.byteLength <= 300_000) {
            v3Assets[assetKey] = this.bytesToDataUrl(bytes, mime);
          } else if (typeof document !== 'undefined' && typeof File !== 'undefined') {
            try {
              const safeCopy = new Uint8Array(bytes.byteLength);
              safeCopy.set(bytes);
              const compressed = await this.createAvatarDataUrl(new File([safeCopy], 'asset.png', { type: mime }));
              if (compressed && compressed.length <= 360_000) {
                v3Assets[assetKey] = compressed;
              }
            } catch {}
          }
        }
      }
    }

    if (chosenAvatarPath) {
      const avatarBytes = entries.get(chosenAvatarPath)!;
      const mime = this.guessImageMime(chosenAvatarPath) || 'image/png';
      if (typeof document !== 'undefined' && typeof URL !== 'undefined' && typeof File !== 'undefined') {
        try {
          const safeCopy = new Uint8Array(avatarBytes.byteLength);
          safeCopy.set(avatarBytes);
          const tmpFile = new File([safeCopy], 'avatar.png', { type: mime });
          card.avatar = await this.createAvatarDataUrl(tmpFile);
        } catch {
          if (avatarBytes.byteLength <= 200_000) card.avatar = this.bytesToDataUrl(avatarBytes, mime);
        }
      } else if (avatarBytes.byteLength <= 200_000) {
        card.avatar = this.bytesToDataUrl(avatarBytes, mime);
      }
    }

    if (Object.keys(emotionAssets).length > 0) {
      card.expressions = normalizeExpressions(emotionAssets);
    }
    if (Object.keys(v3Assets).length > 0) {
      card.v3Assets = v3Assets;
      if (!card.sceneWallpaper) {
        const bgAsset = Object.entries(v3Assets).find(([k]) => /^(?:bg|background|wallpaper|scene)/i.test(k));
        if (bgAsset) card.sceneWallpaper = bgAsset[1];
      }
    }
    card.source = 'imported_png';
    return card;
  }

  /**
   * 解析 Character Card V3 `.charx` 容器（标准 ZIP，内含 card.json、主头像与可选表情差分资产）。
   */
  static async parseCharxCard(input: File | ArrayBuffer): Promise<TavernCharacterCard | null> {
    try {
      const buffer = input instanceof ArrayBuffer ? input : await input.arrayBuffer();
      if (buffer.byteLength > 25 * 1024 * 1024) throw new Error('.charx 文件不能超过 25 MB');
      const entries = await parseZipEntries(buffer);
      return await this.parseCharxFromEntries(entries);
    } catch (error) {
      console.error('.charx 角色卡解析失败:', error);
      return null;
    }
  }

  /**
   * 解析 Backyard AI `.byaf` 归档包（标准 ZIP，含 manifest.json / characters/*.json / scenarios/*.json / images/*）。
   */
  static async parseByafCard(input: File | ArrayBuffer | Uint8Array): Promise<TavernCharacterCard | null> {
    try {
      const rawBuffer = input instanceof Uint8Array
        ? new Uint8Array(input).buffer
        : (input instanceof ArrayBuffer ? input : await input.arrayBuffer());
      const buffer: ArrayBuffer = rawBuffer as ArrayBuffer;
      if (buffer.byteLength > 25 * 1024 * 1024) throw new Error('.byaf 文件不能超过 25 MB');
      const entries = await parseZipEntries(buffer);
      const decodeEntryJson = (bytes: Uint8Array | undefined): any => {
        if (!bytes) return null;
        try {
          return JSON.parse(new TextDecoder('utf-8').decode(bytes));
        } catch {
          return null;
        }
      };

      const manifest = decodeEntryJson(entries.get('manifest.json'));
      let charPath = '';
      if (Array.isArray(manifest?.characters) && typeof manifest.characters[0] === 'string') {
        charPath = manifest.characters[0].replace(/^\/+/, '');
      } else {
        for (const key of entries.keys()) {
          if (/^characters\/[^/]+\.json$/i.test(key)) {
            charPath = key;
            break;
          }
        }
      }
      const charJson = decodeEntryJson(entries.get(charPath));
      if (!charJson || typeof charJson !== 'object') return null;

      let scenarioJson: any = null;
      if (Array.isArray(manifest?.scenarios) && typeof manifest.scenarios[0] === 'string') {
        scenarioJson = decodeEntryJson(entries.get(manifest.scenarios[0].replace(/^\/+/, '')));
      } else {
        for (const key of entries.keys()) {
          if (/^scenarios\/[^/]+\.json$/i.test(key)) {
            scenarioJson = decodeEntryJson(entries.get(key));
            break;
          }
        }
      }

      const name = this.cleanText(charJson.displayName || charJson.name, 'Backyard 角色', 100);
      const persona = this.cleanText(charJson.persona || charJson.description, '', 32_000);
      const scenarioText = this.cleanText(
        scenarioJson?.narrative || scenarioJson?.context || charJson.scenario || '',
        '',
        12_000,
      );
      const firstMes = this.cleanText(
        scenarioJson?.firstMessages?.[0]?.text || charJson.firstMessage || charJson.greetingDialogue || `你好，我是 ${name}。`,
        `你好，我是 ${name}。`,
        16_000,
      );
      const exampleDialogue = this.cleanText(
        Array.isArray(scenarioJson?.exampleMessages)
          ? scenarioJson.exampleMessages.map((m: any) => `${m?.role === 'user' ? '{{user}}' : '{{char}}'}: ${m?.text || ''}`).join('\n')
          : (charJson.exampleDialogue || ''),
        '',
        32_000,
      );
      const loreItems = Array.isArray(charJson.loreItems)
        ? charJson.loreItems
        : (Array.isArray(scenarioJson?.loreItems) ? scenarioJson.loreItems : []);
      const worldBookEntries = loreItems
        .filter((it: any) => it && typeof it === 'object' && (it.value || it.content))
        .slice(0, 200)
        .map((it: any, idx: number) => ({
          id: idx,
          keys: String(it.key || it.keys || '').split(/[,，]/).map((s: string) => s.trim()).filter(Boolean),
          content: String(it.value || it.content || '').slice(0, 12_000),
          enabled: true,
          name: String(it.key || `设定 ${idx + 1}`).slice(0, 80),
        }));

      let avatarUrl: string | undefined;
      const candidateImgPath = typeof charJson.images?.[0]?.path === 'string'
        ? charJson.images[0].path.replace(/^\/+/, '')
        : [...entries.keys()].find((k) => /^images\/.+\.(png|jpe?g|webp)$/i.test(k));
      if (candidateImgPath && entries.has(candidateImgPath)) {
        const imgBytes = entries.get(candidateImgPath)!;
        if (imgBytes.byteLength > 0 && imgBytes.byteLength <= 3 * 1024 * 1024) {
          const ext = candidateImgPath.split('.').pop()?.toLowerCase() || 'png';
          const mime = ext === 'jpg' || ext === 'jpeg' ? 'image/jpeg' : (ext === 'webp' ? 'image/webp' : 'image/png');
          let bin = '';
          for (let i = 0; i < imgBytes.length; i += 0x8000) {
            bin += String.fromCharCode(...imgBytes.subarray(i, Math.min(i + 0x8000, imgBytes.length)));
          }
          avatarUrl = `data:${mime};base64,${btoa(bin)}`;
        }
      }

      const card = this.parseJsonCard(JSON.stringify({
        spec: 'chara_card_v2',
        spec_version: '2.0',
        data: {
          name,
          description: persona,
          personality: '',
          scenario: scenarioText,
          first_mes: firstMes,
          mes_example: exampleDialogue,
          creator: this.cleanText(manifest?.author?.name || charJson.author, 'Backyard AI', 100),
          creator_notes: this.cleanText(manifest?.description || '', '', 8_000),
          character_book: worldBookEntries.length > 0 ? { name: `${name} · BYAF 世界书`, entries: worldBookEntries } : undefined,
        },
      }));
      if (!card) return null;
      if (avatarUrl) card.avatar = avatarUrl;
      return card;
    } catch (error) {
      console.error('.byaf 角色卡解析失败:', error);
      return null;
    }
  }

  /**
   * 解析 RisuAI `.risum` 扩展模块（支持纯 JSON 与标准 `0x6f 0x00` 二进制容器），
   * 提取其中的世界书条目与自定义正则脚本。
   */
  static async parseRisumModule(input: File | ArrayBuffer | Uint8Array): Promise<{
    name: string;
    description: string;
    worldbookEntries: NonNullable<TavernCharacterCard['worldBookEntries']>;
    regexScripts: Array<{ scriptName: string; findRegex: string; replaceString: string; placement: number[]; disabled: boolean; markdownOnly: boolean; promptOnly: boolean }>;
  } | null> {
    try {
      const bytes = input instanceof Uint8Array
        ? input
        : new Uint8Array(input instanceof ArrayBuffer ? input : await input.arrayBuffer());
      if (bytes.byteLength === 0 || bytes.byteLength > 25 * 1024 * 1024) return null;

      let jsonText = '';
      if (bytes[0] === 0x7b) {
        jsonText = new TextDecoder('utf-8').decode(bytes);
      } else if (bytes.byteLength >= 7 && bytes[0] === 111 && bytes[1] === 0) {
        const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
        const mainLen = view.getUint32(2, true);
        if (mainLen > 0 && 6 + mainLen <= bytes.byteLength) {
          const slice = bytes.subarray(6, 6 + mainLen);
          // 兼容未压缩 JSON 负载（部分 Risu 工具直接写入明文 JSON）或查首字节 `{`
          if (slice[0] === 0x7b) {
            jsonText = new TextDecoder('utf-8').decode(slice);
          } else {
            // 扫描明文 JSON 回退（兼容非标准封装）
            const decoded = new TextDecoder('utf-8', { fatal: false }).decode(slice);
            const start = decoded.indexOf('{');
            const end = decoded.lastIndexOf('}');
            if (start >= 0 && end > start) jsonText = decoded.slice(start, end + 1);
          }
        }
      }
      if (!jsonText) return null;
      const root = JSON.parse(jsonText);
      const mod = root?.module && typeof root.module === 'object' ? root.module : root;
      if (!mod || typeof mod !== 'object') return null;

      const name = this.cleanText(mod.name, 'RisuAI 模块', 80);
      const description = this.cleanText(mod.description, '', 500);
      const rawLore = Array.isArray(mod.lorebook) ? mod.lorebook : [];
      const worldbookEntries: NonNullable<TavernCharacterCard['worldBookEntries']> = rawLore
        .filter((e: any) => e && typeof e === 'object' && typeof e.content === 'string' && e.content.trim())
        .slice(0, 300)
        .map((e: any, idx: number) => ({
          id: `risu_lb_${idx}`,
          name: this.cleanText(e.comment || e.name, `Risu 条目 ${idx + 1}`, 80),
          keywords: String(e.key || '').split(/[,，]/).map((s: string) => s.trim()).filter(Boolean),
          secondaryKeywords: String(e.secondkey || '').split(/[,，]/).map((s: string) => s.trim()).filter(Boolean),
          content: String(e.content).slice(0, 12_000),
          enabled: e.enabled !== false,
          constant: e.alwaysActive === true,
          priority: Number.isFinite(Number(e.insertorder)) ? Math.round(Number(e.insertorder)) : 100,
          caseSensitive: false,
          useRegex: e.useRegex === true,
        }));

      const rawRegex = Array.isArray(mod.regex) ? mod.regex : [];
      const regexScripts = rawRegex
        .filter((r: any) => r && typeof r === 'object' && typeof r.in === 'string' && r.in.trim())
        .slice(0, 60)
        .map((r: any, idx: number) => {
          const flags = typeof r.flag === 'string' && /^[gimsuy]+$/.test(r.flag) ? r.flag : 'g';
          const findRegex = r.in.startsWith('/') ? r.in : `/${r.in}/${flags}`;
          const typeStr = String(r.type || 'editdisplay').toLowerCase();
          const placement = typeStr === 'editinput' ? [1] : [2];
          return {
            scriptName: this.cleanText(r.comment, `Risu 正则 ${idx + 1}`, 100),
            findRegex,
            replaceString: typeof r.out === 'string' ? r.out.slice(0, 120_000) : '',
            placement,
            disabled: false,
            markdownOnly: typeStr === 'editdisplay',
            promptOnly: typeStr === 'editprocess' || typeStr === 'editrequest',
          };
        });

      return { name, description, worldbookEntries, regexScripts };
    } catch (error) {
      console.error('.risum 模块解析失败:', error);
      return null;
    }
  }

  private static async renderCardCoverPngBytes(card: TavernCharacterCard): Promise<Uint8Array> {
    if (typeof document === 'undefined') {
      throw new Error('当前运行环境不支持 Canvas PNG 渲染');
    }
    const width = 512;
    const height = 680;
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('无法初始化 PNG 绘图上下文');

    // 绘制精致的渐变背景
    const grad = ctx.createLinearGradient(0, 0, width, height);
    grad.addColorStop(0, '#fdf2f8');
    grad.addColorStop(0.55, '#fce7f3');
    grad.addColorStop(1, '#ede9fe');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, width, height);

    let drewImage = false;
    if (/^(?:data:image\/|https:\/\/)/i.test(card.avatar || '')) {
      try {
        const img = new Image();
        img.crossOrigin = 'anonymous';
        await new Promise<void>((resolve, reject) => {
          img.onload = () => resolve();
          img.onerror = () => reject(new Error('头像加载失败'));
          img.src = card.avatar;
        });
        if (img.naturalWidth > 0 && img.naturalHeight > 0) {
          const scale = Math.max(width / img.naturalWidth, height / img.naturalHeight);
          const dw = img.naturalWidth * scale;
          const dh = img.naturalHeight * scale;
          ctx.drawImage(img, (width - dw) / 2, (height - dh) / 2, dw, dh);
          drewImage = true;
        }
      } catch {
        drewImage = false;
      }
    }

    if (!drewImage) {
      ctx.font = '180px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(card.avatar && card.avatar.length <= 8 ? card.avatar : '🎴', width / 2, height * 0.42);
    }

    // 底部柔和信息条
    const overlay = ctx.createLinearGradient(0, height - 160, 0, height);
    overlay.addColorStop(0, 'rgba(15, 23, 42, 0)');
    overlay.addColorStop(1, 'rgba(15, 23, 42, 0.78)');
    ctx.fillStyle = overlay;
    ctx.fillRect(0, height - 160, width, 160);

    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 34px sans-serif';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'bottom';
    ctx.fillText(card.name.slice(0, 18), 28, height - 56);

    ctx.fillStyle = 'rgba(255, 255, 255, 0.85)';
    ctx.font = '18px sans-serif';
    ctx.fillText((card.tag || 'SillyTavern Character Card').slice(0, 32), 28, height - 24);

    const blob = await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('PNG 编码失败'))), 'image/png');
    });
    return new Uint8Array(await blob.arrayBuffer());
  }

  /**
   * 导出兼容 SillyTavern 的标准 PNG 角色卡（同时写入 V2 `chara` 与 V3 `ccv3` tEXt 块，支持直接拖入 ST）。
   */
  static async exportCardToPng(
    card: TavernCharacterCard,
    basePngBytes?: Uint8Array,
    externalWorldbooks?: readonly TavernWorldbook[],
  ): Promise<Blob> {
    const rawPng = basePngBytes || await this.renderCardCoverPngBytes(card);
    const v2Obj = JSON.parse(this.exportJsonCard(card, externalWorldbooks)) as Record<string, unknown>;
    // Wave 53: 遵循 SillyTavern PNG 规范，图片本身已是头像，chara/ccv3 元数据内不再重复写入数百 KB Base64 avatar
    if (typeof card.avatar === 'string' && /^data:image\//i.test(card.avatar)) {
      v2Obj.avatar = 'none';
      if (v2Obj.data && typeof v2Obj.data === 'object' && !Array.isArray(v2Obj.data)) {
        (v2Obj.data as Record<string, unknown>).avatar = 'none';
      }
    }
    const v3Obj: Record<string, unknown> = {
      ...v2Obj,
      spec: 'chara_card_v3',
      spec_version: '3.0',
    };
    const embedded = embedCardMetadataIntoPng(rawPng, v2Obj, v3Obj);
    const safeBuffer = new Uint8Array(embedded.byteLength);
    safeBuffer.set(embedded);
    return new Blob([safeBuffer], { type: 'image/png' });
  }

  private static dataUrlToBytes(dataUrl: string): { mime: string; ext: string; bytes: Uint8Array } | null {
    const match = /^data:(image\/[a-z0-9.+-]+);base64,([A-Za-z0-9+/=]+)$/i.exec(dataUrl.trim());
    if (!match) return null;
    const mime = match[1].toLowerCase();
    const ext = mime.includes('webp') ? 'webp' : (mime.includes('jpeg') || mime.includes('jpg') ? 'jpg' : (mime.includes('gif') ? 'gif' : 'png'));
    try {
      const binary = atob(match[2]);
      const bytes = new Uint8Array(binary.length);
      for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
      return { mime, ext, bytes };
    } catch {
      return null;
    }
  }

  /**
   * 导出 Character Card V3 `.charx` 容器（标准 ZIP：含 card.json、主头像、情绪立绘差分与 V3 额外背景/CG 资产）。
   */
  static exportCharxCard(card: TavernCharacterCard, externalWorldbooks?: readonly TavernWorldbook[]): Uint8Array {
    const v2Obj = JSON.parse(this.exportJsonCard(card, externalWorldbooks)) as { data: Record<string, unknown> };
    const entries: Array<{ path: string; data: Uint8Array }> = [];
    const assetsManifest: Array<{ type: string; uri: string; name: string; ext: string }> = [];

    const avatarDecoded = card.avatar ? this.dataUrlToBytes(card.avatar) : null;
    if (avatarDecoded) {
      const path = `assets/icon/main.${avatarDecoded.ext}`;
      entries.push({ path, data: avatarDecoded.bytes });
      assetsManifest.push({ type: 'icon', uri: `embeded://${path}`, name: 'main', ext: avatarDecoded.ext });
    }

    const embeddedEmotionKeys = new Set<string>();
    if (card.expressions) {
      for (const [emotion, url] of Object.entries(card.expressions)) {
        if (!url) continue;
        const decoded = this.dataUrlToBytes(url);
        if (!decoded) continue;
        const path = `assets/expressions/${emotion}.${decoded.ext}`;
        entries.push({ path, data: decoded.bytes });
        assetsManifest.push({ type: 'emotion', uri: `embeded://${path}`, name: emotion, ext: decoded.ext });
        embeddedEmotionKeys.add(emotion);
      }
    }

    if (card.v3Assets) {
      const usedPaths = new Set<string>();
      let assetIdx = 0;
      for (const [name, url] of Object.entries(card.v3Assets)) {
        const decoded = this.dataUrlToBytes(url);
        if (!decoded) continue;
        assetIdx += 1;
        const safeBase = name.replace(/[^a-zA-Z0-9._-]/g, '_').replace(/^_+|_+$/g, '').slice(0, 50) || `asset_${assetIdx}`;
        let path = `assets/other/${safeBase}.${decoded.ext}`;
        if (usedPaths.has(path.toLowerCase())) {
          path = `assets/other/${safeBase}_${assetIdx}.${decoded.ext}`;
        }
        usedPaths.add(path.toLowerCase());
        entries.push({ path, data: decoded.bytes });
        assetsManifest.push({ type: 'x-ycy-asset', uri: `embeded://${path}`, name, ext: decoded.ext });
      }
    }

    const v3Data: Record<string, unknown> = {
      ...v2Obj.data,
      ...(assetsManifest.length > 0 ? { assets: assetsManifest } : {}),
    };
    // 已写入 assets/* 二进制条目的头像/表情不再在 card.json 里重复塞入超大 Base64，避免 .charx 体积暴涨且无法二次导入
    if (avatarDecoded) v3Data.avatar = 'none';
    if (embeddedEmotionKeys.size > 0 && v3Data.expressions && typeof v3Data.expressions === 'object' && !Array.isArray(v3Data.expressions)) {
      const remaining = Object.fromEntries(
        Object.entries(v3Data.expressions as Record<string, unknown>).filter(([k]) => !embeddedEmotionKeys.has(k)),
      );
      if (Object.keys(remaining).length > 0) v3Data.expressions = remaining;
      else delete v3Data.expressions;
    }

    const v3Json = {
      spec: 'chara_card_v3',
      spec_version: '3.0',
      data: v3Data,
    };
    const jsonBytes = new TextEncoder().encode(JSON.stringify(v3Json, null, 2));
    return buildZipBytes([{ path: 'card.json', data: jsonBytes }, ...entries]);
  }

  private static async resolveImageBytesToAvatar(
    imgBytes: Uint8Array,
    mime: string,
  ): Promise<string | null> {
    if (typeof document !== 'undefined' && typeof URL !== 'undefined' && typeof File !== 'undefined') {
      try {
        const safeCopy = new Uint8Array(imgBytes.byteLength);
        safeCopy.set(imgBytes);
        return await this.createAvatarDataUrl(new File([safeCopy], 'cover.png', { type: mime }));
      } catch {
        if (imgBytes.byteLength <= 250_000) return this.bytesToDataUrl(imgBytes, mime);
        return null;
      }
    }
    return imgBytes.byteLength <= 250_000 ? this.bytesToDataUrl(imgBytes, mime) : null;
  }

  private static looksLikeRegexJson(parsed: unknown): boolean {
    if (Array.isArray(parsed)) {
      return parsed.length > 0 && parsed.every((item) => Boolean(item && typeof item === 'object' && typeof (item as Record<string, unknown>).findRegex === 'string'));
    }
    return Boolean(parsed && typeof parsed === 'object' && typeof (parsed as Record<string, unknown>).findRegex === 'string');
  }

  private static looksLikePresetJson(parsed: unknown): boolean {
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return false;
    const obj = parsed as Record<string, unknown>;
    return Array.isArray(obj.prompts) || Array.isArray(obj.promptTemplate) || Array.isArray(obj.presets);
  }

  /**
   * 解析社区 `.zip` 角色压缩包：
   * - 支持标准 `.charx` 容器（card.json + assets）
   * - 支持像素酒馆单卡与多卡目录批导包（如 `cards/00001/character.json` + `cover.jpg`、`cards/00002/...`）
   * - 自动识别并提取同包内的独立世界书 JSON、SillyTavern 正则 JSON、破限/模型预设 JSON、像素酒馆声明式插件 JSON
   */
  static async parseZipCardBundle(
    input: File | ArrayBuffer | Uint8Array,
  ): Promise<TavernZipBundleResult> {
    const emptyResult: TavernZipBundleResult = {
      card: null,
      cards: [],
      extraWorldbooks: [],
      extraRegexScripts: [],
      extraPresetJsons: [],
      pixelPlugins: [],
    };
    try {
      const buffer = input instanceof ArrayBuffer
        ? input
        : input instanceof Uint8Array
          ? input.buffer.slice(input.byteOffset, input.byteOffset + input.byteLength) as ArrayBuffer
          : await input.arrayBuffer();
      if (buffer.byteLength > 60 * 1024 * 1024) throw new Error('压缩包不能超过 60 MB');
      const entries = await parseZipEntries(buffer);

      const dirOf = (p: string): string => {
        const normalized = p.replace(/\\/g, '/').replace(/^\/+/, '');
        const slash = normalized.lastIndexOf('/');
        return slash >= 0 ? normalized.slice(0, slash) : '';
      };

      const validEntryList = [...entries.entries()].filter(([entryPath]) => {
        const lower = entryPath.toLowerCase();
        return !lower.startsWith('__macosx/') && !lower.includes('/._') && !entryPath.endsWith('/');
      });

      const charxJsonPaths = validEntryList
        .map(([p]) => p)
        .filter((p) => {
          const lower = p.toLowerCase();
          return lower === 'card.json' || lower.endsWith('/card.json');
        });
      const isSingleCharx = charxJsonPaths.length === 1;

      const parsedCardEntries: Array<{ card: TavernCharacterCard; dir: string; fromJson: boolean; charx?: boolean }> = [];
      const extraWorldbooks: TavernWorldbook[] = [];
      const extraRegexScripts: SillyTavernRegexScript[] = [];
      const extraPresetJsons: Array<{ name: string; jsonText: string }> = [];
      const pixelPlugins: PixelTavernPluginBundle[] = [];
      const imagesByDir = new Map<string, string[]>();
      const allImagePaths: string[] = [];

      let charxParsedPath = '';
      if (isSingleCharx) {
        const charxCard = await this.parseCharxFromEntries(entries);
        if (charxCard) {
          charxParsedPath = charxJsonPaths[0];
          parsedCardEntries.push({ card: charxCard, dir: dirOf(charxJsonPaths[0]), fromJson: true, charx: true });
        }
      }

      // 先索引每个目录下的封面图
      for (const [entryPath, bytes] of validEntryList) {
        if (this.guessImageMime(entryPath) && bytes.byteLength > 0 && bytes.byteLength <= 6_000_000) {
          const dir = dirOf(entryPath);
          const list = imagesByDir.get(dir) || [];
          list.push(entryPath);
          imagesByDir.set(dir, list);
          allImagePaths.push(entryPath);
        }
      }

      // 扫描全部 JSON（支持多卡、世界书、正则、预设、像素插件）
      for (const [entryPath, bytes] of validEntryList) {
        const lower = entryPath.toLowerCase();
        if (!lower.endsWith('.json')) continue;
        if (charxParsedPath && entryPath === charxParsedPath) continue;
        const text = new TextDecoder('utf-8', { fatal: false }).decode(bytes).replace(/^\uFEFF/, '').trim();
        if (!text) continue;

        if (parsedCardEntries.length < 50) {
          const parsedCard = this.parseJsonCard(text);
          if (parsedCard) {
            parsedCardEntries.push({ card: parsedCard, dir: dirOf(entryPath), fromJson: true });
            continue;
          }
        }

        try {
          const parsedObj = JSON.parse(text);
          const plugin = parsePixelTavernPluginJson(parsedObj);
          if (plugin) {
            pixelPlugins.push(plugin);
            continue;
          }
          if (this.looksLikeRegexJson(parsedObj)) {
            const scripts = importStRegexScripts(parsedObj);
            if (scripts.length > 0) {
              extraRegexScripts.push(...scripts);
              continue;
            }
          }
          if (this.looksLikePresetJson(parsedObj)) {
            const baseName = entryPath.split('/').pop()?.replace(/\.json$/i, '') || '导入预设';
            extraPresetJsons.push({ name: baseName, jsonText: text });
            continue;
          }
          const imported = importTavernWorldbooks(parsedObj);
          if (imported.length > 0) {
            extraWorldbooks.push(...imported);
          }
        } catch {}
      }

      // 若目录中没有 JSON 角色卡，尝试解析内嵌 PNG 角色卡
      const dirsWithJsonCard = new Set(parsedCardEntries.map((item) => item.dir));
      for (const [entryPath, bytes] of validEntryList) {
        if (parsedCardEntries.length >= 50) break;
        if (!entryPath.toLowerCase().endsWith('.png') || bytes.byteLength === 0) continue;
        const dir = dirOf(entryPath);
        if (dirsWithJsonCard.has(dir) && parsedCardEntries.length > 0) continue;
        const copy = new Uint8Array(bytes.byteLength);
        copy.set(bytes);
        const embeddedJson = await this.readEmbeddedCharacterJsonAsync(copy.buffer);
        if (embeddedJson) {
          const parsed = this.parseJsonCard(embeddedJson);
          if (parsed) {
            parsed.source = 'imported_png';
            const avatar = await this.resolveImageBytesToAvatar(bytes, 'image/png');
            if (avatar) parsed.avatar = avatar;
            parsedCardEntries.push({ card: parsed, dir, fromJson: false });
          }
        }
      }

      // 为每张无头像的 JSON 角色卡精准配对同目录下的 cover/avatar 封面图
      const pickBestCover = (candidates: string[]): string | undefined => {
        if (!candidates.length) return undefined;
        return candidates.find((p) => /(?:^|\/)(?:cover|avatar|icon|main)\.[a-z0-9]+$/i.test(p)) || candidates[0];
      };
      for (const item of parsedCardEntries) {
        if (item.charx || (item.card.avatar && item.card.avatar !== '🎴')) continue;
        const sameDirCover = pickBestCover(imagesByDir.get(item.dir) || []);
        const fallbackCover = parsedCardEntries.length === 1 ? pickBestCover(allImagePaths) : undefined;
        const chosenCover = sameDirCover || fallbackCover;
        if (chosenCover) {
          const imgBytes = entries.get(chosenCover);
          const mime = this.guessImageMime(chosenCover) || 'image/png';
          if (imgBytes) {
            const avatar = await this.resolveImageBytesToAvatar(imgBytes, mime);
            if (avatar) item.card.avatar = avatar;
          }
        }
      }

      const cards = parsedCardEntries.map((item) => item.card);
      return {
        card: cards[0] || null,
        cards,
        extraWorldbooks,
        extraRegexScripts,
        extraPresetJsons,
        pixelPlugins,
      };
    } catch (error) {
      console.error('ZIP 角色包解析失败:', error);
      return emptyResult;
    }
  }

  /**
   * 检测首条开场白（first_mes）是否更像作者广告/使用说明/模型推荐，而真正剧情开场在 alternate_greetings 里。
   */
  static detectNoticeStyleFirstGreeting(
    card: Pick<TavernCharacterCard, 'firstMessage' | 'alternateGreetings'>,
  ): { likelyNotice: boolean; recommendedIndex: number; reason: string } {
    const first = String(card.firstMessage || '').trim();
    const alts = (card.alternateGreetings || []).map((g) => String(g || '').trim()).filter(Boolean);
    if (!first || alts.length === 0) {
      return { likelyNotice: false, recommendedIndex: 0, reason: '' };
    }
    const noticeCueRegex = /(?:https?:\/\/|\.com\b|\.cn\b|\.net\b|酒馆专属|专属大模型|欢迎大家|注意事项|免责声明|作者\s*[:：—\-]|网络获取|获取更多|关注|点赞|教程|启动器|预设|推荐使用|破限|开场白在后面|备用开场|切换开场)/i;
    const matchedCues = first.match(new RegExp(noticeCueRegex.source, 'gi')) || [];
    const longestAltLen = Math.max(...alts.map((a) => a.length));
    const bestAltIdx = alts.findIndex((a) => a.length === longestAltLen);
    if (matchedCues.length >= 2 || (matchedCues.length >= 1 && first.length <= 420 && longestAltLen >= first.length * 1.8)) {
      return {
        likelyNotice: true,
        recommendedIndex: bestAltIdx >= 0 ? bestAltIdx + 1 : 1,
        reason: '第 1 条开场白包含作者说明或链接，真实剧情开场在备用开场白中',
      };
    }
    return { likelyNotice: false, recommendedIndex: 0, reason: '' };
  }

  /**
   * 对齐 SillyTavern `openai.js` `prepareExamples`：按 `<START>` 拆分对话范例块，
   * 并在预算不足时按块渐进淘汰尾部范例（不把一条完整对话拦腰截断）。
   */
  static parseMesExampleBlocks(
    rawExamples: string | undefined,
    macroContext?: TavernMacroContext,
  ): string[] {
    if (typeof rawExamples !== 'string' || !rawExamples.trim()) return [];
    const expanded = macroContext ? expandTavernMacros(rawExamples, macroContext) : rawExamples;
    const parts = expanded
      .split(/(?:^|\n)\s*<START>\s*(?:\n|$)/i)
      .map((block) => block.trim())
      .filter(Boolean);
    return parts;
  }

  static budgetMesExampleBlocks(
    rawExamples: string | undefined,
    maxTokens = 2_400,
    macroContext?: TavernMacroContext,
    newExampleChatPrompt?: string,
  ): string {
    const blocks = this.parseMesExampleBlocks(rawExamples, macroContext);
    if (blocks.length === 0) return '';
    const charBudget = Math.max(400, Math.round(maxTokens * 3.5));
    const dividerRaw = typeof newExampleChatPrompt === 'string' && newExampleChatPrompt.trim()
      ? (macroContext ? expandTavernMacros(newExampleChatPrompt.trim(), macroContext) : newExampleChatPrompt.trim())
      : '<START>';
    const kept: string[] = [];
    let used = 0;
    for (const block of blocks) {
      if (used > 0 && used + block.length + dividerRaw.length + 2 > charBudget) break;
      kept.push(block);
      used += block.length + dividerRaw.length + 2;
    }
    if (kept.length === 0) return blocks[0].slice(0, charBudget);
    const prefix = dividerRaw !== '<START>' ? `${dividerRaw}\n` : '';
    return `${prefix}${kept.join(`\n${dividerRaw}\n`)}`;
  }

  /**
   * 为酒馆角色注入“硬件支配附魔” System Prompt
   */
  static buildEnchantedSystemPrompt(
    card: TavernCharacterCard,
    macroContext?: Partial<TavernMacroContext>,
    options?: {
      maxExampleTokens?: number;
      scenarioFormat?: string;
      personalityFormat?: string;
      newExampleChatPrompt?: string;
      authorNoteBeforeScenario?: string;
      authorNoteAfterScenario?: string;
      stripExamples?: boolean;
      pinExamples?: boolean;
      preferCharacterPrompt?: boolean;
      storyStringTemplateId?: TavernStoryStringTemplateId;
      customStoryStringTemplate?: string;
    },
  ): string {
    const displayCharName = card.nickname || card.name;
    const context: TavernMacroContext = { ...macroContext, char: displayCharName, user: macroContext?.user };
    const rawPersonality = expandTavernMacros(card.personality, context).trim();
    const personality = rawPersonality && options?.personalityFormat?.includes('{0}')
      ? expandTavernMacros(options.personalityFormat, context).replace(/\{0\}/g, () => rawPersonality)
      : rawPersonality;
    const description = expandTavernMacros(card.description, context).trim();
    const detailed = card.detailedDescription && card.detailedDescription.trim() !== card.description.trim()
      ? expandTavernMacros(card.detailedDescription, context).trim()
      : '';
    const rawScenario = expandTavernMacros(card.scenario, context).trim();
    const scenario = rawScenario && options?.scenarioFormat?.includes('{0}')
      ? expandTavernMacros(options.scenarioFormat, context).replace(/\{0\}/g, () => rawScenario)
      : rawScenario;
    const includeCardPromptOverrides = options?.preferCharacterPrompt !== false;
    const systemPromptAddon = includeCardPromptOverrides && card.systemPromptAddon
      ? expandTavernMacros(card.systemPromptAddon, context).trim()
      : '';
    const mesExamples = !options?.stripExamples && card.mesExamples
      ? this.budgetMesExampleBlocks(
          card.mesExamples,
          options?.pinExamples ? 8_000 : (options?.maxExampleTokens ?? 2_400),
          context,
          options?.newExampleChatPrompt,
        )
      : '';
    const postHistoryInstructions = includeCardPromptOverrides && card.postHistoryInstructions
      ? expandTavernMacros(card.postHistoryInstructions, context).trim()
      : '';

    const useCustomStoryString = Boolean(
      options?.storyStringTemplateId && options.storyStringTemplateId !== 'default',
    );
    const basePrompt = useCustomStoryString
      ? [
          renderTavernStoryString(options?.storyStringTemplateId, options?.customStoryStringTemplate, {
            char: displayCharName,
            user: context.user || '旅人',
            description: [description, detailed].filter(Boolean).join('\n'),
            personality,
            scenario: [options?.authorNoteBeforeScenario?.trim(), scenario, options?.authorNoteAfterScenario?.trim()].filter(Boolean).join('\n'),
            persona: context.persona,
            mesExamples,
          }),
          systemPromptAddon ? ('\n【附加设定】\n' + systemPromptAddon) : '',
          postHistoryInstructions ? ('\n【历史后置指令】\n' + postHistoryInstructions) : '',
        ].filter(Boolean).join('\n').trim()
      : [
          '【角色设定】',
          '名字：' + displayCharName,
          personality ? ('性格：' + personality) : '',
          description ? ('背景与描述：' + description) : '',
          detailed ? ('详细设定：' + detailed) : '',
          options?.authorNoteBeforeScenario?.trim() || '',
          scenario ? ('当前场景：' + scenario) : '',
          options?.authorNoteAfterScenario?.trim() || '',
          systemPromptAddon ? ('\n【附加设定】\n' + systemPromptAddon) : '',
          mesExamples ? ('\n【对话范例】\n' + mesExamples) : '',
          postHistoryInstructions ? ('\n【历史后置指令】\n' + postHistoryInstructions) : '',
        ].filter(Boolean).join('\n').trim();

    if (!card.hardwareEnchanted) {
      return basePrompt;
    }

    const hardwareInjection = [
      '【已启用的附加能力：幻触硬件联动】',
      '这项能力像一条随角色卡自动加载的功能预设，只增加可用动作，不覆盖角色设定、原有语气、对话内容或剧情节奏。',
      '请先按照角色卡和对话历史自然回复。只有当前情节确实需要时才使用硬件能力；不要求每轮使用或提及，也不得用设备说明、状态播报或固定话术替代正常角色回复。',
      '',
      '【可用能力】',
      '1. 电击强度控制：set_ems_strength (channel: \'A\'|\'B\'|\'AB\', strength: 0-200)',
      '2. 电击波形切换：send_ems_wave (wave_name: \'breathe\' | \'tide\' | \'sawtooth_grind\' | \'orgasm_drain\' | \'sensory_tickle\')',
      '3. 飞机杯多马达：set_toy_motor (motorA: 0-20, motorB: 0-20, motorC: 0-20)',
      '4. 全局安全急停：emergency_stop（立即将所有输出清零，不接受持续时间参数）',
      '',
      '【联动原则】',
      '- 角色人设、说话方式、篇幅习惯和当前话题优先，开启联动前后应保持同一个角色。',
      '- 硬件动作是回复之外的附加执行结果；工具调用前已生成的台词必须保留，工具完成后不要重写或复述原台词。',
      '- 当用户明确要求停止或出现安全风险时，立即调用 emergency_stop。',
    ].join('\n').trim();

    return basePrompt + '\n\n' + hardwareInjection;
  }

  /**
   * 使用新版世界书 v2 引擎评估角色卡内置 `character_book`（支持 @D 深度注入、3 跳递归、正则、整词、概率与粘性/冷却）。
   */
  static buildWorldBookInjection(
    card: TavernCharacterCard,
    messages: Array<{ role?: string; content: string }>,
    macroContext?: TavernMacroContext,
    options?: {
      sessionKey?: string;
      commitTimingState?: boolean;
      rng?: () => number;
      scanData?: TavernWorldbookScanData;
      worldInfoRegexScripts?: SillyTavernRegexScript[];
      chatBoundWorldbookIds?: string[];
      personaBoundWorldbookIds?: string[];
      /** Wave 51: 群聊活跃参演角色卡（纳入其内置与绑定世界书，自动去重） */
      participantCards?: readonly TavernCharacterCard[];
      participantCardIds?: string[];
      minActivations?: number;
      minActivationsDepthMax?: number;
      insertionStrategy?: 'even' | 'character_first' | 'global_first';
      maxRecursionSteps?: number;
      defaultCaseSensitive?: boolean;
      defaultMatchWholeWords?: boolean;
      defaultRecursiveScan?: boolean;
      vectorMatchedEntryKeys?: Set<string>;
      vectorThreshold?: number;
      includeNames?: boolean;
      extraScanTexts?: string[];
      contextPercent?: number;
      contextWindowTokens?: number;
      globalTokenCap?: number;
      wiFormat?: string;
    },
  ): ReturnType<typeof buildTavernWorldbookInjection> {
    if (!card.worldBookEntries?.length) {
      return {
        topContext: '',
        beforeCharContext: '',
        afterCharContext: '',
        beforeAnContext: '',
        afterAnContext: '',
        beforeEmContext: '',
        afterEmContext: '',
        outletEntries: {},
        depthEntries: [],
        matches: [],
        droppedMatches: [],
        automationIds: [],
      };
    }
    const syntheticBook: TavernWorldbook = {
      id: `cardbook_${card.id}`,
      name: card.worldBookName || `${card.name} 内置世界书`,
      description: '',
      enabled: true,
      boundCardIds: [card.id],
      scanDepth: card.worldBookScanDepth ?? 8,
      tokenBudget: card.worldBookTokenBudget ?? DEFAULT_TAVERN_WORLDBOOK_TOKEN_BUDGET,
      recursiveScan: card.worldBookRecursiveScan === true,
      entries: card.worldBookEntries.map((e, index) => ({
        id: e.id || `cardbook_${index}`,
        name: e.name || e.keywords[0] || `条目 ${index + 1}`,
        keywords: e.keywords || [],
        secondaryKeywords: e.secondaryKeywords || [],
        content: e.content,
        enabled: e.enabled !== false,
        constant: e.constant === true,
        priority: e.order ?? e.priority ?? 100,
        caseSensitive: e.caseSensitive === true,
        position: e.position || 'before_char',
        outletName: e.outletName,
        depth: e.depth,
        role: e.role,
        selectiveLogic: e.selectiveLogic,
        matchWholeWords: e.matchWholeWords,
        useRegex: e.useRegex,
        probability: e.probability,
        sticky: e.sticky,
        cooldown: e.cooldown,
        delay: e.delay,
        excludeRecursion: e.excludeRecursion,
        preventRecursion: e.preventRecursion,
        delayUntilRecursion: e.delayUntilRecursion,
        scanDepth: e.scanDepth,
        group: e.group,
        groupOverride: e.groupOverride,
        groupWeight: e.groupWeight,
        useGroupScoring: e.useGroupScoring,
        ignoreBudget: e.ignoreBudget,
        triggers: e.triggers,
        characterFilter: e.characterFilter,
        matchPersonaDescription: e.matchPersonaDescription,
        matchCharacterDescription: e.matchCharacterDescription,
        matchCharacterPersonality: e.matchCharacterPersonality,
        matchCharacterDepthPrompt: e.matchCharacterDepthPrompt,
        matchScenario: e.matchScenario,
        matchCreatorNotes: e.matchCreatorNotes,
        decorators: e.decorators,
        vectorized: e.vectorized,
        automationId: e.automationId,
      })),
      createdAt: 0,
      updatedAt: 0,
    };
    const defaultScanData: TavernWorldbookScanData = {
      characterName: card.nickname || card.name,
      characterTags: [...new Set([...(card.tags || []), ...(card.tag || '').split('/').map((t) => t.trim())])].filter(Boolean),
      characterDescription: card.description,
      characterPersonality: card.personality,
      characterDepthPrompt: card.depthPrompt?.prompt,
      scenario: card.scenario,
      creatorNotes: card.creatorNotes,
      personaDescription: macroContext?.persona,
      ...options?.scanData,
    };
    return buildTavernWorldbookInjection(
      [syntheticBook],
      messages,
      { char: card.nickname || card.name, ...macroContext },
      {
        cardId: card.id,
        sessionKey: options?.sessionKey ? `${options.sessionKey}_cardbook` : undefined,
        commitTimingState: options?.commitTimingState,
        rng: options?.rng,
        scanData: defaultScanData,
        worldInfoRegexScripts: options?.worldInfoRegexScripts,
        chatBoundWorldbookIds: options?.chatBoundWorldbookIds,
        personaBoundWorldbookIds: options?.personaBoundWorldbookIds,
        minActivations: options?.minActivations,
        minActivationsDepthMax: options?.minActivationsDepthMax,
        insertionStrategy: options?.insertionStrategy,
        maxRecursionSteps: options?.maxRecursionSteps,
        defaultCaseSensitive: options?.defaultCaseSensitive,
        defaultMatchWholeWords: options?.defaultMatchWholeWords,
        defaultRecursiveScan: options?.defaultRecursiveScan,
        vectorMatchedEntryKeys: options?.vectorMatchedEntryKeys,
        vectorThreshold: options?.vectorThreshold,
        includeNames: options?.includeNames,
        extraScanTexts: options?.extraScanTexts,
        contextPercent: options?.contextPercent,
        contextWindowTokens: options?.contextWindowTokens,
        globalTokenCap: options?.globalTokenCap,
        wiFormat: options?.wiFormat,
      },
    );
  }

  /**
   * 统一汇总角色卡内置世界书、共享/绑定世界书与角色自带 `extensions.depth_prompt`。
   * 若角色卡已通过 `linkedWorldbookId` 同步到世界书管理器中，自动跳过内置副本避免双份重复注入。
   */
  static resolveCombinedWorldbookInjection(
    card: TavernCharacterCard,
    sharedBooks: readonly TavernWorldbook[],
    messages: Array<{ role?: string; content: string }>,
    macroContext?: TavernMacroContext,
    options?: {
      sessionKey?: string;
      commitTimingState?: boolean;
      rng?: () => number;
      scanData?: TavernWorldbookScanData;
      worldInfoRegexScripts?: SillyTavernRegexScript[];
      chatBoundWorldbookIds?: string[];
      personaBoundWorldbookIds?: string[];
      /** Wave 51: 群聊活跃参演角色卡（纳入其内置与绑定世界书，自动去重） */
      participantCards?: readonly TavernCharacterCard[];
      participantCardIds?: string[];
      minActivations?: number;
      minActivationsDepthMax?: number;
      insertionStrategy?: 'even' | 'character_first' | 'global_first';
      maxRecursionSteps?: number;
      defaultCaseSensitive?: boolean;
      defaultMatchWholeWords?: boolean;
      defaultRecursiveScan?: boolean;
      vectorMatchedEntryKeys?: Set<string>;
      vectorThreshold?: number;
      includeNames?: boolean;
      extraScanTexts?: string[];
      contextPercent?: number;
      contextWindowTokens?: number;
      globalTokenCap?: number;
      wiFormat?: string;
    },
  ): {
    cardTopContext: string;
    sharedTopContext: string;
    beforeCharContext: string;
    afterCharContext: string;
    beforeAnContext: string;
    afterAnContext: string;
    beforeEmContext: string;
    afterEmContext: string;
    outletEntries: Record<string, string>;
    depthEntries: TavernWorldbookDepthEntry[];
    matches: TavernWorldbookMatch[];
    droppedMatches: TavernWorldbookDroppedMatch[];
    automationIds: string[];
  } {
    const fullMacroCtx: TavernMacroContext = { char: card.nickname || card.name, ...macroContext };
    const effectiveScanData: TavernWorldbookScanData = {
      characterName: card.nickname || card.name,
      characterTags: [...new Set([...(card.tags || []), ...(card.tag || '').split('/').map((t) => t.trim())])].filter(Boolean),
      characterDescription: card.description,
      characterPersonality: card.personality,
      characterDepthPrompt: card.depthPrompt?.prompt,
      scenario: card.scenario,
      creatorNotes: card.creatorNotes,
      personaDescription: macroContext?.persona,
      ...options?.scanData,
    };
    const buildSyntheticCardBook = (targetCard: TavernCharacterCard): TavernWorldbook | null => {
      const synced = Boolean(
        targetCard.linkedWorldbookId && sharedBooks.some((book) => book.id === targetCard.linkedWorldbookId),
      );
      if (synced || !targetCard.worldBookEntries?.length) return null;
      return {
        id: `cardbook_${targetCard.id}`,
        name: targetCard.worldBookName || `${targetCard.name} 内置世界书`,
        description: '',
        enabled: true,
        boundCardIds: [targetCard.id],
        scanDepth: targetCard.worldBookScanDepth ?? 8,
        tokenBudget: targetCard.worldBookTokenBudget ?? DEFAULT_TAVERN_WORLDBOOK_TOKEN_BUDGET,
        recursiveScan: targetCard.worldBookRecursiveScan === true,
        entries: targetCard.worldBookEntries.map((e, index) => ({
          id: e.id || `cardbook_${index}`,
          name: e.name || e.keywords[0] || `条目 ${index + 1}`,
          keywords: e.keywords || [],
          secondaryKeywords: e.secondaryKeywords || [],
          content: e.content,
          enabled: e.enabled !== false,
          constant: e.constant === true,
          priority: e.order ?? e.priority ?? 100,
          caseSensitive: e.caseSensitive === true,
          position: e.position || 'before_char',
          outletName: e.outletName,
          depth: e.depth,
          role: e.role,
          selectiveLogic: e.selectiveLogic,
          matchWholeWords: e.matchWholeWords,
          useRegex: e.useRegex,
          probability: e.probability,
          sticky: e.sticky,
          cooldown: e.cooldown,
          delay: e.delay,
          excludeRecursion: e.excludeRecursion,
          preventRecursion: e.preventRecursion,
          delayUntilRecursion: e.delayUntilRecursion,
          scanDepth: e.scanDepth,
          group: e.group,
          groupOverride: e.groupOverride,
          groupWeight: e.groupWeight,
          useGroupScoring: e.useGroupScoring,
          ignoreBudget: e.ignoreBudget,
          triggers: e.triggers,
          characterFilter: e.characterFilter,
          matchPersonaDescription: e.matchPersonaDescription,
          matchCharacterDescription: e.matchCharacterDescription,
          matchCharacterPersonality: e.matchCharacterPersonality,
          matchCharacterDepthPrompt: e.matchCharacterDepthPrompt,
          matchScenario: e.matchScenario,
          matchCreatorNotes: e.matchCreatorNotes,
          decorators: e.decorators,
          vectorized: e.vectorized,
          automationId: e.automationId,
        })),
        createdAt: 0,
        updatedAt: 0,
      };
    };
    const syntheticBooks: TavernWorldbook[] = [];
    const seenCardIds = new Set<string>();
    const syntheticBookIds = new Set<string>();
    for (const candidateCard of [card, ...(options?.participantCards || [])]) {
      if (!candidateCard?.id || seenCardIds.has(candidateCard.id)) continue;
      seenCardIds.add(candidateCard.id);
      const book = buildSyntheticCardBook(candidateCard);
      if (book) {
        syntheticBooks.push(book);
        syntheticBookIds.add(book.id);
      }
    }
    const mergedParticipantCardIds = [...new Set([
      ...(options?.participantCardIds || []),
      ...((options?.participantCards || []).map((c) => c.id)),
    ].filter((id) => Boolean(id) && id !== card.id))];
    const allBooks = [...syntheticBooks, ...sharedBooks];
    const combinedResult = buildTavernWorldbookInjection(
      allBooks,
      messages,
      fullMacroCtx,
      {
        cardId: card.id,
        ...(mergedParticipantCardIds.length > 0 ? { participantCardIds: mergedParticipantCardIds } : {}),
        sessionKey: options?.sessionKey,
        commitTimingState: options?.commitTimingState,
        rng: options?.rng,
        scanData: effectiveScanData,
        worldInfoRegexScripts: options?.worldInfoRegexScripts,
        chatBoundWorldbookIds: options?.chatBoundWorldbookIds,
        personaBoundWorldbookIds: options?.personaBoundWorldbookIds,
        minActivations: options?.minActivations,
        minActivationsDepthMax: options?.minActivationsDepthMax,
        insertionStrategy: options?.insertionStrategy,
        maxRecursionSteps: options?.maxRecursionSteps,
        defaultCaseSensitive: options?.defaultCaseSensitive,
        defaultMatchWholeWords: options?.defaultMatchWholeWords,
        defaultRecursiveScan: options?.defaultRecursiveScan,
        vectorMatchedEntryKeys: options?.vectorMatchedEntryKeys,
        vectorThreshold: options?.vectorThreshold,
        includeNames: options?.includeNames,
        extraScanTexts: options?.extraScanTexts,
        contextPercent: options?.contextPercent,
        contextWindowTokens: options?.contextWindowTokens,
        globalTokenCap: options?.globalTokenCap,
        wiFormat: options?.wiFormat,
      },
    );
    const outletEntries: Record<string, string> = { ...combinedResult.outletEntries };
    const depthEntries: TavernWorldbookDepthEntry[] = [...combinedResult.depthEntries];
    if (card.depthPrompt?.prompt?.trim()) {
      const expandedDepthPrompt = expandTavernMacros(card.depthPrompt.prompt, { ...fullMacroCtx, outlets: outletEntries }).trim();
      if (expandedDepthPrompt) {
        depthEntries.push({
          id: `card_depth_prompt_${card.id}`,
          depth: card.depthPrompt.depth,
          role: card.depthPrompt.role,
          order: 9_999,
          content: expandedDepthPrompt,
        });
      }
    }
    const hasEmbeddedHit = syntheticBookIds.size > 0
      ? combinedResult.matches.some((m) => syntheticBookIds.has(m.bookId))
      : false;
    const hasSharedHit = syntheticBookIds.size > 0
      ? combinedResult.matches.some((m) => !syntheticBookIds.has(m.bookId))
      : combinedResult.matches.length > 0;
    return {
      cardTopContext: hasEmbeddedHit && !hasSharedHit ? combinedResult.topContext : '',
      sharedTopContext: hasSharedHit ? combinedResult.topContext : '',
      beforeCharContext: combinedResult.beforeCharContext,
      afterCharContext: combinedResult.afterCharContext,
      beforeAnContext: combinedResult.beforeAnContext,
      afterAnContext: combinedResult.afterAnContext,
      beforeEmContext: combinedResult.beforeEmContext,
      afterEmContext: combinedResult.afterEmContext,
      outletEntries,
      depthEntries,
      matches: combinedResult.matches,
      droppedMatches: combinedResult.droppedMatches,
      automationIds: combinedResult.automationIds,
    };
  }

  static buildWorldBookContext(card: TavernCharacterCard, text: string, macroContext?: { user?: string }): string {
    if (!card.worldBookEntries?.length) return '';
    const fullMacro: TavernMacroContext = { char: card.name, user: macroContext?.user };
    const result = this.buildWorldBookInjection(card, [{ role: 'user', content: text }], fullMacro);
    if (result.matches.length === 0) return '';
    const charBudget = (card.worldBookTokenBudget ?? DEFAULT_TAVERN_WORLDBOOK_TOKEN_BUDGET) * 4;
    const chunks: string[] = [];
    let used = 0;
    for (const match of result.matches) {
      const content = expandTavernMacros(match.entry.content, fullMacro).trim();
      if (!content) continue;
      const remaining = charBudget - used;
      if (remaining <= 0) break;
      const piece = content.slice(0, remaining);
      chunks.push(piece);
      used += piece.length + 2;
    }
    return chunks.join('\n\n');
  }
}

/**
 * ST 1.19 `char-data.js` 角色卡一键克隆：生成独立副本（新 ID、安全默认关闭硬件联动、不串联原卡绑定世界书/置顶态）。
 */
export const cloneTavernCharacterCard = (card: TavernCharacterCard): TavernCharacterCard => ({
  ...card,
  id: `card_clone_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
  name: `${card.name} (副本)`.slice(0, 100),
  pinned: false,
  lastChattedAt: undefined,
  linkedWorldbookId: undefined,
  hardwareEnchanted: false,
  source: card.source === 'preset' ? 'imported_json' : card.source,
  ...(card.tags ? { tags: [...card.tags] } : {}),
  ...(card.alternateGreetings ? { alternateGreetings: [...card.alternateGreetings] } : {}),
  ...(card.galleryImages ? { galleryImages: [...card.galleryImages] } : {}),
  ...(card.expressions ? { expressions: { ...card.expressions } } : {}),
  ...(card.v3Assets ? { v3Assets: { ...card.v3Assets } } : {}),
  ...(card.worldBookEntries ? {
    worldBookEntries: card.worldBookEntries.map((e) => ({
      ...e,
      keywords: [...(e.keywords || [])],
      ...(e.secondaryKeywords ? { secondaryKeywords: [...e.secondaryKeywords] } : {}),
    })),
  } : {}),
  ...(card.regexScripts ? { regexScripts: card.regexScripts.map((r) => ({ ...r, trimStrings: [...r.trimStrings], placement: [...r.placement] })) } : {}),
  ...(card.depthPrompt ? { depthPrompt: { ...card.depthPrompt } } : {}),
});
