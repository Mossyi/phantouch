export const TAVERN_STT_CONFIG_KEY = 'ycy_tavern_stt_config_v1';

export interface TavernVoiceCommandMapping {
  phrase: string;
  command: string;
}

export interface TavernSttHandsFreeConfig {
  /** ST `extensions/speech-recognition`: 识别结束后自动发送，无需再点发送键 */
  autoSend: boolean;
  /** 唤醒词/触发词列表（非空时仅处理以其中之一开头的语音，防环境杂音误发） */
  wakeWords: string[];
  /** 语音口语短语到 STscript 斜杠命令的映射表 */
  commandMappings: TavernVoiceCommandMapping[];
}

export const DEFAULT_TAVERN_VOICE_COMMANDS: TavernVoiceCommandMapping[] = [
  { phrase: '重新生成', command: '/regen' },
  { phrase: '换一条', command: '/swipe right' },
  { phrase: '上一条', command: '/swipe left' },
  { phrase: '继续写', command: '/continue' },
  { phrase: '帮我回复', command: '/impersonate' },
  { phrase: '撤回上一条', command: '/del 1' },
];

export const DEFAULT_TAVERN_STT_CONFIG: TavernSttHandsFreeConfig = {
  autoSend: false,
  wakeWords: [],
  commandMappings: DEFAULT_TAVERN_VOICE_COMMANDS,
};

export const normalizeTavernSttConfig = (raw: unknown): TavernSttHandsFreeConfig => {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return {
      autoSend: false,
      wakeWords: [],
      commandMappings: DEFAULT_TAVERN_VOICE_COMMANDS.map((m) => ({ ...m })),
    };
  }
  const obj = raw as Record<string, unknown>;
  const wakeWords = Array.isArray(obj.wakeWords)
    ? [...new Set(
        obj.wakeWords
          .filter((w): w is string => typeof w === 'string' && w.trim().length > 0)
          .map((w) => w.trim().slice(0, 24)),
      )].slice(0, 12)
    : [];
  const commandMappings = Array.isArray(obj.commandMappings)
    ? obj.commandMappings
        .filter((item): item is Record<string, unknown> => Boolean(item) && typeof item === 'object')
        .map((item) => ({
          phrase: typeof item.phrase === 'string' ? item.phrase.trim().slice(0, 40) : '',
          command: typeof item.command === 'string' ? item.command.trim().slice(0, 120) : '',
        }))
        .filter((m) => m.phrase.length > 0 && m.command.startsWith('/'))
        .slice(0, 24)
    : DEFAULT_TAVERN_VOICE_COMMANDS.map((m) => ({ ...m }));

  return {
    autoSend: obj.autoSend === true,
    wakeWords,
    commandMappings,
  };
};

export const loadTavernSttConfig = (): TavernSttHandsFreeConfig => {
  if (typeof localStorage === 'undefined') return normalizeTavernSttConfig(undefined);
  try {
    const raw = localStorage.getItem(TAVERN_STT_CONFIG_KEY);
    return raw ? normalizeTavernSttConfig(JSON.parse(raw)) : normalizeTavernSttConfig(undefined);
  } catch {
    return normalizeTavernSttConfig(undefined);
  }
};

export const saveTavernSttConfig = (patch: Partial<TavernSttHandsFreeConfig>): TavernSttHandsFreeConfig => {
  const current = loadTavernSttConfig();
  const next = normalizeTavernSttConfig({ ...current, ...patch });
  if (typeof localStorage !== 'undefined') {
    try {
      localStorage.setItem(TAVERN_STT_CONFIG_KEY, JSON.stringify(next));
    } catch {}
  }
  return next;
};

export type TavernSpeechProcessResult =
  | { action: 'ignored'; reason: string }
  | { action: 'command'; text: string; matchedPhrase: string; autoSend: boolean }
  | { action: 'message'; text: string; autoSend: boolean };

const stripPunctuation = (text: string): string => (
  text.replace(/[\s，,。\.！!？?、；;：:]+/g, '').toLowerCase()
);

/**
 * 处理语音识别转写结果：
 * 1. 若配置了唤醒词，校验前缀并剥离唤醒词；
 * 2. 匹配语音短语映射表，命中时转为对应 STscript 斜杠命令；
 * 3. 返回最终文本与是否自动发送。
 */
export const processTavernSpeechTranscript = (
  rawTranscript: string,
  config: TavernSttHandsFreeConfig,
): TavernSpeechProcessResult => {
  let text = String(rawTranscript || '').trim();
  if (!text) return { action: 'ignored', reason: '语音内容为空' };

  if (config.wakeWords.length > 0) {
    const lower = text.toLowerCase();
    const matchedWake = config.wakeWords.find((w) => w && lower.startsWith(w.toLowerCase()));
    if (!matchedWake) {
      return { action: 'ignored', reason: `未匹配唤醒词（${config.wakeWords.join(' / ')}）` };
    }
    text = text.slice(matchedWake.length).replace(/^[\s，,。\.：:！!]+/, '').trim();
    if (!text) {
      return { action: 'ignored', reason: '仅检测到唤醒词，缺少后续内容' };
    }
  }

  const normalizedVoice = stripPunctuation(text);
  for (const mapping of config.commandMappings) {
    if (!mapping.phrase || !mapping.command.startsWith('/')) continue;
    if (stripPunctuation(mapping.phrase) === normalizedVoice) {
      return {
        action: 'command',
        text: mapping.command,
        matchedPhrase: mapping.phrase,
        autoSend: true,
      };
    }
  }

  return {
    action: 'message',
    text,
    autoSend: config.autoSend,
  };
};
