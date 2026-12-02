/**
 * ST `Master Import / Export` 调教组合包一键打包导出与勾选导入
 *
 * 将「采样参数 + 破甲编排预设 + 思维链模板 + 全局正则 + 全局 Quick Replies」
 * 封装为单份 `.json`，支持导入前分模块预览、按需勾选合并，零污染保留未勾选项。
 */

import type { TavernGenerationConfig } from './tavernGeneration';
import type { TavernJailbreakConfig } from './tavernJailbreak';
import type { TavernReasoningTemplateConfig } from './tavernReasoningTemplates';
import type { SillyTavernRegexScript } from './tavernRegexScripts';
import type { TavernQuickReplySet } from './tavernQuickReplies';

export const TAVERN_MASTER_BUNDLE_SCHEMA = 'phantouch_st_master_bundle_v1';

export type MasterBundleSectionKey =
  | 'generation'
  | 'jailbreak'
  | 'reasoning'
  | 'regex'
  | 'quickReplies';

export interface TavernMasterBundlePayload {
  schema: typeof TAVERN_MASTER_BUNDLE_SCHEMA;
  name: string;
  exportedAt: number;
  generation?: Partial<TavernGenerationConfig>;
  jailbreak?: TavernJailbreakConfig;
  reasoning?: TavernReasoningTemplateConfig;
  regex?: SillyTavernRegexScript[];
  quickReplies?: TavernQuickReplySet[];
}

export interface ParsedMasterBundlePreview {
  ok: true;
  bundle: TavernMasterBundlePayload;
  availableSections: MasterBundleSectionKey[];
  summary: {
    hasGeneration: boolean;
    jailbreakPresetCount: number;
    hasReasoning: boolean;
    regexCount: number;
    quickReplySetCount: number;
  };
}

export const buildTavernMasterBundle = (
  sections: Omit<TavernMasterBundlePayload, 'schema' | 'name' | 'exportedAt'>,
  bundleName = '幻触酒馆 Master 调教组合包',
): TavernMasterBundlePayload => ({
  schema: TAVERN_MASTER_BUNDLE_SCHEMA,
  name: String(bundleName || '幻触酒馆 Master 调教组合包').trim().slice(0, 60),
  exportedAt: Date.now(),
  ...(sections.generation ? { generation: sections.generation } : {}),
  ...(sections.jailbreak ? { jailbreak: sections.jailbreak } : {}),
  ...(sections.reasoning ? { reasoning: sections.reasoning } : {}),
  ...(Array.isArray(sections.regex) ? { regex: sections.regex } : {}),
  ...(Array.isArray(sections.quickReplies) ? { quickReplies: sections.quickReplies } : {}),
});

export const serializeTavernMasterBundle = (bundle: TavernMasterBundlePayload): string =>
  JSON.stringify(bundle, null, 2);

export const parseTavernMasterBundle = (
  rawText: string,
): ParsedMasterBundlePreview | { ok: false; error: string } => {
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawText);
  } catch {
    return { ok: false, error: 'JSON 格式无效，请检查导入文件内容' };
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    return { ok: false, error: '无效的组合包对象' };
  }
  const obj = parsed as Partial<TavernMasterBundlePayload>;
  const availableSections: MasterBundleSectionKey[] = [];
  if (obj.generation && typeof obj.generation === 'object' && !Array.isArray(obj.generation)) {
    availableSections.push('generation');
  }
  if (obj.jailbreak && typeof obj.jailbreak === 'object' && Array.isArray(obj.jailbreak.presets)) {
    availableSections.push('jailbreak');
  }
  if (obj.reasoning && typeof obj.reasoning === 'object' && !Array.isArray(obj.reasoning)) {
    availableSections.push('reasoning');
  }
  if (Array.isArray(obj.regex)) {
    availableSections.push('regex');
  }
  if (Array.isArray(obj.quickReplies)) {
    availableSections.push('quickReplies');
  }
  if (availableSections.length === 0) {
    return { ok: false, error: '未识别到有效的 Master 组合包模块（generation / jailbreak / reasoning / regex / quickReplies）' };
  }

  const bundle: TavernMasterBundlePayload = {
    schema: TAVERN_MASTER_BUNDLE_SCHEMA,
    name: String(obj.name || '导入的 Master 组合包').trim().slice(0, 60),
    exportedAt: Number.isFinite(Number(obj.exportedAt)) ? Number(obj.exportedAt) : Date.now(),
    ...(availableSections.includes('generation') ? { generation: obj.generation } : {}),
    ...(availableSections.includes('jailbreak') ? { jailbreak: obj.jailbreak } : {}),
    ...(availableSections.includes('reasoning') ? { reasoning: obj.reasoning } : {}),
    ...(availableSections.includes('regex') ? { regex: obj.regex } : {}),
    ...(availableSections.includes('quickReplies') ? { quickReplies: obj.quickReplies } : {}),
  };

  return {
    ok: true,
    bundle,
    availableSections,
    summary: {
      hasGeneration: availableSections.includes('generation'),
      jailbreakPresetCount: bundle.jailbreak?.presets?.length || 0,
      hasReasoning: availableSections.includes('reasoning'),
      regexCount: bundle.regex?.length || 0,
      quickReplySetCount: bundle.quickReplies?.length || 0,
    },
  };
};

export const mergeMasterBundleRegexScripts = (
  existing: readonly SillyTavernRegexScript[],
  incoming: readonly SillyTavernRegexScript[],
): SillyTavernRegexScript[] => {
  const byId = new Map<string, SillyTavernRegexScript>();
  for (const item of existing) byId.set(item.id, item);
  for (const item of incoming) {
    if (!item || typeof item !== 'object' || !item.id) continue;
    byId.set(item.id, item);
  }
  return Array.from(byId.values());
};

export const mergeMasterBundleQuickReplySets = (
  existing: readonly TavernQuickReplySet[],
  incoming: readonly TavernQuickReplySet[],
): TavernQuickReplySet[] => {
  const byId = new Map<string, TavernQuickReplySet>();
  for (const item of existing) byId.set(item.id, item);
  for (const item of incoming) {
    if (!item || typeof item !== 'object' || !item.id) continue;
    byId.set(item.id, item);
  }
  return Array.from(byId.values());
};
