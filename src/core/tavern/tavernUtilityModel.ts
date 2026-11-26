import {
  applyConnectionProfileToConfig,
  loadTavernConnectionProfiles,
  type TavernConnectionProfile,
} from './tavernConnectionProfiles';
import type { TavernModelConfig } from './tavernTypes';

export const TAVERN_UTILITY_MODEL_KEY = 'ycy_tavern_utility_model_v1';

export type TavernUtilityTaskKind =
  | 'memory_summary'
  | 'translation'
  | 'emotion_classify'
  | 'reply_suggestions'
  | 'image_prompt'
  | 'image_caption'
  | 'objective_check';

export interface TavernUtilityModelTasks {
  memorySummary: boolean;
  translation: boolean;
  emotionClassify: boolean;
  replySuggestions: boolean;
  imagePrompt: boolean;
  imageCaption: boolean;
  objectiveCheck: boolean;
}

export interface TavernUtilityModelConfig {
  enabled: boolean;
  /** 绑定到连接方案库里的某一套低成本/高速度方案 ID */
  profileId: string;
  tasks: TavernUtilityModelTasks;
}

export const DEFAULT_TAVERN_UTILITY_MODEL_TASKS: TavernUtilityModelTasks = {
  memorySummary: true,
  translation: true,
  emotionClassify: true,
  replySuggestions: true,
  imagePrompt: true,
  imageCaption: false,
  objectiveCheck: true,
};

export const DEFAULT_TAVERN_UTILITY_MODEL_CONFIG: TavernUtilityModelConfig = {
  enabled: false,
  profileId: '',
  tasks: { ...DEFAULT_TAVERN_UTILITY_MODEL_TASKS },
};

export const normalizeTavernUtilityModelConfig = (value: unknown): TavernUtilityModelConfig => {
  const raw = value && typeof value === 'object' && !Array.isArray(value)
    ? value as Partial<TavernUtilityModelConfig>
    : {};
  const rawTasks = raw.tasks && typeof raw.tasks === 'object' && !Array.isArray(raw.tasks)
    ? raw.tasks as Partial<TavernUtilityModelTasks>
    : {};
  const profileId = typeof raw.profileId === 'string' && /^[a-zA-Z0-9_-]{1,80}$/.test(raw.profileId.trim())
    ? raw.profileId.trim()
    : '';
  return {
    enabled: raw.enabled === true && Boolean(profileId),
    profileId,
    tasks: {
      memorySummary: rawTasks.memorySummary !== false,
      translation: rawTasks.translation !== false,
      emotionClassify: rawTasks.emotionClassify !== false,
      replySuggestions: rawTasks.replySuggestions !== false,
      imagePrompt: rawTasks.imagePrompt !== false,
      imageCaption: rawTasks.imageCaption === true,
      objectiveCheck: rawTasks.objectiveCheck !== false,
    },
  };
};

export const loadTavernUtilityModelConfig = (): TavernUtilityModelConfig => {
  if (typeof localStorage === 'undefined') return { ...DEFAULT_TAVERN_UTILITY_MODEL_CONFIG, tasks: { ...DEFAULT_TAVERN_UTILITY_MODEL_TASKS } };
  try {
    return normalizeTavernUtilityModelConfig(JSON.parse(localStorage.getItem(TAVERN_UTILITY_MODEL_KEY) || '{}'));
  } catch {
    return { ...DEFAULT_TAVERN_UTILITY_MODEL_CONFIG, tasks: { ...DEFAULT_TAVERN_UTILITY_MODEL_TASKS } };
  }
};

export const saveTavernUtilityModelConfig = (patch: Partial<TavernUtilityModelConfig>): TavernUtilityModelConfig => {
  const current = loadTavernUtilityModelConfig();
  const merged: TavernUtilityModelConfig = {
    enabled: patch.enabled !== undefined ? patch.enabled : current.enabled,
    profileId: patch.profileId !== undefined ? patch.profileId : current.profileId,
    tasks: {
      ...current.tasks,
      ...(patch.tasks || {}),
    },
  };
  const normalized = normalizeTavernUtilityModelConfig(merged);
  if (typeof localStorage !== 'undefined') {
    try {
      localStorage.setItem(TAVERN_UTILITY_MODEL_KEY, JSON.stringify(normalized));
    } catch {
      return current;
    }
  }
  return normalized;
};

const isTaskEnabled = (tasks: TavernUtilityModelTasks, task: TavernUtilityTaskKind): boolean => {
  switch (task) {
    case 'memory_summary': return tasks.memorySummary;
    case 'translation': return tasks.translation;
    case 'emotion_classify': return tasks.emotionClassify;
    case 'reply_suggestions': return tasks.replySuggestions;
    case 'image_prompt': return tasks.imagePrompt;
    case 'image_caption': return tasks.imageCaption;
    case 'objective_check': return tasks.objectiveCheck;
    default: return false;
  }
};

/**
 * 解析辅助轻量模型连接方案：若启用且任务开启且目标方案存在，返回对应的 TavernModelConfig；
 * 否则返回 null（调用方无缝回退主聊天模型）。
 */
export const resolveTavernUtilityModelForTask = (
  task: TavernUtilityTaskKind,
  options?: {
    configOverride?: TavernUtilityModelConfig;
    profilesOverride?: readonly TavernConnectionProfile[];
  },
): { config: TavernModelConfig; profileName: string } | null => {
  const cfg = options?.configOverride ?? loadTavernUtilityModelConfig();
  if (!cfg.enabled || !cfg.profileId || !isTaskEnabled(cfg.tasks, task)) return null;
  const profiles = options?.profilesOverride ?? loadTavernConnectionProfiles();
  const matched = profiles.find((p) => p.id === cfg.profileId);
  if (!matched) return null;
  return {
    config: applyConnectionProfileToConfig(matched),
    profileName: matched.name,
  };
};
