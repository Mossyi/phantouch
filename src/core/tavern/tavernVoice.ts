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
  /** Wave 47: ST `extensions/tts: skip_tags`：跳过指定自定义 XML/HTML 标签及其内部全部文本（如 status, ooc, small） */
  skipTags?: string[];
  /** Wave 47: ST `extensions/tts: pass_asterisks`：true 保留星号 `*` 传给 TTS；false 剥离星号符号但保留动作正文（默认 false） */
  passAsterisks?: boolean;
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

  // Wave 47: ST `extensions/tts: skip_tags` 自定义标签块剥离（在提取纯文本前优先移除）
  if (Array.isArray(options?.skipTags) && options.skipTags.length > 0) {
    const safeTags = options.skipTags
      .map((t) => String(t || '').trim().replace(/^<|>$/g, '').replace(/[^a-zA-Z0-9_-]/g, ''))
      .filter(Boolean)
      .slice(0, 20);
    for (const tag of safeTags) {
      const escaped = tag.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      cleaned = cleaned
        .replace(new RegExp(`<\\s*${escaped}\\b[^>]*>[\\s\\S]*?<\\s*\\/\\s*${escaped}\\s*>`, 'gi'), ' ')
        .replace(new RegExp(`<\\s*\\/?\\s*${escaped}\\b[^>]*>`, 'gi'), ' ');
    }
  }

  // Wave 65 (ST #6509): 代码块必须在 extractPlainTextFromHtml 之前剥离，避免 HTML 实体/标签先被拆碎导致跨行代码块残留
  if (options?.skipCodeblocks !== false) {
    cleaned = cleaned
      .replace(/```[\s\S]*?```/g, '')
      .replace(/~~~[\s\S]*?~~~/g, '');
  }

  cleaned = extractPlainTextFromHtml(cleaned);

  if (options?.ignoreBrackets) {
    const strippedBrackets = cleaned
      .replace(/（[^）]{1,400}）/g, ' ')
      .replace(/\([^)]{1,400}\)/g, ' ')
      .replace(/【[^】]{1,300}】/g, ' ')
      .replace(/\[[^\]]{1,300}\]/g, ' ')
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
      .replace(/\*[^*]{1,600}\*/g, ' ')
      .replace(/（[^）]{1,400}）/g, ' ')
      .replace(/[ \t]{2,}/g, ' ')
      .trim();
    if (withoutActions) cleaned = withoutActions;
  }

  // Wave 47: ST `extensions/tts: pass_asterisks`（默认剔除裸星号符号，防止 TTS 读出「星号」）
  if (options?.passAsterisks !== true && options?.narrateMode !== 'dialogues_only') {
    cleaned = cleaned.replace(/\*+/g, '');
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

export interface TavernDualVoiceSegment {
  kind: 'narration' | 'dialogue';
  text: string;
}

/**
 * ST 1.19 `extensions/tts` 旁白/台词双轨切片：
 * 将清洗后的正文按引号对白（“” / 「」 / 『』 / ""）拆分为有序的旁白段与台词段，
 * 供播放器分别以「旁白声优」与「角色声优」接力播报，实现广播剧级听觉层次。
 */
export const splitTavernSpeechDualVoiceSegments = (
  text: unknown,
  options?: Omit<TavernSpeechPrepareOptions, 'narrateMode'>,
  maxSegmentChars = 240,
): TavernDualVoiceSegment[] => {
  const full = prepareTavernSpeechText(text, { ...options, narrateMode: 'all' });
  if (!full) return [];

  const quoteRe = /“([^”]+)”|「([^」]+)」|『([^』]+)』|"([^"\n]+)"/g;
  const rawSegments: TavernDualVoiceSegment[] = [];
  let cursor = 0;
  let match: RegExpExecArray | null;

  const pushClean = (kind: 'narration' | 'dialogue', raw: string) => {
    const cleaned = raw
      .replace(/^\s*[*_~·—\-]+\s*|\s*[*_~·—\-]+\s*$/g, '')
      .replace(/[ \t]{2,}/g, ' ')
      .trim();
    if (!cleaned || !/[\u4e00-\u9fffA-Za-z0-9]/.test(cleaned)) return;
    const prev = rawSegments[rawSegments.length - 1];
    if (prev && prev.kind === kind && prev.text.length + cleaned.length + 1 <= maxSegmentChars) {
      prev.text = /[。！？.!?…\n]$/.test(prev.text) ? `${prev.text}${cleaned}` : `${prev.text} ${cleaned}`;
    } else {
      rawSegments.push({ kind, text: cleaned });
    }
  };

  while ((match = quoteRe.exec(full)) !== null) {
    if (match.index > cursor) {
      pushClean('narration', full.slice(cursor, match.index));
    }
    const dialogueText = (match[1] || match[2] || match[3] || match[4] || '').trim();
    if (dialogueText) pushClean('dialogue', dialogueText);
    cursor = match.index + match[0].length;
  }
  if (cursor < full.length) {
    pushClean('narration', full.slice(cursor));
  }

  // 长段按句末标点再细拆，保证首段响应快
  const cap = Math.max(60, Math.min(800, Math.round(maxSegmentChars)));
  const out: TavernDualVoiceSegment[] = [];
  for (const seg of rawSegments) {
    if (seg.text.length <= cap) {
      out.push(seg);
      continue;
    }
    const sentences = seg.text.match(/[^。！？!?；;\n]+[。！？!?；;…]*/g) || [seg.text];
    let buf = '';
    for (const s of sentences) {
      const piece = s.trim();
      if (!piece) continue;
      if (buf && buf.length + piece.length > cap) {
        out.push({ kind: seg.kind, text: buf });
        buf = piece;
      } else {
        buf = buf ? `${buf}${piece}` : piece;
      }
    }
    if (buf) out.push({ kind: seg.kind, text: buf });
  }
  return out.slice(0, 48);
};

export const resolveVoiceConfigByVoiceId = (
  voiceId: string | undefined,
  currentEngine: TTSEngineType,
): VoiceConfig | undefined => {
  const id = typeof voiceId === 'string' ? voiceId.trim() : '';
  if (!id) return undefined;
  return resolveTavernVoiceConfig({ enabled: true, voiceId: id }, currentEngine);
};

/**
 * ST 1.19 群聊分角色声优解析优先级：
 * 1) 显式发言人映射 `speakerVoiceMap[speakerName]`（大小写不敏感匹配）
 * 2) 发言人角色卡自身 `voiceSettings`
 * 3) 当前主角色卡 `fallbackSettings`
 */
export const resolveTavernSpeakerVoiceConfig = (params: {
  speakerName?: string;
  speakerVoiceSettings?: TavernVoiceSettings;
  fallbackSettings?: TavernVoiceSettings;
  speakerVoiceMap?: Record<string, string>;
  currentEngine: TTSEngineType;
}): VoiceConfig | undefined => {
  const { speakerName, speakerVoiceSettings, fallbackSettings, speakerVoiceMap, currentEngine } = params;
  const cleanSpeaker = String(speakerName || '').trim();
  if (cleanSpeaker && speakerVoiceMap) {
    const direct = speakerVoiceMap[cleanSpeaker];
    const mappedId = direct || Object.entries(speakerVoiceMap).find(
      ([name]) => name.trim().toLowerCase() === cleanSpeaker.toLowerCase(),
    )?.[1];
    const mappedVoice = resolveVoiceConfigByVoiceId(mappedId, currentEngine);
    if (mappedVoice) return mappedVoice;
  }
  const speakerCardVoice = resolveTavernVoiceConfig(speakerVoiceSettings, currentEngine);
  if (speakerCardVoice) return speakerCardVoice;
  return resolveTavernVoiceConfig(fallbackSettings, currentEngine);
};
