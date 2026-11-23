import {
  getTavernMemoryPendingMessages,
  normalizeTavernMemoryState,
  type TavernMemoryMessage,
} from './tavernMemory';
import { composeImmersiveEnvelope, immersiveBodyText, rescueImmersiveReply, rescueTruncatedImmersiveJson, splitImmersiveReply } from './immersiveEnvelope';
import { buildImmersiveGroupPrompt, type ImmersiveGroupSettings } from './immersiveGroupSettings';
import { IMMERSIVE_PLAYER_KEYS, readImmersivePlayerStatus, type ImmersivePlayerStatus } from './immersivePlayerStatus';

export { IMMERSIVE_START, IMMERSIVE_END } from './immersiveEnvelope';
import { IMMERSIVE_START, IMMERSIVE_END } from './immersiveEnvelope';

export interface ImmersiveStatus {
  time: string;
  place: string;
  outfit: string;
  mood: string;
  inner: string;
  date?: string;
  weekday?: string;
  season?: string;
  clock?: string;
  affection?: number | null;
  desire?: number | null;
  physical?: string;
  playerState?: string;
}

export interface ImmersiveGroupLine {
  name: string;
  line: string;
}

export interface ImmersiveStoryView {
  body: string;
  status: ImmersiveStatus;
  playerStatus: ImmersivePlayerStatus;
  group: ImmersiveGroupLine[];
  sketch: string;
  moves: string[];
  structured: boolean;
  groupTitle?: string;
  groupTime?: string;
}

export interface ImmersiveCastContext {
  protagonist: string;
  playerName: string;
  cardText: string;
  groupSettings?: ImmersiveGroupSettings | null;
  /** Saved replies retain their historical cast even after settings change. */
  stored?: boolean;
}

export interface ImmersiveMemoryFacts {
  enabled: boolean;
  pinned: string;
  summary: string;
  summaryInjected: boolean;
  staleSummary: string;
  unplaced: string;
  pendingCount: number;
  autoEvery: number;
  autoOn: boolean;
  pendingPreview: string;
  pendingReplies: number;
}

const EMPTY_STATUS: ImmersiveStatus = { time: '', place: '', outfit: '', mood: '', inner: '' };
const IMMERSIVE_REPLY_SCHEMA = JSON.stringify({
  date: '', weekday: '', season: '', clock: '', time: '', place: '',
  ...Object.fromEntries(IMMERSIVE_PLAYER_KEYS.map(key => [key, ''])),
  groupTitle: '', groupTime: '', group: [], sketch: '', moves: [],
});
const PLAYER_STATUS_RULE = 'player 开头的字段只记录玩家本人在虚构故事中的状态。角色的好感、欲望、穿着、心理和生理信息只在正文叙述，不能写到玩家状态栏。未知留空，不猜测玩家心理、意愿或已经完成的动作。';

/** 排版附注。它不能改人设、世界书、安全规则，也不能变成硬件动作。 */
export const buildImmersiveStoryPrompt = (protagonist: string, groupSettings?: ImmersiveGroupSettings | null): string => [
  '【沉浸剧情展示格式】',
  '这只是聊天界面的附加排版，优先级低于角色卡、世界书、玩家当前消息和安全规则。不得改写人设、称呼或文风，不得替玩家决定台词或行动，不得声称执行了任何真实设备、强度、急停或授权。',
  `先用当前角色「${protagonist || '角色'}」的口吻写完可读正文。旁白和引号里的对白可以同时出现。`,
  '正文只依据角色卡、玩家发言及已发生的正文剧情推进。标记块里的状态、群聊、小剧场和选项是独立展示信息，不得反过来推动、改写或补完正文。',
  '正文结束后另起一行，只追加一个标记块，正文里不要出现标记：',
  IMMERSIVE_START,
  IMMERSIVE_REPLY_SCHEMA,
  IMMERSIVE_END,
  'date、weekday、season、clock 是故事中的日期、星期、季节和时钟，优先沿用既有剧情时间；没有依据就留空，不要用现实日期代替。time 可补充“暴雨将至”等剧情时间描述。',
  PLAYER_STATUS_RULE,
  'place 是本轮场景地点；playerIdentity、playerLocation、playerOutfit、playerInventory、playerCondition、playerState 分别是玩家身份、位置、穿着、随身物品、身体状况和处境。延续仍有效的已知事实。',
  'playerFocus 写玩家已收到的任务；playerProgress 只写玩家确实做过的事；playerObjective 只写玩家亲自选过或确认过的目标和范围。提议和未答应的条件不记作已选目标。',
  groupSettings ? buildImmersiveGroupPrompt(groupSettings) : 'group 可由主角和当前角色卡正文中已出现的配角交替发言，每项是 {"name":"","line":""}。最多 12 条，不替玩家说话，不新造人物。没有配角时可以留空。',
  'groupTitle 是本轮群聊名称，groupTime 是故事中的群聊时间。sketch 是可选的场外小剧场，可用换行区分旁白和多位已设定角色的对白，不能当成玩家已发生的行动。',
  'moves 最多 3 条，写成玩家可以自己修改的下一步，使用玩家第一人称。这只是建议，不会自动发送。',
  'JSON 字符串内如需换行请写 \\n，不要输出 HTML、脚本、图片或 Markdown 代码块包裹。',
].filter(Boolean).join('\n');

/**
 * 放置在请求尾部的简短沉浸排版锚点：
 * 防止长对话历史或自定义预设 / @D0 指令冲淡顶部系统提示中的 <<<YCY_IMMERSIVE>>> 格式要求。
 */
export const buildImmersiveTailReminder = (
  protagonist: string,
  groupSettings?: ImmersiveGroupSettings | null,
): string => {
  const groupHint = groupSettings && !groupSettings.enabled
    ? '本轮剧情群聊已关闭，group 留空数组 []。'
    : '';
  return [
    '【沉浸剧情排版提醒】',
    `先用「${protagonist || '角色'}」的口吻写完正文，另起一行追加且仅追加一个合法 JSON 标记块。勿加代码围栏。`,
    `${IMMERSIVE_START}\n${IMMERSIVE_REPLY_SCHEMA}\n${IMMERSIVE_END}`,
    PLAYER_STATUS_RULE,
    groupHint,
    '这只是聊天界面的附加排版格式，不改变角色人设、剧情走向与安全边界。',
  ].filter(Boolean).join('\n');
};

export const immersiveCardText = (card: {
  name?: string;
  description?: string;
  personality?: string;
  scenario?: string;
  introduction?: string;
  detailedDescription?: string;
  systemPromptAddon?: string;
}): string => [
  card.description,
  card.personality,
  card.scenario,
  card.introduction,
  card.detailedDescription,
  card.systemPromptAddon,
].filter((part) => typeof part === 'string' && part.trim()).join('\n');

const plain = (value: unknown, max: number): string => {
  if (typeof value !== 'string') return '';
  return value
    .replace(/<script\b[^>]*>[\s\S]*?<\/script\s*>/gi, '')
    .replace(/<[^>]*>/g, '')
    .replace(/javascript:/gi, '')
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, max);
};

export const immersiveStreamingText = (raw: string): string => {
  if (typeof raw !== 'string' || !raw) return '';
  return immersiveBodyText(raw).trimEnd();
};

const allowedName = (name: string, context: ImmersiveCastContext): boolean => {
  const protagonist = context.protagonist.trim();
  const protagonistShort = protagonist.split(/\s*[·・|｜\-—(（]\s*/)[0]?.trim() || '';
  const player = context.playerName.trim();
  if (!name || name.length > 32) return false;
  if (context.stored) return true;
  if (name === player) return false;
  if (context.groupSettings) {
    return context.groupSettings.enabled && context.groupSettings.members.some(member => member.enabled && member.name === name);
  }
  return name === protagonist
    || (protagonistShort.length >= 1 && name === protagonistShort)
    || (name.length >= 2 && context.cardText.includes(name));
};

const storyScore = (value: unknown): number | null => {
  let num: number;
  if (typeof value === 'number') {
    num = value;
  } else if (typeof value === 'string') {
    const trimmed = value.trim();
    const match = trimmed.match(/^(-?\d+(?:\.\d+)?)\s*(?:%|\/\s*100)?$/);
    if (!match) return null;
    num = Number(match[1]);
  } else {
    return null;
  }
  return Number.isFinite(num)
    ? Math.round(Math.max(0, Math.min(100, num)) * 100) / 100
    : null;
};

const readView = (record: Record<string, unknown>, context: ImmersiveCastContext, prose: string): ImmersiveStoryView => {
  const embeddedBody = plain(record.body, 8_000);
  const status = {
    time: plain(record.time, 80),
    place: plain(record.place, 80),
    outfit: plain(record.outfit, 120),
    mood: plain(record.mood, 80),
    inner: plain(record.inner, 180),
    date: plain(record.date, 60), weekday: plain(record.weekday, 20), season: plain(record.season, 40), clock: plain(record.clock, 24),
    affection: storyScore(record.affection), desire: storyScore(record.desire !== undefined ? record.desire : record.lust),
    physical: plain(record.physical, 240), playerState: plain(record.playerState, 240),
  };
  const group: ImmersiveGroupLine[] = [];
  if (Array.isArray(record.group)) {
    for (const item of record.group) {
      if (!item || typeof item !== 'object' || Array.isArray(item)) continue;
      const entry = item as Record<string, unknown>;
      const name = plain(entry.name ?? entry.speaker ?? entry.role, 32);
      const line = plain(entry.line ?? entry.text ?? entry.content ?? entry.message, 300);
      if (!line || !allowedName(name, context) || group.some((existing) => existing.name === name && existing.line === line)) continue;
      group.push({ name, line });
      if (group.length >= (context.stored ? 24 : context.groupSettings?.maxLines ?? 12)) break;
    }
  }
  const moves: string[] = [];
  if (Array.isArray(record.moves)) {
    for (const item of record.moves) {
      const rawMove = typeof item === 'string'
        ? item
        : (item && typeof item === 'object' && !Array.isArray(item)
          ? (item as Record<string, unknown>).text
            ?? (item as Record<string, unknown>).move
            ?? (item as Record<string, unknown>).label
            ?? (item as Record<string, unknown>).action
          : '');
      const move = plain(rawMove, 160);
      if (move.length < 2 || moves.includes(move)) continue;
      moves.push(move);
      if (moves.length >= 3) break;
    }
  }
  return {
    body: prose || embeddedBody,
    status,
    playerStatus: readImmersivePlayerStatus(record),
    group,
    sketch: typeof record.sketch === 'string' ? record.sketch.split(/\r?\n/).map(line => plain(line, 300)).filter(Boolean).slice(0, 12).join('\n').slice(0, 1_800) : '',
    moves,
    structured: true,
    groupTitle: (!context.stored && context.groupSettings?.name) || plain(record.groupTitle, 60) || `${context.protagonist}的群聊`,
    groupTime: plain(record.groupTime, 80),
  };
};

export const parseImmersiveStory = (raw: string, context: ImmersiveCastContext): ImmersiveStoryView => {
  const text = typeof raw === 'string' ? raw : '';
  const { body: prose, record } = splitImmersiveReply(text);
  if (!record) {
    return { body: prose, status: { ...EMPTY_STATUS }, playerStatus: {}, group: [], sketch: '', moves: [], structured: false };
  }
  const status = record.status && typeof record.status === 'object' && !Array.isArray(record.status) ? record.status : {};
  return readView({ ...record, ...status }, context, prose);
};

export const composeStoredImmersiveReply = (body: string, view: ImmersiveStoryView): string => {
  const payload = {
    ...view.status,
    ...view.playerStatus,
    group: view.group,
    sketch: view.sketch,
    moves: view.moves,
    groupTitle: view.groupTitle,
    groupTime: view.groupTime,
  };
  return composeImmersiveEnvelope(body, payload);
};

/** 入库前把成功解析的结果收成我们自己的标记；坏结构只留正文。 */
export const finalizeImmersiveReply = (raw: string, context: ImmersiveCastContext): string => {
  const rescued = rescueImmersiveReply(raw);
  const view = parseImmersiveStory(rescued, context);
  if (!view.structured) return view.body;
  return composeStoredImmersiveReply(view.body, view);
};

/**
 * 沉浸模式保底封包器（用于沉浸模式开启的实发对话回合）：
 * 1. 若模型正常输出了结构化标记块，直接沿用 `finalizeImmersiveReply` 结果；
 * 2. 若模型因自由输入或截断漏写/写断了 `<<<YCY_IMMERSIVE>>>` 块，先尝试抢救截断字段，
 *    并承接上一轮连续的场景信息和玩家身份/衣着/物品，保留旧档可读性，不伪造新任务进度，
 *    确保沉浸模式 UI 始终保持稳定，不会突然退回普通聊天泡泡。
 */
export const ensureImmersiveReplyEnvelope = (
  raw: string,
  context: ImmersiveCastContext,
  previousImmersiveContent?: string,
): string => {
  const finalized = finalizeImmersiveReply(raw, context);
  const parsedFinal = parseImmersiveStory(finalized, { ...context, stored: true });
  if (parsedFinal.structured) return finalized;

  const truncated = rescueTruncatedImmersiveJson(raw);
  const cleanBody = (truncated?.body || parsedFinal.body || immersiveBodyText(raw) || raw).trim();
  if (!cleanBody) return finalized;

  const prevView = previousImmersiveContent
    ? parseImmersiveStory(previousImmersiveContent, { ...context, stored: true })
    : null;
  const prevStatus = prevView?.structured ? prevView.status : null;
  const previousPlayer = prevView?.playerStatus;

  const mergedRecord: Record<string, unknown> = {
    date: prevStatus?.date || '',
    weekday: prevStatus?.weekday || '',
    season: prevStatus?.season || '',
    clock: prevStatus?.clock || '',
    time: prevStatus?.time || '',
    place: prevStatus?.place || '',
    outfit: prevStatus?.outfit || '',
    mood: '',
    inner: '',
    physical: '',
    playerState: '',
    affection: prevStatus?.affection ?? null,
    desire: prevStatus?.desire ?? null,
    groupTitle: context.groupSettings?.name || prevView?.groupTitle || `${context.protagonist}的群聊`,
    groupTime: '',
    group: [],
    sketch: '',
    moves: [],
    playerIdentity: previousPlayer?.playerIdentity,
    playerOutfit: previousPlayer?.playerOutfit,
    playerInventory: previousPlayer?.playerInventory,
    ...(truncated?.record || {}),
  };

  const normalizedView = readView(mergedRecord, context, cleanBody);
  return composeStoredImmersiveReply(cleanBody, normalizedView);
};

export const readImmersiveMemoryFacts = (
  messages: TavernMemoryMessage[],
  memory: unknown,
): ImmersiveMemoryFacts => {
  const state = normalizeTavernMemoryState(memory);
  const pending = getTavernMemoryPendingMessages(messages, state);
  const pendingCount = pending.length;
  const summaryInjected = state.enabled !== false && state.summaryValid !== false && Boolean(state.summary);
  return {
    enabled: state.enabled !== false,
    pinned: state.pinnedMemory,
    summary: summaryInjected ? state.summary : '',
    summaryInjected,
    staleSummary: state.summaryValid === false ? state.staleSummary || state.summary : '',
    unplaced: state.unplacedSummary || '',
    pendingCount,
    autoEvery: state.autoEveryMessages,
    autoOn: state.autoSummarize === true,
    pendingPreview: pending.slice(-4).map(message => `${message.role === 'user' ? '玩家' : '角色'}：${immersiveBodyText(message.content).trim().slice(0, 140)}`).join('\n'),
    pendingReplies: pending.filter(message => message.role === 'assistant').length,
  };
};

export const storySegments = (body: string): Array<{ kind: 'narration' | 'dialogue'; text: string }> => {
  const text = body || '';
  const segments: Array<{ kind: 'narration' | 'dialogue'; text: string }> = [];
  const pattern = /「[^」]*」|“[^”]*”/g;
  let cursor = 0;
  for (const match of text.matchAll(pattern)) {
    const index = match.index ?? 0;
    if (index > cursor) segments.push({ kind: 'narration', text: text.slice(cursor, index) });
    segments.push({ kind: 'dialogue', text: match[0] });
    cursor = index + match[0].length;
  }
  if (cursor < text.length) segments.push({ kind: 'narration', text: text.slice(cursor) });
  return segments.filter((segment) => segment.text.length > 0);
};
