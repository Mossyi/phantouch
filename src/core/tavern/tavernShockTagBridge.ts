/**
 * 无 Function Calling 模型的 `<shock>JSON</shock>` 硬件联动兜底桥接
 * （灵感源自 shock-tavern-bridge，严格复用役次元本地安全层与时长封顶策略）
 *
 * 适用场景：
 * - Anthropic / Gemini / Kobold / Text Completion / DZMM 原生通道
 * - DeepSeek R1 / 第三方中转站等忽略 OpenAI `tools` 参数的模型
 *
 * 安全约束：
 * 1. 仅在角色卡开启 `hardwareEnchanted` 且非沉浸剧情模式下生效；
 * 2. 严格白名单工具与数值边界，单回合最多执行 2 条指令；
 * 3. 所有输出类动作强制有界时长（自动归零/自动停机），禁止无限持续刺激；
 * 4. 遇到 `emergency_stop` 立即中断并跳过后续任何指令；
 * 5. 若同回合已触发原生 OpenAI Function Calling 硬件工具，则仅剥离标签、绝不重复执行。
 */

export type ShockTagToolName =
  | 'set_ems_strength'
  | 'send_ems_wave'
  | 'set_toy_motor'
  | 'toy_pattern'
  | 'toy_turbo'
  | 'toy_edge'
  | 'enema_fill'
  | 'enema_drain'
  | 'enema_pattern'
  | 'emergency_stop';

export interface ParsedShockTagCommand {
  tool: ShockTagToolName;
  args: Record<string, unknown>;
  rawJson: string;
}

export interface ShockTagDeviceStateSnapshot {
  ems?: {
    connected?: boolean;
    isConnected?: boolean;
    strengthA?: number;
    strengthB?: number;
    maxStrength?: number;
  };
  toy?: {
    connected?: boolean;
    isConnected?: boolean;
    motorA?: number;
    motorB?: number;
    motorC?: number;
  };
  enema?: object | null;
}

import { scaleAiHardwareIntensity } from './tavernHardwareDispatch';

export interface ShockTagDeviceExecutor {
  setEmsStrength(channel: 'A' | 'B' | 'AB', strength: number, durationSec?: number): Promise<string>;
  sendEmsWave(channel: 'A' | 'B' | 'AB', waveName: string, durationSec: number): Promise<string>;
  setToyMotor(motorA: number, motorB: number, motorC: number): Promise<string>;
  setTimedToyMotor?(motorA: number, motorB: number, motorC: number, duration: number): Promise<string>;
  scheduleOutputStop(channel: 'toy' | 'ems' | 'enema', durationSec: number): void;
  playToyPattern(patternName: string, durationSec: number): Promise<string>;
  triggerTurbo(durationSec: number): Promise<string>;
  enemaFill(durationSec: number): Promise<string>;
  enemaDrain(durationSec: number): Promise<string>;
  playEnemaPattern(patternName: string, durationSec?: number): Promise<string>;
  emergencyStop(fromAi?: boolean): Promise<string>;
  emergencyStopDetailed?(fromAi?: boolean): Promise<{ ok: boolean; summary: string }>;
}

export interface ShockTagExecutionLog {
  name: ShockTagToolName;
  source: 'builtin';
  args: Record<string, unknown>;
  success: boolean;
  summary: string;
  timestamp: number;
}

export const isShockHardwareToolName = (name: unknown): name is ShockTagToolName => (
  typeof name === 'string' && ALLOWED_SHOCK_TOOLS.has(name as ShockTagToolName)
);

/**
 * 格式化硬件联动动作胶囊徽章文案（用于消息气泡内的彩色 Shock Badges 与顶部回执 Toast）。
 */
export const formatShockBadgeLabel = (tool: string, rawArgs?: Record<string, unknown> | null): string => {
  const args = rawArgs && typeof rawArgs === 'object' ? rawArgs : {};
  switch (tool) {
    case 'set_ems_strength':
      return `⚡ 电击 ${String(args.channel || 'AB').toUpperCase()} · 强度 ${Number(args.strength ?? 0)}${args.duration_sec ? ` · ${args.duration_sec}s` : ''}`;
    case 'send_ems_wave':
      return `🌊 波形 ${String(args.channel || 'AB').toUpperCase()} · ${String(args.wave_name || 'breathe')}${args.duration_sec ? ` · ${args.duration_sec}s` : ''}`;
    case 'set_toy_motor':
      return `📳 马达 A:${Number(args.motor_a ?? 0)} B:${Number(args.motor_b ?? 0)} C:${Number(args.motor_c ?? 0)}${args.duration_sec ? ` · ${args.duration_sec}s` : ''}`;
    case 'toy_pattern':
      return `📳 玩具模式 · ${String(args.pattern_name || 'gentle')}${args.duration_sec ? ` · ${args.duration_sec}s` : ''}`;
    case 'toy_turbo':
      return `🔥 玩具暴走 · ${Number(args.duration_sec ?? 5)}s`;
    case 'toy_edge':
      return `🎯 边缘控射 · ${Number(args.rounds ?? 3)}轮`;
    case 'enema_fill':
      return `💧 灌肠注水 · ${Number(args.duration_sec ?? 10)}s`;
    case 'enema_drain':
      return `💨 灌肠排空 · ${Number(args.duration_sec ?? 10)}s`;
    case 'enema_pattern':
      return `💧 灌肠流程 · ${String(args.pattern_name || 'pre_fill')}`;
    case 'emergency_stop':
      return '🛑 安全急停';
    case 'get_device_status':
      return '📡 设备状态查询';
    default:
      return `⚡ ${tool}`;
  }
};

/**
 * 解析硬件斜杠命令参数（兼容 key=value 与简写位置参数）：
 * - `/ems AB 25 6` 或 `/ems channel=AB strength=25 duration=6`
 * - `/wave tide 8` 或 `/wave channel=AB name=electric_sting duration=6`
 * - `/toy a=10 b=6` / `/toy pattern=edging_tease duration=25` / `/toy turbo=5` / `/toy edge=3`
 * - `/enema fill 8` / `/enema action=drain duration=10` / `/enema action=pattern name=wave_cycle`
 * - `/shock-stop` / `/shock-status`
 */
export const parseShockSlashInvocation = (
  cmd: string,
  rawArg: string,
): { tool: ShockTagToolName | 'get_device_status'; args: Record<string, unknown> } | null => {
  const name = String(cmd || '').toLowerCase().trim();
  const text = String(rawArg || '').trim();
  const named: Record<string, string> = {};
  const positional: string[] = [];
  for (const token of text.match(/(?:[^\s"']+|"[^"]*"|'[^']*')+/g) || []) {
    const eq = token.indexOf('=');
    if (eq > 0) {
      const k = token.slice(0, eq).toLowerCase();
      const v = token.slice(eq + 1).replace(/^["']|["']$/g, '');
      named[k] = v;
    } else {
      positional.push(token.replace(/^["']|["']$/g, ''));
    }
  }

  const checked = (tool: ShockTagToolName, args: Record<string, unknown>) =>
    isValidShockArgs(tool, args) ? { tool, args: normalizeCommandArgs(tool, args) } : null;

  if (name === 'shock-stop') {
    return { tool: 'emergency_stop', args: {} };
  }
  if (name === 'shock-status') {
    return { tool: 'get_device_status', args: {} };
  }
  if (name === 'ems') {
    let channel = named.channel ?? named.ch;
    let strength = named.strength ?? named.s;
    let duration = named.duration ?? named.duration_sec ?? named.d;
    if (!channel && positional.length >= 2 && /^(?:a|b|ab)$/i.test(positional[0])) {
      channel = positional[0];
      strength = strength ?? positional[1];
      duration = duration ?? positional[2];
    } else if (strength === undefined && positional.length >= 1) {
      strength = positional[0];
      duration = duration ?? positional[1];
    }
    return checked('set_ems_strength', {
        channel: channel ?? 'AB',
        strength: strength ?? 0,
        duration_sec: duration ?? 5,
      });
  }
  if (name === 'wave') {
    let channel: string | undefined = named.channel ?? named.ch;
    let waveName: string | undefined = named.name ?? named.wave ?? named.wave_name;
    let duration: string | undefined = named.duration ?? named.duration_sec ?? named.d;
    const pos = [...positional];
    if (!channel && pos.length >= 2 && /^(?:a|b|ab)$/i.test(pos[0])) {
      channel = pos.shift();
    }
    if (!waveName && pos.length >= 1) waveName = pos.shift();
    if (!duration && pos.length >= 1) duration = pos.shift();
    return checked('send_ems_wave', {
        channel: channel ?? 'AB',
        wave_name: waveName || 'breathe',
        duration_sec: duration ?? 6,
      });
  }
  if (name === 'toy') {
    if (named.turbo !== undefined || positional[0]?.toLowerCase() === 'turbo') {
      const dur = named.turbo ?? named.duration ?? positional[1] ?? 5;
      return checked('toy_turbo', { duration_sec: dur });
    }
    if (named.edge !== undefined || positional[0]?.toLowerCase() === 'edge') {
      const rounds = named.edge ?? positional[1] ?? 3;
      return checked('toy_edge', { rounds });
    }
    if (named.pattern !== undefined || positional[0]?.toLowerCase() === 'pattern') {
      const patternName = named.pattern ?? positional[1] ?? 'gentle';
      const dur = named.duration ?? named.duration_sec ?? positional[2] ?? 30;
      return checked('toy_pattern', { pattern_name: patternName, duration_sec: dur });
    }
    return checked('set_toy_motor', {
        motor_a: named.a ?? named.motor_a ?? positional[0] ?? 0,
        motor_b: named.b ?? named.motor_b ?? positional[1] ?? 0,
        motor_c: named.c ?? named.motor_c ?? positional[2] ?? 0,
        duration_sec: named.duration ?? named.duration_sec ?? 30,
      });
  }
  if (name === 'enema') {
    const action = (named.action || positional[0] || '').toLowerCase();
    if (!action) return null;
    if (action === 'stop' || action === 'off') {
      return { tool: 'emergency_stop', args: {} };
    }
    if (action === 'pattern') {
      return checked('enema_pattern', {
          pattern_name: named.name ?? named.pattern ?? positional[1] ?? 'pre_fill',
          duration_sec: named.duration ?? named.duration_sec ?? positional[2],
        });
    }
    if (action !== 'fill' && action !== 'drain') return null;
    const tool: ShockTagToolName = action === 'drain' ? 'enema_drain' : 'enema_fill';
    const dur = named.duration ?? named.duration_sec ?? positional[1] ?? 10;
    return checked(tool, { duration_sec: dur });
  }
  return null;
};

export const MAX_SHOCK_COMMANDS_PER_TURN = 2;

const ALLOWED_SHOCK_TOOLS = new Set<ShockTagToolName>([
  'set_ems_strength',
  'send_ems_wave',
  'set_toy_motor',
  'toy_pattern',
  'toy_turbo',
  'toy_edge',
  'enema_fill',
  'enema_drain',
  'enema_pattern',
  'emergency_stop',
]);

const clampFinite = (value: unknown, fallback: number, min: number, max: number): number => {
  const num = Number(value);
  if (!Number.isFinite(num)) return fallback;
  return Math.min(max, Math.max(min, Math.round(num)));
};

const normalizeChannel = (value: unknown): 'A' | 'B' | 'AB' => {
  const upper = String(value ?? 'AB').trim().toUpperCase();
  if (upper === 'A' || upper === 'B' || upper === 'AB') return upper;
  return 'AB';
};

const sanitizeName = (value: unknown, fallback: string): string => {
  const clean = String(value ?? '').replace(/[\u0000-\u001f<>]/g, '').trim().slice(0, 64);
  return clean || fallback;
};

/**
 * 判断当前通道是否应向系统提示词注入 `<shock>` 标签硬件联动协议说明。
 * - 非 OpenAI 原生工具协议（dzmm / anthropic / gemini / kobold / text_completion）始终注入；
 * - OpenAI 兼容通道中，已知推理/无工具模型（如 deepseek-r1 / deepseek-reasoner / o1 / qwq）也自动注入；
 * - 若调用方显式指定 `forceFallbackPrompt`，则对所有协议注入。
 */
export const shouldInjectShockTagBridge = (options: {
  hardwareEnchanted: boolean;
  useImmersiveStory?: boolean;
  shockTagFallbackEnabled?: boolean;
  provider?: string;
  protocol?: string;
  model?: string;
  forceFallbackPrompt?: boolean;
}): boolean => {
  if (!options.hardwareEnchanted || options.useImmersiveStory) return false;
  if (options.shockTagFallbackEnabled === false) return false;
  if (options.forceFallbackPrompt) return true;
  if (options.provider === 'dzmm') return true;
  const proto = String(options.protocol || 'openai').toLowerCase();
  if (proto !== 'openai') return true;
  const modelId = String(options.model || '').toLowerCase();
  return /(?:deepseek-r1|deepseek-reasoner|\bo1(?:[-_]|$)|\bo3-mini|qwq|r1-distill)/i.test(modelId);
};

/**
 * 构造注入给无 Function Calling 模型的 `<shock>JSON</shock>` 协议提示词。
 */
export const buildShockTagProtocolPrompt = (
  deviceState?: ShockTagDeviceStateSnapshot | null,
  options?: { maxEmsStrength?: number },
): string => {
  const sysDevices = (deviceState as { devices?: Record<string, { isConnected?: boolean }> } | null | undefined)?.devices;
  const emsRaw = deviceState?.ems as { connected?: boolean; isConnected?: boolean; strengthA?: number; strengthB?: number; maxStrength?: number; limitA?: number; limitB?: number } | null | undefined;
  const derivedCeiling = emsRaw?.maxStrength
    ?? (typeof emsRaw?.limitA === 'number' || typeof emsRaw?.limitB === 'number'
      ? Math.max(emsRaw?.limitA ?? 0, emsRaw?.limitB ?? 0) || undefined
      : undefined);
  const maxEms = clampFinite(
    options?.maxEmsStrength ?? derivedCeiling,
    100,
    1,
    200,
  );
  const statusParts: string[] = [];
  if (emsRaw?.connected || emsRaw?.isConnected || sysDevices?.ems?.isConnected) {
    statusParts.push(`EMS电击已连(当前A=${emsRaw?.strengthA ?? 0}/B=${emsRaw?.strengthB ?? 0},安全上限=${maxEms})`);
  }
  if (deviceState?.toy?.connected || deviceState?.toy?.isConnected || sysDevices?.toy?.isConnected) {
    statusParts.push(`玩具马达已连(${deviceState?.toy?.motorA ?? 0}/${deviceState?.toy?.motorB ?? 0}/${deviceState?.toy?.motorC ?? 0})`);
  }
  const enemaObj = deviceState?.enema as { connected?: boolean; isConnected?: boolean; status?: string } | null | undefined;
  if (enemaObj?.connected || enemaObj?.isConnected || enemaObj?.status === 'connected' || sysDevices?.enema?.isConnected) {
    statusParts.push('灌肠设备已连');
  }
  const statusLine = statusParts.length > 0
    ? `当前设备状态：${statusParts.join('；')}。`
    : '当前真实硬件由役次元 App 本地安全层托管（未连接时指令会被本地安全拒绝，请勿伪造结果）。';

  return [
    '【硬件联动协议（无工具调用模型专用 <shock> 标签通道）】',
    statusLine,
    '当且仅当剧情明确需要触发真实硬件动作时，可在正常剧情回复的末尾附加 1~2 个 <shock>{JSON}</shock> 标签（标签会对玩家自动隐藏，不要在正文中提及或解释标签语法）：',
    `- 电击强度：<shock>{"tool":"set_ems_strength","channel":"AB","strength":20,"duration_sec":5}</shock>（channel: A/B/AB，strength: 0~${maxEms}，duration_sec: 1~60）`,
    '- 电击波形：<shock>{"tool":"send_ems_wave","channel":"AB","wave_name":"breathe","duration_sec":6}</shock>（duration_sec: 1~60）',
    '- 玩具马达：<shock>{"tool":"set_toy_motor","motor_a":8,"motor_b":6,"motor_c":0,"duration_sec":20}</shock>（0~20，duration_sec: 1~300）',
    '- 玩具波形/爆发/控射：<shock>{"tool":"toy_pattern","pattern_name":"gentle","duration_sec":30}</shock> / <shock>{"tool":"toy_turbo","duration_sec":5}</shock> / <shock>{"tool":"toy_edge","rounds":3}</shock>',
    '- 灌肠联动：<shock>{"tool":"enema_fill","duration_sec":10}</shock> / <shock>{"tool":"enema_drain","duration_sec":10}</shock> / <shock>{"tool":"enema_pattern","pattern_name":"pre_fill","duration_sec":30}</shock>',
    '- 立即安全停止：<shock>{"tool":"emergency_stop"}</shock>',
    '硬性安全规则：单回合最多输出 2 个 <shock> 标签；普通对话无需硬件联动时请不要输出任何 <shock> 标签；用户喊停或出现安全词时必须立即输出 emergency_stop。',
  ].join('\n');
};

/**
 * 跳过 Markdown 代码块提取 `<shock>...</shock>`，避免教程/代码演示误触硬件。
 */
const stripMarkdownFencedCode = (text: string): string => {
  const lines = text.split(/\r?\n/);
  const kept: string[] = [];
  let fence = '';
  let inlineTicks = 0;
  for (const line of lines) {
    if (fence) {
      const closing = /^ {0,3}(`{3,}|~{3,})[ \t]*$/.exec(line)?.[1];
      if (closing && closing[0] === fence[0] && closing.length >= fence.length) fence = '';
      continue;
    }
    const opening = /^ {0,3}(`{3,}|~{3,})([^\r\n]*)/.exec(line);
    if (opening && !(opening[1][0] === '`' && opening[2].includes('`'))) {
      fence = opening[1];
      continue;
    }
    if (/^ {0,3}>/.test(line) || /^(?: {4}|\t)/.test(line)) { kept.push(''); continue; }
    // Preserve a separator; never stitch code-separated fragments into a control tag.
    const ticks = String.fromCharCode(96);
    let visible = '';
    for (let i = 0; i < line.length;) {
      if (line[i] !== ticks) { if (!inlineTicks) visible += line[i]; i++; continue; }
      let j = i + 1;
      while (line[j] === ticks) j++;
      if (!inlineTicks) { inlineTicks = j - i; visible += ' '; }
      else if (inlineTicks === j - i) inlineTicks = 0;
      i = j;
    }
    kept.push(visible);
  }
  return kept.join('\n');
};

const isValidShockArgs = (tool: ShockTagToolName, raw: Record<string, unknown>): boolean => {
  const valid = (value: unknown, min: number, max: number) => {
    if (value === undefined) return true;
    if (typeof value !== 'number' && (typeof value !== 'string' || !value.trim())) return false;
    const n = Number(value);
    return Number.isFinite(n) && n >= min && n <= max;
  };
  const provided = (first: string, alternate: string) => raw[first] === undefined ? raw[alternate] : raw[first];
  if (raw.channel !== undefined && (typeof raw.channel !== 'string' || !/^(A|B|AB)$/i.test(raw.channel.trim()))) return false;
  if (tool === 'set_ems_strength' && !valid(raw.strength, 0, 200)) return false;
  if (tool === 'set_toy_motor' && !['a', 'b', 'c'].every((key) => valid(provided('motor_' + key, 'motor' + key.toUpperCase()), 0, 20))) return false;
  if (tool === 'toy_edge' && !valid(raw.rounds, 1, 10)) return false;
  const durationMax = tool === 'set_toy_motor' || tool === 'toy_pattern' ? 300 : tool === 'enema_pattern' ? 120 : 60;
  return tool === 'emergency_stop' || valid(provided('duration_sec', 'duration'), 1, durationMax);
};

const normalizeCommandArgs = (
  tool: ShockTagToolName,
  raw: Record<string, unknown>,
): Record<string, unknown> => {
  switch (tool) {
    case 'set_ems_strength': {
      const strength = clampFinite(raw.strength, 0, 0, 200);
      const durationSec = clampFinite(raw.duration_sec ?? raw.duration, 5, 1, 60);
      return {
        channel: normalizeChannel(raw.channel),
        strength,
        duration_sec: durationSec,
      };
    }
    case 'send_ems_wave':
      return {
        channel: normalizeChannel(raw.channel),
        wave_name: sanitizeName(raw.wave_name ?? raw.wave, 'breathe'),
        duration_sec: clampFinite(raw.duration_sec ?? raw.duration, 5, 1, 60),
      };
    case 'set_toy_motor':
      return {
        motor_a: clampFinite(raw.motor_a ?? raw.motorA, 0, 0, 20),
        motor_b: clampFinite(raw.motor_b ?? raw.motorB, 0, 0, 20),
        motor_c: clampFinite(raw.motor_c ?? raw.motorC, 0, 0, 20),
        duration_sec: clampFinite(raw.duration_sec ?? raw.duration, 30, 1, 300),
      };
    case 'toy_pattern':
      return {
        pattern_name: sanitizeName(raw.pattern_name ?? raw.pattern, 'gentle'),
        duration_sec: clampFinite(raw.duration_sec ?? raw.duration, 30, 1, 300),
      };
    case 'toy_turbo':
      return {
        duration_sec: clampFinite(raw.duration_sec ?? raw.duration, 5, 1, 60),
      };
    case 'toy_edge':
      return {
        rounds: clampFinite(raw.rounds, 3, 1, 10),
      };
    case 'enema_fill':
    case 'enema_drain':
      return {
        duration_sec: clampFinite(raw.duration_sec ?? raw.duration, 10, 1, 60),
      };
    case 'enema_pattern': {
      const out: Record<string, unknown> = {
        pattern_name: sanitizeName(raw.pattern_name ?? raw.pattern, 'pre_fill'),
      };
      if (raw.duration_sec !== undefined || raw.duration !== undefined) {
        out.duration_sec = clampFinite(raw.duration_sec ?? raw.duration, 30, 1, 120);
      }
      return out;
    }
    case 'emergency_stop':
      return {};
  }
};

/**
 * 从模型回复中安全解析 `<shock>JSON</shock>` 指令列表（白名单 + 参数夹逼 + 单回合上限 + 急停短路）。
 */
export const parseShockTagCommands = (rawText: string): ParsedShockTagCommand[] => {
  if (typeof rawText !== 'string' || !/<shock\b/i.test(rawText)) return [];
  const scannable = stripMarkdownFencedCode(rawText);
  const commands: ParsedShockTagCommand[] = [];
  const regex = /<shock\b[^>]*>([\s\S]*?)<\/shock>/gi;
  let match: RegExpExecArray | null;

  while ((match = regex.exec(scannable)) !== null) {
    const body = (match[1] || '').trim();
    if (!body || body.length > 1024) continue;
    let parsed: unknown;
    try {
      parsed = JSON.parse(body);
    } catch {
      continue;
    }
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) continue;
    const obj = parsed as Record<string, unknown>;
    const toolName = String(obj.tool ?? obj.action ?? obj.name ?? '').trim() as ShockTagToolName;
    if (!ALLOWED_SHOCK_TOOLS.has(toolName) || !isValidShockArgs(toolName, obj)) continue;

    const normalizedArgs = normalizeCommandArgs(toolName, obj);
    const cmd: ParsedShockTagCommand = {
      tool: toolName,
      args: normalizedArgs,
      rawJson: body,
    };
    if (toolName === 'emergency_stop') {
      // 即使前置已有 2 条刺激指令，只要后续出现急停指令也必须覆盖为唯一动作，绝不漏掉急停
      return [cmd];
    }
    if (commands.length < MAX_SHOCK_COMMANDS_PER_TURN) {
      commands.push(cmd);
    }
  }

  return commands;
};

/**
 * 在展示给用户的正文与流式输出中干净剥离 `<shock>...</shock>` 标签。
 * 流式输出阶段会同步隐藏末尾未闭合的 `<shock...` 残片，避免原始 JSON 闪烁。
 */
export const stripShockTagsForDisplay = (text: string, streaming = false): string => {
  if (typeof text !== 'string' || !text) return '';
  let cleaned = text.replace(/<shock\b[^>]*>[\s\S]*?<\/shock>/gi, '');
  if (streaming) {
    cleaned = cleaned.replace(/<shock\b[\s\S]*$/i, '');
    cleaned = cleaned.replace(/<(?:s(?:h(?:o(?:c(?:k)?)?)?)?)?$/i, '');
  } else {
    cleaned = cleaned.replace(/<\/?shock\b[^>]*>/gi, '');
  }
  return cleaned.replace(/\n{3,}/g, '\n\n').trimEnd();
};

const isSuccessSummary = (summary: string): boolean => !/(拒绝|未知|未找到|不支持|失败|中止|取消|未确认|待确认|未连接)/.test(summary);

/**
 * 顺序执行通过安全校验的 `<shock>` 硬件指令，并返回可写入消息 `toolCalls` 的结构化日志。
 */
export const executeShockTagCommands = async (
  commands: readonly ParsedShockTagCommand[],
  deviceManager: ShockTagDeviceExecutor,
  canDispatch: (tool: ShockTagToolName) => boolean = () => true,
): Promise<ShockTagExecutionLog[]> => {
  const logs: ShockTagExecutionLog[] = [];
  const bounded = commands.slice(0, MAX_SHOCK_COMMANDS_PER_TURN);

  for (const cmd of bounded) {
    const timestamp = Date.now();
    try {
      if (!canDispatch(cmd.tool)) throw new Error('硬件动作已取消：来源、授权或回合已失效');
      let summary = '';
      let confirmed: boolean | undefined;
      switch (cmd.tool) {
        case 'set_ems_strength': {
          const channel = cmd.args.channel as 'A' | 'B' | 'AB';
          const rawStrength = Number(cmd.args.strength) || 0;
          const strength = rawStrength > 0 ? scaleAiHardwareIntensity(rawStrength, 1) : 0;
          const durationSec = Number(cmd.args.duration_sec) || 5;
          summary = await deviceManager.setEmsStrength(
            channel,
            strength,
            strength > 0 ? durationSec : undefined,
          );
          break;
        }
        case 'send_ems_wave': {
          summary = await deviceManager.sendEmsWave(
            cmd.args.channel as 'A' | 'B' | 'AB',
            String(cmd.args.wave_name || 'breathe'),
            Number(cmd.args.duration_sec) || 5,
          );
          break;
        }
        case 'set_toy_motor': {
          const mA = scaleAiHardwareIntensity(Number(cmd.args.motor_a) || 0, 1);
          const mB = scaleAiHardwareIntensity(Number(cmd.args.motor_b) || 0, 1);
          const mC = scaleAiHardwareIntensity(Number(cmd.args.motor_c) || 0, 1);
          const holdSec = Number(cmd.args.duration_sec) || 30;
          if (deviceManager.setTimedToyMotor) summary = await deviceManager.setTimedToyMotor(mA, mB, mC, holdSec);
          else {
            summary = await deviceManager.setToyMotor(mA, mB, mC);
            if ((mA > 0 || mB > 0 || mC > 0) && isSuccessSummary(summary)) deviceManager.scheduleOutputStop('toy', holdSec);
          }
          break;
        }
        case 'toy_pattern': {
          summary = await deviceManager.playToyPattern(
            String(cmd.args.pattern_name || 'gentle'),
            Number(cmd.args.duration_sec) || 30,
          );
          break;
        }
        case 'toy_turbo': {
          summary = await deviceManager.triggerTurbo(Number(cmd.args.duration_sec) || 5);
          break;
        }
        case 'toy_edge': {
          const rounds = Number(cmd.args.rounds) || 3;
          const res = await deviceManager.playToyPattern('edging_tease', rounds * 20);
          summary = `开启边缘控射调教（${rounds} 轮）: ${res}`;
          break;
        }
        case 'enema_fill': {
          summary = await deviceManager.enemaFill(Number(cmd.args.duration_sec) || 10);
          break;
        }
        case 'enema_drain': {
          summary = await deviceManager.enemaDrain(Number(cmd.args.duration_sec) || 10);
          break;
        }
        case 'enema_pattern': {
          summary = await deviceManager.playEnemaPattern(
            String(cmd.args.pattern_name || 'pre_fill'),
            cmd.args.duration_sec !== undefined ? Number(cmd.args.duration_sec) : undefined,
          );
          break;
        }
        case 'emergency_stop': {
          if (deviceManager.emergencyStopDetailed) {
            const report = await deviceManager.emergencyStopDetailed(true);
            summary = report.summary;
            confirmed = report.ok;
          } else {
            summary = await deviceManager.emergencyStop(true);
          }
          break;
        }
      }
      logs.push({
        name: cmd.tool,
        source: 'builtin',
        args: cmd.args,
        success: confirmed ?? isSuccessSummary(summary),
        summary: `[<shock>兜底] ${summary}`,
        timestamp,
      });
    } catch (error) {
      logs.push({
        name: cmd.tool,
        source: 'builtin',
        args: cmd.args,
        success: false,
        summary: `[<shock>兜底] 执行失败: ${error instanceof Error ? error.message : String(error)}`,
        timestamp,
      });
    }
    if (cmd.tool === 'emergency_stop') break;
  }

  return logs;
};
