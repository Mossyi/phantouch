import type { PixelTavernPluginBundle } from '../../core/tavern/tavernCardParser';
import {
  importTavernJailbreakJson,
  loadTavernJailbreakConfig,
  saveTavernJailbreakConfig,
} from '../../core/tavern/tavernJailbreak';
import {
  MAX_QUICK_REPLY_SETS,
  loadTavernQuickReplySets,
  saveTavernQuickReplySets,
} from '../../core/tavern/tavernQuickReplies';
import {
  importStRegexScripts,
  loadGlobalStRegexScripts,
  saveGlobalStRegexScripts,
  type SillyTavernRegexScript,
} from '../../core/tavern/tavernRegexScripts';
import {
  importAndBindWorldbooksToCard,
  importTavernWorldbooks,
  type TavernWorldbook,
} from '../../core/tavern/tavernWorldbooks';
import type { TavernCharacterCard } from '../../core/tavern/tavernTypes';

export interface CompanionResourcesApplyResult {
  regexCount: number;
  presetCount: number;
  pluginActionCount: number;
  pluginBookEntries: number;
  worldbooksChanged: boolean;
}

/**
 * Wave 73: 角色卡伴随资源（ST 正则 / 破甲预设 / 像素插件 QR 与世界书）按需动态导入运行时。
 * 避免 TavernCardsTab 首开静态捆绑 tavernRegexScripts / tavernQuickReplies / importTavernJailbreakJson。
 */
export const applyCompanionResourcesRuntime = (params: {
  regexScripts?: SillyTavernRegexScript[];
  rawRegexPayload?: unknown;
  presetJsons?: Array<{ name: string; jsonText: string }>;
  pixelPlugins?: PixelTavernPluginBundle[];
  cardId?: string;
}): CompanionResourcesApplyResult => {
  let regexCount = 0;
  let presetCount = 0;
  let pluginActionCount = 0;
  let pluginBookEntries = 0;
  let worldbooksChanged = false;

  const incomingRegex = params.rawRegexPayload !== undefined
    ? importStRegexScripts(params.rawRegexPayload)
    : (params.regexScripts || []);

  if (incomingRegex.length > 0) {
    const existing = loadGlobalStRegexScripts();
    const existingIds = new Set(existing.map((s) => s.id));
    const toAdd = incomingRegex.map((s, idx) => ({
      ...s,
      id: existingIds.has(s.id) ? `${s.id}_${Date.now().toString(36)}_${idx}` : s.id,
      ...(params.cardId ? { cardId: params.cardId } : {}),
    }));
    saveGlobalStRegexScripts([...toAdd, ...existing]);
    regexCount = toAdd.length;
  }

  if (params.presetJsons?.length) {
    let config = loadTavernJailbreakConfig();
    for (const item of params.presetJsons) {
      const res = importTavernJailbreakJson(config, item.jsonText, item.name);
      if (res.importedCount > 0) {
        config = res.config;
        presetCount += res.importedCount;
      }
    }
    if (presetCount > 0) saveTavernJailbreakConfig(config);
  }

  if (params.pixelPlugins?.length) {
    const existingQr = loadTavernQuickReplySets();
    const nextQr = [...existingQr];
    const pluginBooks: TavernWorldbook[] = [];
    for (const plugin of params.pixelPlugins) {
      if (plugin.actions.length > 0 && nextQr.length < MAX_QUICK_REPLY_SETS) {
        nextQr.unshift({
          id: `pxqr_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
          name: plugin.name.slice(0, 60),
          enabled: true,
          ...(params.cardId ? { boundCardIds: [params.cardId] } : {}),
          items: plugin.actions.map((act) => ({
            id: act.id,
            label: act.label,
            message: act.message,
            ...(act.preventAutoExecute ? { preventAutoExecute: true } : {}),
          })),
          updatedAt: Date.now(),
        });
        pluginActionCount += plugin.actions.length;
      }
      if (plugin.prompt) {
        const imported = importTavernWorldbooks({
          name: `插件 · ${plugin.name}`,
          description: plugin.description || '像素酒馆声明式插件提示词',
          entries: [{
            id: 0,
            comment: plugin.name,
            constant: true,
            enabled: true,
            position: 'after_char',
            content: plugin.prompt,
          }],
        });
        pluginBooks.push(...imported);
      }
    }
    if (pluginActionCount > 0) saveTavernQuickReplySets(nextQr);
    if (pluginBooks.length > 0) {
      const bound = importAndBindWorldbooksToCard(pluginBooks, params.cardId);
      pluginBookEntries = bound.added.reduce((sum, b) => sum + b.entries.length, 0);
      worldbooksChanged = true;
    }
  }

  return { regexCount, presetCount, pluginActionCount, pluginBookEntries, worldbooksChanged };
};

/**
 * Wave 73: 导入角色卡随卡像素预设至破甲/编排预设库（按需动态加载）。
 */
export const importCardEmbeddedPresetsRuntime = (card: TavernCharacterCard): number => {
  const presets = card.pixelTavernPresets || [];
  if (presets.length === 0) return 0;
  let config = loadTavernJailbreakConfig();
  let importedCount = 0;
  for (const preset of presets) {
    const payload = {
      name: `${card.name} · ${preset.name}`.slice(0, 64),
      model: preset.model,
      temperature: preset.temperature,
      top_p: preset.topP,
      max_tokens: preset.maxTokens,
      frequency_penalty: preset.frequencyPenalty,
      presence_penalty: preset.presencePenalty,
      post_history_instructions: preset.postHistoryInstructions,
      prompts: preset.prompts?.length
        ? preset.prompts
        : (preset.systemPrompt
          ? [{ identifier: 'pixel_sys', name: '角色设定指令', role: 'system', content: preset.systemPrompt, enabled: true }]
          : []),
    };
    const res = importTavernJailbreakJson(config, JSON.stringify(payload), payload.name);
    if (res.importedCount > 0) {
      config = res.config;
      importedCount += res.importedCount;
    }
  }
  if (importedCount > 0) saveTavernJailbreakConfig(config);
  return importedCount;
};
