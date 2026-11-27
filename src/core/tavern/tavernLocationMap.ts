/**
 * ST World Map & Spatial Location Graph (Wave 23)
 *
 * 结构化多地点空间拓扑与快速移动引擎：
 * 维护当前所在地点、相邻连通区域、场所氛围与在场人物，按 @D2 注入地理上下文，
 * 杜绝长剧情中房间结构错乱或瞬间空间穿帮。
 */

export const TAVERN_LOCATION_MAP_STORAGE_KEY = 'ycy_tavern_location_map_v1';

export interface TavernMapLocationNode {
  id: string;
  name: string;
  region?: string;
  atmosphere?: string;
  npcsPresent?: string;
  connectedIds: string[];
  visitedCount: number;
}

export interface TavernLocationMapState {
  enabled: boolean;
  worldName: string;
  currentLocationId: string;
  locations: TavernMapLocationNode[];
  travelLog: Array<{ from: string; to: string; timestamp: number }>;
  injectDepth: number;
  updatedAt: number;
}

export const BUILT_IN_LOCATION_MAPS: Array<{
  id: string;
  label: string;
  worldName: string;
  locations: Array<Omit<TavernMapLocationNode, 'visitedCount'>>;
}> = [
  {
    id: 'twilight_manor',
    label: '🏰 暮光庄园平面图',
    worldName: '暮光庄园',
    locations: [
      { id: 'foyer', name: '主门厅', region: '一层', atmosphere: '高挑穹顶与吊灯微光，大理石地面回响脚步声', connectedIds: ['library', 'dining', 'garden'] },
      { id: 'library', name: '藏书室', region: '一层西翼', atmosphere: '旧羊皮纸与雪松木香，壁炉余烬暗红', connectedIds: ['foyer', 'secret_study'] },
      { id: 'dining', name: '宴会餐厅', region: '一层东翼', atmosphere: '长餐桌银器齐整，高窗外雨丝斜落', connectedIds: ['foyer', 'garden'] },
      { id: 'garden', name: '温室玫瑰园', region: '外庭', atmosphere: '潮湿泥土与夜来香气息，玻璃顶凝着水珠', connectedIds: ['foyer', 'dining'] },
      { id: 'secret_study', name: '顶楼暗阁书房', region: '二层密室', atmosphere: '尘封钟表与散落手稿，仅有一扇窄窗', connectedIds: ['library'] },
    ],
  },
  {
    id: 'cyber_district',
    label: '🌃 赛博霓虹街区',
    worldName: '新港第九区',
    locations: [
      { id: 'alley', name: '霓虹夜市巷', region: '下城区', atmosphere: '全息广告闪烁，酸雨蒸汽与拉面摊热气交织', connectedIds: ['clinic', 'bar', 'station'] },
      { id: 'clinic', name: '地下义体诊所', region: '下城区', atmosphere: '冷白无影灯与消毒水味，墙面挂满神经线束', connectedIds: ['alley'] },
      { id: 'bar', name: '「余烬」爵士酒吧', region: '中层夹道', atmosphere: '低沉萨克斯与琥珀色光晕，鱼龙混杂的情报据点', connectedIds: ['alley', 'station'] },
      { id: 'station', name: '磁浮高架站台', region: '交通枢纽', atmosphere: '呼啸强风与远处摩天楼巨幕投影', connectedIds: ['alley', 'bar'] },
    ],
  },
  {
    id: 'sakura_academy',
    label: '🏫 樱华学园区域图',
    worldName: '私立樱华学园',
    locations: [
      { id: 'classroom', name: '二年B班教室', region: '教学楼三层', atmosphere: '午后斜阳洒在课桌上，粉笔灰在光束中浮沉', connectedIds: ['rooftop', 'courtyard', 'clubroom'] },
      { id: 'rooftop', name: '天台水塔旁', region: '教学楼顶', atmosphere: '铁丝网外微风拂面，视野开阔安静', connectedIds: ['classroom'] },
      { id: 'clubroom', name: '旧校舍活动室', region: '旧馆二层', atmosphere: '堆满社团旧物与茶具，远离人声', connectedIds: ['classroom', 'courtyard'] },
      { id: 'courtyard', name: '中庭樱花道', region: '校内中心', atmosphere: '落樱纷飞，石凳旁传来远处社团哨声', connectedIds: ['classroom', 'clubroom'] },
    ],
  },
];

export const createDefaultLocationMapState = (): TavernLocationMapState => ({
  enabled: false,
  worldName: '故事地图',
  currentLocationId: '',
  locations: [],
  travelLog: [],
  injectDepth: 2,
  updatedAt: Date.now(),
});

export const applyLocationMapPreset = (
  state: TavernLocationMapState,
  presetId: string,
): TavernLocationMapState => {
  const preset = BUILT_IN_LOCATION_MAPS.find((p) => p.id === presetId);
  if (!preset) return state;
  return {
    ...state,
    enabled: true,
    worldName: preset.worldName,
    currentLocationId: preset.locations[0]?.id || '',
    locations: preset.locations.map((loc, idx) => ({
      ...loc,
      connectedIds: [...loc.connectedIds],
      visitedCount: idx === 0 ? 1 : 0,
    })),
    travelLog: [],
    updatedAt: Date.now(),
  };
};

export const addMapLocationNode = (
  state: TavernLocationMapState,
  name: string,
  region = '',
  atmosphere = '',
  connectToCurrent = true,
): TavernLocationMapState => {
  const clean = String(name || '').trim().slice(0, 32);
  if (!clean) return state;
  const newId = `loc_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
  const curId = state.currentLocationId;
  const connectedIds = connectToCurrent && curId ? [curId] : [];
  const nextLocations = state.locations.map((loc) => (
    connectToCurrent && loc.id === curId && !loc.connectedIds.includes(newId)
      ? { ...loc, connectedIds: [...loc.connectedIds, newId] }
      : loc
  ));
  nextLocations.push({
    id: newId,
    name: clean,
    region: region.trim().slice(0, 24) || undefined,
    atmosphere: atmosphere.trim().slice(0, 120) || undefined,
    connectedIds,
    visitedCount: curId ? 0 : 1,
  });
  return {
    ...state,
    enabled: true,
    currentLocationId: curId || newId,
    locations: nextLocations.slice(0, 40),
    updatedAt: Date.now(),
  };
};

export const travelToLocationById = (
  state: TavernLocationMapState,
  targetId: string,
): { next: TavernLocationMapState; movedTo?: TavernMapLocationNode } => {
  const target = state.locations.find((l) => l.id === targetId);
  if (!target) return { next: state };
  const fromNode = state.locations.find((l) => l.id === state.currentLocationId);
  const nextLocations = state.locations.map((l) => (
    l.id === targetId ? { ...l, visitedCount: (l.visitedCount || 0) + 1 } : l
  ));
  const nextLog = fromNode && fromNode.id !== target.id
    ? [{ from: fromNode.name, to: target.name, timestamp: Date.now() }, ...state.travelLog].slice(0, 20)
    : state.travelLog;
  return {
    next: {
      ...state,
      enabled: true,
      currentLocationId: target.id,
      locations: nextLocations,
      travelLog: nextLog,
      updatedAt: Date.now(),
    },
    movedTo: target,
  };
};

export const travelToLocationByQuery = (
  state: TavernLocationMapState,
  query: string,
): { next: TavernLocationMapState; summary: string } | null => {
  const q = String(query || '').trim().toLowerCase();
  if (!q || state.locations.length === 0) return null;
  const matched = state.locations.find((l) => l.name.toLowerCase() === q)
    || state.locations.find((l) => l.name.toLowerCase().includes(q) || (l.region || '').toLowerCase().includes(q));
  if (!matched) return null;
  const { next } = travelToLocationById(state, matched.id);
  return {
    next,
    summary: `🗺️ 已移动至【${matched.name}】${matched.region ? `（${matched.region}）` : ''}`,
  };
};

export const buildLocationMapPromptBlock = (state: TavernLocationMapState): string => {
  if (!state.enabled || state.locations.length === 0) return '';
  const cur = state.locations.find((l) => l.id === state.currentLocationId) || state.locations[0];
  if (!cur) return '';
  const adjacent = cur.connectedIds
    .map((id) => state.locations.find((l) => l.id === id))
    .filter((x): x is TavernMapLocationNode => Boolean(x));

  const lines = [
    `[Spatial Location & Nearby Map — ${state.worldName || '世界地图'}]`,
    `当前所在地点：${cur.name}${cur.region ? `（${cur.region}）` : ''}`,
  ];
  if (cur.atmosphere) lines.push(`环境特征：${cur.atmosphere}`);
  if (cur.npcsPresent) lines.push(`在场人物：${cur.npcsPresent}`);
  if (adjacent.length > 0) {
    lines.push(`直接连通出口/邻近地点：${adjacent.map((a) => `${a.name}${a.region ? `(${a.region})` : ''}`).join('、')}`);
  }
  lines.push('请严格遵循当前空间的物理布局与出口连通关系，未经过移动描写不得凭空瞬移至其他地点。');
  return lines.join('\n');
};

type MapStorageMap = Record<string, TavernLocationMapState>;

const readAllMaps = (): MapStorageMap => {
  try {
    const raw = localStorage.getItem(TAVERN_LOCATION_MAP_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
};

export const loadTavernLocationMap = (cardId: string): TavernLocationMapState => {
  const all = readAllMaps();
  const saved = all[cardId];
  if (!saved || typeof saved !== 'object') return createDefaultLocationMapState();
  return {
    ...createDefaultLocationMapState(),
    ...saved,
    locations: Array.isArray(saved.locations) ? saved.locations : [],
    travelLog: Array.isArray(saved.travelLog) ? saved.travelLog : [],
  };
};

export const saveTavernLocationMap = (cardId: string, state: TavernLocationMapState): TavernLocationMapState => {
  const next: TavernLocationMapState = { ...state, updatedAt: Date.now() };
  try {
    const all = readAllMaps();
    all[cardId] = next;
    localStorage.setItem(TAVERN_LOCATION_MAP_STORAGE_KEY, JSON.stringify(all));
  } catch {
    // ignore
  }
  return next;
};
