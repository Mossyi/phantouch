export const IMMERSIVE_PLAYER_FIELDS = {
  playerIdentity: { label: '身份', max: 100 },
  playerLocation: { label: '所在位置', max: 100 },
  playerOutfit: { label: '穿着', max: 120 },
  playerInventory: { label: '随身物品', max: 160 },
  playerCondition: { label: '身体状况', max: 120 },
  playerState: { label: '当前处境', max: 240 },
  playerFocus: { label: '收到的任务', max: 120 },
  playerProgress: { label: '已完成进度', max: 160 },
  playerObjective: { label: '已选目标', max: 120 },
} as const;

export type ImmersivePlayerField = keyof typeof IMMERSIVE_PLAYER_FIELDS;
export type ImmersivePlayerStatus = Partial<Record<ImmersivePlayerField, string>>;
export const IMMERSIVE_PLAYER_KEYS = Object.keys(IMMERSIVE_PLAYER_FIELDS) as ImmersivePlayerField[];

/** Keep legacy NPC fields separate. Only fields explicitly describing the player enter this object. */
export const readImmersivePlayerStatus = (record: Record<string, unknown> | null): ImmersivePlayerStatus => {
  const status: ImmersivePlayerStatus = {};
  for (const key of IMMERSIVE_PLAYER_KEYS) {
    const value = record?.[key];
    if (typeof value !== 'string') continue;
    const text = value.replace(/<script\b[^>]*>[\s\S]*?<\/script\s*>/gi, '')
      .replace(/<[^>]*>/g, '').replace(/javascript:/gi, '')
      .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '').replace(/\s+/g, ' ').trim();
    if (text) status[key] = text.slice(0, IMMERSIVE_PLAYER_FIELDS[key].max);
  }
  return status;
};
