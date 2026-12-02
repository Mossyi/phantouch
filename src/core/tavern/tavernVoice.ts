import type { TTSEngineType, VoiceConfig } from '../../types';
import { SILICONFLOW_TTS_VOICES } from '../voice/siliconflowTts';
import { VOLCENGINE_TTS_VOICE_PRESETS } from '../voice/volcengineTts';
import type { TavernVoiceSettings } from './tavernTypes';
import { sanitizeTavernVisibleContent } from './tavernTextSanitizer';
import { immersiveBodyText } from './immersiveEnvelope';

export type TavernRoleTtsEngine = Extract<TTSEngineType, 'siliconflow' | 'volcengine_tts'>;

export interface TavernTtsVoiceOption {
  id: string;
  name: string;
  gender: '男声' | '女声';
  detail: string;
}

export const getTavernTtsVoiceOptions = (engine: TTSEngineType): TavernTtsVoiceOption[] => {
  if (engine === 'siliconflow') {
    return SILICONFLOW_TTS_VOICES.map((voice) => ({
      id: voice.id,
      name: voice.name,
      gender: voice.gender,
      detail: voice.style,
    }));
  }
  if (engine === 'volcengine_tts') {
    return VOLCENGINE_TTS_VOICE_PRESETS.map((voice) => ({
      id: voice.id,
      name: voice.name,
      gender: voice.gender,
      detail: voice.category,
    }));
  }
  return [];
};

export const inferTavernVoiceEngine = (voiceId: unknown): TavernRoleTtsEngine | undefined => {
  if (typeof voiceId !== 'string') return undefined;
  if (SILICONFLOW_TTS_VOICES.some((voice) => voice.id === voiceId)) return 'siliconflow';
  if (VOLCENGINE_TTS_VOICE_PRESETS.some((voice) => voice.id === voiceId)) return 'volcengine_tts';
  return undefined;
};

const parseOptionalFiniteNumber = (value: unknown): number | undefined => {
  if (value === undefined || value === null || typeof value === 'boolean') return undefined;
  if (typeof value === 'string' && value.trim() === '') return undefined;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : undefined;
};

export const resolveTavernVoiceConfig = (
  settings: TavernVoiceSettings | undefined,
  currentEngine: TTSEngineType,
): VoiceConfig | undefined => {
  if (!settings?.enabled || !settings.voiceId) return undefined;
  const selectedEngine = settings.engine || inferTavernVoiceEngine(settings.voiceId);
  if (selectedEngine !== currentEngine) return undefined;
  const option = getTavernTtsVoiceOptions(currentEngine).find((voice) => voice.id === settings.voiceId);
  if (!option) return undefined;

  const rate = parseOptionalFiniteNumber(settings.speed);
  const pitch = parseOptionalFiniteNumber(settings.pitch);
  const gain = parseOptionalFiniteNumber(settings.gain);
  const hasExplicitTuning = rate !== undefined || pitch !== undefined || gain !== undefined;
  const config: VoiceConfig = {
    gender: option.gender === '男声' ? 'male' : 'female',
    rate: rate !== undefined ? Math.max(0.5, Math.min(2, rate)) : 1,
    pitch: pitch !== undefined ? Math.max(0.5, Math.min(2, pitch)) : 1,
    gain: gain !== undefined ? Math.max(-10, Math.min(10, gain)) : 0,
    ...(hasExplicitTuning ? { absoluteTuning: true } : {}),
  };
  if (currentEngine === 'siliconflow') config.siliconflowVoice = option.id;
  if (currentEngine === 'volcengine_tts') config.volcengineVoice = option.id;
  return config;
};

export const shouldAutoPlayTavernVoice = (enabled: boolean, text: unknown): boolean => (
  enabled && typeof text === 'string' && text.trim().length > 0
);

export interface TavernSpeechPrepareOptions {
  /** ST 1.19 `extensions/tts`：all 朗读全文 / dialogues_only 跳过星号动作旁白 / quoted_only 仅朗读引号内台词 */
  narrateMode?: 'all' | 'dialogues_only' | 'quoted_only';
  /** ST 1.19 `skip_codeblocks`：跳过 ``` 与 ~~~ 代码块（默认 true） */
  skipCodeblocks?: boolean;
  /** ST 1.19 `ignore_brackets`：跳过全角/半角括号与方括号内的心理/旁白描写 */
  ignoreBrackets?: boolean;
  /** ST 1.19 `extensions/tts: apply_regex`：朗读前应用自定义正则净化（绝不改动聊天正文） */
  applyRegex?: boolean;
  /** ST 1.19 `extensions/tts: regex_pattern`：朗读前剔除的正则表达式 */
  regexPattern?: string;
}

export const extractPlainTextFromHtml = (input: string): string => {
  if (!input || !/<[!/a-zA-Z]/.test(input)) return input;
  const cleaned = input
    .replace(/<!doctype[^>]*>/gi, ' ')
    .replace(/<!--[\s\S]*?-->/g, ' ')
    .replace(/<\s*(script|style|head|svg|noscript|template)\b[^>]*>[\s\S]*?<\s*\/\s*\1\s*>/gi, ' ')
    .replace(/<\s*(?:br|hr)\s*\/?>/gi, '\n')
    .replace(/<\s*\/\s*(?:p|div|li|tr|h[1-6]|section|article|header|footer|blockquote)\s*>/gi, '\n')
    .replace(/<\s*\/?\s*(?:html|head|body|meta|title|link|style|script|div|span|p|br|hr|h[1-6]|ul|ol|li|table|thead|tbody|tfoot|tr|th|td|section|article|header|footer|nav|aside|main|a|b|i|u|s|strong|em|small|sub|sup|code|pre|blockquote|img|svg|path|button|input|label|select|option|textarea|form|iframe|canvas|video|audio|source|details|summary|figure|figcaption|dl|dt|dd|font|center|mark)\b[^>]*>/gi, '')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/&amp;/gi, '&');
  return cleaned
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n[ \t]+/g, '\n')
    .replace(/[ \t]{2,}/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
};

export const prepareTavernSpeechText = (text: unknown, options?: TavernSpeechPrepareOptions): string => {
  if (typeof text !== 'string') return '';
  const body = immersiveBodyText(sanitizeTavernVisibleContent(text, false));
  // 朗读时跳过显式情绪标签、社区角色卡常见状态栏、选项列表、MVU变量更新块与折叠摘要块，解包 <content> 正文，只朗读剧情与对白
  let cleaned = body
    .replace(/\[emotion\s*[:：]\s*[a-zA-Z\u4e00-\u9fff_-]{1,24}\]/gi, ' ')
    .replace(/<\s*(?:StatusBlock|status_block|status_panel|char_status)\b[^>]*>[\s\S]*?<\s*\/\s*(?:StatusBlock|status_block|status_panel|char_status)\s*>/gi, '')
    .replace(/<\s*(?:StatusBlock|status_block|status_panel|char_status)\b[^>]*>[\s\S]*$/gi, '')
    .replace(/<\s*status[1-9]\b[^>]*>[\s\S]*?<\s*\/\s*status[1-9]\s*>/gi, '')
    .replace(/<\s*status[1-9]\b[^>]*>[\s\S]*$/gi, '')
    .replace(/<\s*(?:UpdateVariable|variable_update|mvu_update|JSONPatch|options|choices|details)\b[^>]*>[\s\S]*?<\s*\/\s*(?:UpdateVariable|variable_update|mvu_update|JSONPatch|options|choices|details)\s*>/gi, '')
    .replace(/<\s*(?:UpdateVariable|variable_update|mvu_update|JSONPatch|options|choices|details)\b[^>]*>[\s\S]*$/gi, '')
    .replace(/<\s*(?:StatusPlaceHolderImpl|Map)\s*\/?>/gi, '')
    .replace(/<\s*\/?\s*(?:content|StatusBlock|status_block|status_panel|char_status|status[1-9]|UpdateVariable|JSONPatch|options|choices|option|choice|details|summary)\b[^>]*>/gi, '');

  cleaned = extractPlainTextFromHtml(cleaned);

  if (options?.skipCodeblocks !== false) {
    cleaned = cleaned
      .replace(/```[\s\S]*?```/g, '')
      .replace(/~~~[\s\S]*?~~~/g, '');
  }

  if (options?.ignoreBrackets) {
    const strippedBrackets = cleaned
      .replace(/（[^）\n]{1,300}）/g, ' ')
      .replace(/\([^)\n]{1,300}\)/g, ' ')
      .replace(/【[^】\n]{1,200}】/g, ' ')
      .replace(/\[[^\]\n]{1,200}\]/g, ' ')
      .replace(/[ \t]{2,}/g, ' ')
      .trim();
    if (strippedBrackets) cleaned = strippedBrackets;
  }

  if (options?.narrateMode === 'quoted_only') {
    const quotes: string[] = [];
    const quoteRe = /“([^”]+)”|「([^」]+)」|『([^』]+)』|"([^"\n]+)"/g;
    let m: RegExpExecArray | null;
    while ((m = quoteRe.exec(cleaned)) !== null) {
      const piece = (m[1] || m[2] || m[3] || m[4] || '').trim();
      if (piece) quotes.push(piece);
    }
    if (quotes.length === 0) return '';
    if (quotes.length > 0) {
      cleaned = quotes.reduce((acc, q) => {
        if (!acc) return q;
        return /[。！？.!?…]$/.test(acc) ? `${acc}${q}` : `${acc}。${q}`;
      }, '');
    }
  } else if (options?.narrateMode === 'dialogues_only') {
    const withoutActions = cleaned
      .replace(/\*[^*\n]{1,400}\*/g, ' ')
      .replace(/（[^）\n]{1,200}）/g, ' ')
      .replace(/[ \t]{2,}/g, ' ')
      .trim();
    if (withoutActions) cleaned = withoutActions;
  }

  if (options?.applyRegex && options?.regexPattern && options.regexPattern.trim().length > 0 && options.regexPattern.trim().length <= 300) {
    try {
      const rawPattern = options.regexPattern.trim();
      const slashMatch = rawPattern.match(/^\/(.+)\/([gimsuy]*)$/);
      const patternBody = slashMatch ? slashMatch[1] : rawPattern;
      const flagsRaw = slashMatch ? slashMatch[2] : 'g';
      const safeFlags = flagsRaw.includes('g') ? flagsRaw : `${flagsRaw}g`;
      // 防御极简 ReDoS 嵌套量词
      if (!/\([^)]*[+*][^)]*\)[+*{]/.test(patternBody)) {
        const re = new RegExp(patternBody, safeFlags);
        const filtered = cleaned.replace(re, ' ').replace(/[ \t]{2,}/g, ' ').trim();
        if (filtered) cleaned = filtered;
      }
    } catch {
      // 非法正则静默忽略，回退原朗读文本
    }
  }

  return cleaned
    .replace(/\n{3,}/g, '\n\n')
    .trim();
};

/**
 * ST 1.19 `extensions/tts: narrate_by_paragraphs`：
 * 将长回复切分为适合逐段秒播的短段落队列（首段更快出声，同时保持每段自然句意完整）。
 */
export const prepareTavernSpeechParagraphs = (
  text: unknown,
  options?: TavernSpeechPrepareOptions,
  maxParagraphChars = 220,
): string[] => {
  const full = prepareTavernSpeechText(text, options);
  if (!full) return [];
  const cap = Math.max(60, Math.min(800, Math.round(maxParagraphChars)));
  const rawLines = full
    .split(/\n+/)
    .map((line) => line.trim())
    .filter(Boolean);
  const chunks: string[] = [];
  for (const line of rawLines) {
    if (line.length <= cap) {
      chunks.push(line);
      continue;
    }
    const sentences = line.match(/[^。！？!?；;\n]+[。！？!?；;…]*/g) || [line];
    let buf = '';
    for (const s of sentences) {
      const piece = s.trim();
      if (!piece) continue;
      if (buf && buf.length + piece.length > cap) {
        chunks.push(buf);
        buf = piece;
      } else {
        buf = buf ? `${buf}${piece}` : piece;
      }
    }
    if (buf) chunks.push(buf);
  }
  return chunks.slice(0, 40);
};

export const resolveTavernNarrationVoiceConfig = (
  settings: TavernVoiceSettings | undefined,
  currentEngine: TTSEngineType,
): VoiceConfig => ({
  ...(resolveTavernVoiceConfig(settings, currentEngine) || {
    gender: 'female' as const,
    rate: 1,
    pitch: 1,
  }),
  preserveNarration: true,
});
