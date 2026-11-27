import type { TavernJailbreakPreset } from './tavernJailbreak';

export const TAVERN_PRESET_SNAPSHOTS_KEY = 'ycy_tavern_preset_snapshots_v1';
export const MAX_SNAPSHOTS_PER_PRESET = 5;

export interface TavernPresetFieldDiff {
  field: string;
  label: string;
  before: string;
  after: string;
}

export interface TavernPresetPromptDiff {
  id: string;
  name: string;
  status: 'added' | 'removed' | 'modified' | 'reordered';
  beforeIndex?: number;
  afterIndex?: number;
  details: string[];
}

export interface TavernPresetDiffReport {
  baseName: string;
  targetName: string;
  fieldDiffs: TavernPresetFieldDiff[];
  promptDiffs: TavernPresetPromptDiff[];
  totalChanges: number;
}

export interface TavernPresetSnapshot {
  snapshotId: string;
  presetId: string;
  savedAt: number;
  reason: string;
  preset: TavernJailbreakPreset;
}

const shortVal = (value: unknown): string => {
  if (value === undefined || value === null || value === '') return '（空）';
  if (Array.isArray(value)) return value.join(', ') || '（空）';
  const s = String(value).replace(/\s+/g, ' ').trim();
  return s.length > 90 ? `${s.slice(0, 90)}…` : s;
};

/**
 * 逐字段 + 逐段落对比两份 SillyTavern 破甲/编排预设，精准识别新增、删减、改写与重排。
 */
export const diffJailbreakPresets = (
  base: TavernJailbreakPreset,
  target: TavernJailbreakPreset,
): TavernPresetDiffReport => {
  const fieldDiffs: TavernPresetFieldDiff[] = [];
  const checkField = (field: string, label: string, a: unknown, b: unknown) => {
    const sa = shortVal(a);
    const sb = shortVal(b);
    if (sa !== sb) {
      fieldDiffs.push({ field, label, before: sa, after: sb });
    }
  };

  checkField('postProcessing', '后处理策略', base.postProcessing, target.postProcessing);
  checkField('prependPrefillToReply', '预填拼回显示', base.prependPrefillToReply, target.prependPrefillToReply);
  checkField('stopStrings', '停止词', base.stopStrings, target.stopStrings);
  checkField('stripTags', '隐藏剥离标签', base.stripTags, target.stripTags);
  checkField('namesBehavior', '角色名格式', base.namesBehavior, target.namesBehavior);
  checkField('temperature', 'Temperature', base.importedSamplers?.temperature, target.importedSamplers?.temperature);
  checkField('topP', 'Top-P', base.importedSamplers?.topP, target.importedSamplers?.topP);
  checkField('maxTokens', 'Max Tokens', base.importedSamplers?.maxTokens, target.importedSamplers?.maxTokens);

  const basePrompts = Array.isArray(base.entries) ? base.entries : [];
  const targetPrompts = Array.isArray(target.entries) ? target.entries : [];
  const baseById = new Map(basePrompts.map((p, idx) => [p.id, { p, idx }]));
  const targetById = new Map(targetPrompts.map((p, idx) => [p.id, { p, idx }]));

  const promptDiffs: TavernPresetPromptDiff[] = [];

  for (const [id, { p: bp, idx: bi }] of baseById.entries()) {
    const found = targetById.get(id);
    if (!found) {
      promptDiffs.push({
        id,
        name: bp.name || id,
        status: 'removed',
        beforeIndex: bi,
        details: [`已移除段落（原第 #${bi + 1} 位，${bp.content.length} 字）`],
      });
      continue;
    }
    const tp = found.p;
    const ti = found.idx;
    const details: string[] = [];
    if (Boolean(bp.enabled) !== Boolean(tp.enabled)) {
      details.push(`启用状态：${bp.enabled ? '开' : '关'} → ${tp.enabled ? '开' : '关'}`);
    }
    if (bp.role !== tp.role) {
      details.push(`角色：${bp.role} → ${tp.role}`);
    }
    if (bp.position !== tp.position || bp.depth !== tp.depth) {
      details.push(`位置：${bp.position}(@D${bp.depth}) → ${tp.position}(@D${tp.depth})`);
    }
    if ((bp.content || '').trim() !== (tp.content || '').trim()) {
      details.push(`正文变更：${(bp.content || '').length} 字 → ${(tp.content || '').length} 字`);
    }
    if (details.length > 0) {
      promptDiffs.push({
        id,
        name: tp.name || bp.name || id,
        status: 'modified',
        beforeIndex: bi,
        afterIndex: ti,
        details,
      });
    } else if (bi !== ti) {
      promptDiffs.push({
        id,
        name: tp.name || id,
        status: 'reordered',
        beforeIndex: bi,
        afterIndex: ti,
        details: [`顺序调整：第 #${bi + 1} 位 → 第 #${ti + 1} 位`],
      });
    }
  }

  for (const [id, { p: tp, idx: ti }] of targetById.entries()) {
    if (!baseById.has(id)) {
      promptDiffs.push({
        id,
        name: tp.name || id,
        status: 'added',
        afterIndex: ti,
        details: [`新增段落（第 #${ti + 1} 位，${tp.enabled ? '已启用' : '未启用'}，${(tp.content || '').length} 字）`],
      });
    }
  }

  return {
    baseName: base.name,
    targetName: target.name,
    fieldDiffs,
    promptDiffs,
    totalChanges: fieldDiffs.length + promptDiffs.length,
  };
};

const readSnapshotStore = (): Record<string, TavernPresetSnapshot[]> => {
  if (typeof localStorage === 'undefined') return {};
  try {
    const raw = localStorage.getItem(TAVERN_PRESET_SNAPSHOTS_KEY);
    const parsed = raw ? JSON.parse(raw) : {};
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed)
      ? parsed as Record<string, TavernPresetSnapshot[]>
      : {};
  } catch {
    return {};
  }
};

export const loadPresetSnapshots = (presetId: string): TavernPresetSnapshot[] => {
  const store = readSnapshotStore();
  const list = store[presetId];
  return Array.isArray(list) ? list : [];
};

export const savePresetSnapshot = (
  preset: TavernJailbreakPreset,
  reason = '编辑前自动备份',
): TavernPresetSnapshot => {
  const snapshot: TavernPresetSnapshot = {
    snapshotId: `psnap_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
    presetId: preset.id,
    savedAt: Date.now(),
    reason: reason.slice(0, 60),
    preset: JSON.parse(JSON.stringify(preset)) as TavernJailbreakPreset,
  };
  const store = readSnapshotStore();
  const prev = Array.isArray(store[preset.id]) ? store[preset.id] : [];
  store[preset.id] = [snapshot, ...prev].slice(0, MAX_SNAPSHOTS_PER_PRESET);
  if (typeof localStorage !== 'undefined') {
    try {
      localStorage.setItem(TAVERN_PRESET_SNAPSHOTS_KEY, JSON.stringify(store));
    } catch {}
  }
  return snapshot;
};
