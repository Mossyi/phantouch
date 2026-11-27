/**
 * ST Structured Inventory, Equipment & Multi-Currency Backpack Manager (Wave 22)
 *
 * 为角色扮演会话提供结构化背包物品、装备穿戴状态、多币种钱包与 @D2 注入，
 * 杜绝 AI 凭空捏造道具或遗忘关键任务物品/武器装备。
 */

export const TAVERN_INVENTORY_STORAGE_KEY = 'ycy_tavern_inventory_v1';

export type InventoryCategory = 'equipment' | 'consumable' | 'key_item' | 'misc';
export type InventoryRarity = 'common' | 'rare' | 'epic' | 'key';

export interface TavernInventoryItem {
  id: string;
  name: string;
  quantity: number;
  category: InventoryCategory;
  rarity: InventoryRarity;
  equipped?: boolean;
  description?: string;
}

export interface TavernInventoryState {
  enabled: boolean;
  currencyName: string;
  currencyAmount: number;
  items: TavernInventoryItem[];
  injectDepth: number;
  updatedAt: number;
}

export const INVENTORY_CATEGORY_LABELS: Record<InventoryCategory, string> = {
  equipment: '⚔️ 装备',
  consumable: '🧪 消耗品',
  key_item: '🗝️ 关键物',
  misc: '🎒 杂物',
};

export const INVENTORY_STARTER_KITS: Array<{
  id: string;
  label: string;
  currencyName: string;
  currencyAmount: number;
  items: Array<Omit<TavernInventoryItem, 'id'>>;
}> = [
  {
    id: 'fantasy_adventurer',
    label: '🗡️ 奇幻冒险行囊',
    currencyName: '金币',
    currencyAmount: 50,
    items: [
      { name: '精钢短剑', quantity: 1, category: 'equipment', rarity: 'rare', equipped: true, description: '锋利平衡的单手剑' },
      { name: '治疗药水', quantity: 2, category: 'consumable', rarity: 'common', description: '恢复中等伤势' },
      { name: '火折与干粮', quantity: 1, category: 'misc', rarity: 'common', description: '可供三日露营补给' },
    ],
  },
  {
    id: 'urban_detective',
    label: '🕵️ 都市侦探随身包',
    currencyName: '元',
    currencyAmount: 1200,
    items: [
      { name: '加密录音笔', quantity: 1, category: 'equipment', rarity: 'rare', equipped: true, description: '高灵敏度隐蔽拾音' },
      { name: '折叠多功能刀', quantity: 1, category: 'equipment', rarity: 'common', equipped: false },
      { name: '神秘门禁卡', quantity: 1, category: 'key_item', rarity: 'key', description: '印有褪色编号的磁卡' },
    ],
  },
  {
    id: 'modern_daily',
    label: '🎓 现代日常背包',
    currencyName: '元',
    currencyAmount: 360,
    items: [
      { name: '智能手机', quantity: 1, category: 'equipment', rarity: 'common', equipped: true, description: '电量 78%' },
      { name: '折叠雨伞', quantity: 1, category: 'misc', rarity: 'common' },
      { name: '薄荷糖盒', quantity: 1, category: 'consumable', rarity: 'common' },
    ],
  },
];

export const createDefaultInventoryState = (): TavernInventoryState => ({
  enabled: false,
  currencyName: '金币',
  currencyAmount: 0,
  items: [],
  injectDepth: 2,
  updatedAt: Date.now(),
});

export const applyInventoryStarterKit = (
  state: TavernInventoryState,
  kitId: string,
): TavernInventoryState => {
  const kit = INVENTORY_STARTER_KITS.find((k) => k.id === kitId);
  if (!kit) return state;
  const now = Date.now();
  return {
    ...state,
    enabled: true,
    currencyName: kit.currencyName,
    currencyAmount: kit.currencyAmount,
    items: kit.items.map((it, idx) => ({ ...it, id: `inv_${now}_${idx}` })),
    updatedAt: now,
  };
};

export const upsertInventoryItem = (
  state: TavernInventoryState,
  name: string,
  deltaQty = 1,
  category: InventoryCategory = 'misc',
  description = '',
  rarity: InventoryRarity = 'common',
): TavernInventoryState => {
  const cleanName = String(name || '').trim().slice(0, 40);
  if (!cleanName) return state;
  const existingIdx = state.items.findIndex((i) => i.name.toLowerCase() === cleanName.toLowerCase());
  const nextItems = [...state.items];
  if (existingIdx >= 0) {
    const cur = nextItems[existingIdx];
    const nextQty = cur.quantity + Math.round(deltaQty);
    if (nextQty <= 0) {
      nextItems.splice(existingIdx, 1);
    } else {
      nextItems[existingIdx] = {
        ...cur,
        quantity: nextQty,
        description: description.trim() || cur.description,
      };
    }
  } else if (deltaQty > 0) {
    nextItems.push({
      id: `inv_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      name: cleanName,
      quantity: Math.max(1, Math.round(deltaQty)),
      category,
      rarity,
      equipped: false,
      description: description.trim() || undefined,
    });
  }
  return {
    ...state,
    enabled: true,
    items: nextItems.slice(0, 60),
    updatedAt: Date.now(),
  };
};

export const adjustInventoryCurrency = (
  state: TavernInventoryState,
  delta: number,
): TavernInventoryState => {
  const safeDelta = Number.isFinite(delta) ? Math.round(delta) : 0;
  return {
    ...state,
    enabled: true,
    currencyAmount: Math.max(0, Math.round(state.currencyAmount) + safeDelta),
    updatedAt: Date.now(),
  };
};

export const toggleInventoryEquipped = (
  state: TavernInventoryState,
  itemId: string,
): TavernInventoryState => ({
  ...state,
  items: state.items.map((it) => (it.id === itemId ? { ...it, equipped: !it.equipped } : it)),
  updatedAt: Date.now(),
});

/**
 * 解析斜杠命令：
 * - `/inv add 治疗药水 2`
 * - `/inv use 治疗药水 1`
 * - `/inv gold +50` 或 `/inv money -20`
 */
export const applyInventoryCommandArg = (
  state: TavernInventoryState,
  rawArg: string,
): { next: TavernInventoryState; summary: string } | null => {
  const trimmed = String(rawArg || '').trim();
  if (!trimmed) return null;

  const goldMatch = trimmed.match(/^(?:gold|money|coin|币|钱)\s*([+-]?\d+)$/i);
  if (goldMatch) {
    const delta = Number(goldMatch[1]);
    const next = adjustInventoryCurrency(state, delta);
    return {
      next,
      summary: `💰 ${next.currencyName}${delta >= 0 ? ` +${delta}` : ` ${delta}`} → 当前余额 ${next.currencyAmount} ${next.currencyName}`,
    };
  }

  const addMatch = trimmed.match(/^(?:add|获得|新增)\s+(.+?)(?:\s+(\d+))?$/i);
  if (addMatch) {
    const itemName = addMatch[1].trim();
    const qty = addMatch[2] ? Math.max(1, Number(addMatch[2])) : 1;
    const next = upsertInventoryItem(state, itemName, qty, 'misc');
    return { next, summary: `🎒 收入行囊：${itemName} ×${qty}` };
  }

  const useMatch = trimmed.match(/^(?:use|remove|del|消耗|使用|丢弃)\s+(.+?)(?:\s+(\d+))?$/i);
  if (useMatch) {
    const itemName = useMatch[1].trim();
    const qty = useMatch[2] ? Math.max(1, Number(useMatch[2])) : 1;
    const next = upsertInventoryItem(state, itemName, -qty);
    return { next, summary: `🎒 已消耗/移除：${itemName} ×${qty}` };
  }

  return null;
};

export const buildInventoryPromptBlock = (state: TavernInventoryState): string => {
  if (!state.enabled) return '';
  if (state.items.length === 0 && state.currencyAmount <= 0) return '';
  const equipped = state.items.filter((i) => i.equipped);
  const keyItems = state.items.filter((i) => i.category === 'key_item');
  const others = state.items.filter((i) => !i.equipped && i.category !== 'key_item');

  const lines = [
    '[Character Inventory & Equipment]',
    `持有货币：${state.currencyAmount} ${state.currencyName || '金币'}`,
  ];
  if (equipped.length > 0) {
    lines.push(`已穿戴/手持装备：${equipped.map((i) => `${i.name}${i.quantity > 1 ? `×${i.quantity}` : ''}${i.description ? `(${i.description})` : ''}`).join('、')}`);
  }
  if (keyItems.length > 0) {
    lines.push(`关键任务/线索物品：${keyItems.map((i) => `${i.name}${i.quantity > 1 ? `×${i.quantity}` : ''}${i.description ? `(${i.description})` : ''}`).join('、')}`);
  }
  if (others.length > 0) {
    lines.push(`背包其余物品：${others.map((i) => `${i.name}×${i.quantity}`).join('、')}`);
  }
  lines.push('请严格以当前行囊物品为准，不得让玩家凭空使用背包中不存在的关键道具。');
  return lines.join('\n');
};

type InventoryStorageMap = Record<string, TavernInventoryState>;

const readAllInventories = (): InventoryStorageMap => {
  try {
    const raw = localStorage.getItem(TAVERN_INVENTORY_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
};

export const loadTavernInventory = (cardId: string): TavernInventoryState => {
  const all = readAllInventories();
  const saved = all[cardId];
  if (!saved || typeof saved !== 'object') return createDefaultInventoryState();
  return {
    ...createDefaultInventoryState(),
    ...saved,
    items: Array.isArray(saved.items) ? saved.items : [],
    injectDepth: Number.isFinite(saved.injectDepth) ? Math.max(0, Math.min(12, Math.round(saved.injectDepth))) : 2,
  };
};

export const saveTavernInventory = (cardId: string, state: TavernInventoryState): TavernInventoryState => {
  const next: TavernInventoryState = { ...state, updatedAt: Date.now() };
  try {
    const all = readAllInventories();
    all[cardId] = next;
    localStorage.setItem(TAVERN_INVENTORY_STORAGE_KEY, JSON.stringify(all));
  } catch {
    // ignore
  }
  return next;
};
