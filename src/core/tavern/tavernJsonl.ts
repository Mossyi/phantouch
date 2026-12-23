import { normalizeCandidateReplies, normalizeFlashImage, normalizeMessageUsage, normalizeTavernAudioLabels, normalizeTavernImageCaptions, normalizeTavernThinkingDurationMs, type TavernStoredMessage } from './tavernData';
import { normalizeMessageEditHistory } from './tavernMessageEditHistory';
import { normalizePersistentRegexRuleKeys } from './tavernRegexScripts';
import { immersiveBodyText } from './immersiveEnvelope';
import type { TavernCharacterCard } from './tavernTypes';

export interface SillyTavernJsonlChatMetadata {
  variables?: Record<string, string>;
  notePrompt?: string;
  noteDepth?: number;
  noteInterval?: number;
}

export interface ParsedSillyTavernJsonl {
  messages: TavernStoredMessage[];
  headerMeta?: {
    userName?: string;
    charName?: string;
    createDate?: string;
    chatMetadata?: SillyTavernJsonlChatMetadata;
  };
}

const jsonlExtension = (extra?: Record<string, unknown>): Record<string, unknown> | undefined => {
  const ext = extra?.ycy_v1;
  return ext && typeof ext === 'object' && !Array.isArray(ext) ? ext as Record<string, unknown> : undefined;
};

const cleanJsonlId = (id: unknown, max: 160 | 200): string | undefined => {
  if (typeof id !== 'string') return undefined;
  const clean = id.trim();
  return clean.length <= max && /^[a-zA-Z0-9_-]+$/.test(clean) ? clean : undefined;
};

const MAX_SAFE_DATE_MS = 8.64e15;

const safeIsoDate = (ts: unknown, fallbackMs = Date.now()): string => {
  const num = typeof ts === 'number' && Number.isFinite(ts) && Math.abs(ts) <= MAX_SAFE_DATE_MS ? ts : fallbackMs;
  const d = new Date(num);
  return Number.isNaN(d.getTime()) ? new Date(fallbackMs).toISOString() : d.toISOString();
};

const safeLocaleDate = (ts: unknown): string => {
  if (typeof ts !== 'number' || !Number.isFinite(ts) || Math.abs(ts) > MAX_SAFE_DATE_MS) return '';
  const d = new Date(ts);
  return Number.isNaN(d.getTime()) ? '' : d.toLocaleString('zh-CN');
};

const parseSendDate = (value: unknown, fallback: number): number => {
  if (typeof value === 'number' && Number.isFinite(value) && value > 0 && Math.abs(value) <= MAX_SAFE_DATE_MS) {
    // Legacy JSONL uses 10-digit epoch seconds in both numeric and string forms.
    return Math.round(value >= 1_000_000_000 && value < 10_000_000_000 ? value * 1000 : value);
  }
  if (typeof value === 'string' && value.trim()) {
    const trimmed = value.trim();
    if (/^\d{10,13}$/.test(trimmed)) {
      const n = Number(trimmed);
      if (Number.isFinite(n) && n > 0) return trimmed.length <= 10 ? n * 1000 : n;
    }
    // SillyTavern 旧版格式：`2024-10-12 @15h 45m 12s 123ms`
    const stLegacy = trimmed.match(/^(\d{4}-\d{2}-\d{2})\s*@(\d{1,2})h\s*(\d{1,2})m(?:\s*(\d{1,2})s)?(?:\s*(\d{1,3})ms)?/i);
    if (stLegacy) {
      const iso = `${stLegacy[1]}T${stLegacy[2].padStart(2, '0')}:${stLegacy[3].padStart(2, '0')}:${(stLegacy[4] || '00').padStart(2, '0')}.${(stLegacy[5] || '000').padStart(3, '0')}`;
      const legacyTs = Date.parse(iso);
      if (Number.isFinite(legacyTs) && legacyTs > 0) return legacyTs;
    }
    // SillyTavern humanizedDateTime：`October 12, 2024 3:45pm`（am/pm 前无空格会导致 V8 Date.parse 返回 NaN）
    const normalizedAmPm = trimmed.replace(/(\d)(am|pm)\b/gi, '$1 $2');
    const parsed = Date.parse(normalizedAmPm);
    if (Number.isFinite(parsed) && parsed > 0) return parsed;
  }
  return fallback;
};

/**
 * 解析 SillyTavern 标准 `.jsonl` 聊天记录文件：
 * - 第 1 行可为元数据头（含 `user_name` / `character_name` / `chat_metadata`）
 * - 后续每行为一条消息（支持 `mes`、`is_user`、`is_system`、`swipes`、`swipe_id`、`extra.reasoning`、`extra.is_hidden`）
 */
export const parseSillyTavernJsonl = (rawText: string): ParsedSillyTavernJsonl => {
  if (typeof rawText !== 'string' || !rawText.trim()) return { messages: [] };
  const normalizedRaw = rawText.replace(/^\uFEFF/, '');
  const lines = normalizedRaw.split(/\r?\n/).map((line) => line.trim()).filter(Boolean);
  if (lines.length === 0) return { messages: [] };

  let headerMeta: ParsedSillyTavernJsonl['headerMeta'];
  const messages: TavernStoredMessage[] = [];
  const baseTs = Date.now() - lines.length * 1000;
  const reservedIds = new Set<string>();
  const parsedLines: Array<{ index: number; obj: Record<string, unknown> }> = [];
  for (let i = 0; i < lines.length; i += 1) {
    let parsed: unknown;
    try {
      parsed = JSON.parse(lines[i]);
    } catch {
      continue;
    }
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) continue;
    const obj = parsed as Record<string, unknown>;
    const extraObj = obj.extra && typeof obj.extra === 'object' && !Array.isArray(obj.extra)
      ? (obj.extra as Record<string, unknown>)
      : undefined;
    const id = cleanJsonlId(jsonlExtension(extraObj)?.id, 200);
    if (id) reservedIds.add(id);
    parsedLines.push({ index: i, obj });
  }
  const usedIds = new Set<string>();

  for (const { index: i, obj } of parsedLines) {

    // 识别 SillyTavern 首行会话头（无 mes 字段但含 user_name / character_name / chat_metadata）
    if (
      i === 0
      && typeof obj.mes !== 'string'
      && (typeof obj.user_name === 'string' || typeof obj.character_name === 'string' || obj.chat_metadata !== undefined)
    ) {
      let chatMetadata: SillyTavernJsonlChatMetadata | undefined;
      if (obj.chat_metadata && typeof obj.chat_metadata === 'object' && !Array.isArray(obj.chat_metadata)) {
        const meta = obj.chat_metadata as Record<string, unknown>;
        let variables: Record<string, string> | undefined;
        if (meta.variables && typeof meta.variables === 'object' && !Array.isArray(meta.variables)) {
          const cleanVars: Record<string, string> = {};
          for (const [k, v] of Object.entries(meta.variables as Record<string, unknown>).slice(0, 120)) {
            const key = String(k || '').trim().slice(0, 80);
            if (!key || key === '__proto__' || key === 'constructor' || key === 'prototype') continue;
            if (v === undefined || v === null) continue;
            cleanVars[key] = (typeof v === 'string' ? v : JSON.stringify(v)).slice(0, 4_000);
          }
          if (Object.keys(cleanVars).length > 0) variables = cleanVars;
        }
        const notePrompt = typeof meta.note_prompt === 'string' && meta.note_prompt.trim()
          ? meta.note_prompt.trim().slice(0, 4_000)
          : undefined;
        const rawNoteDepth = Number(meta.note_depth);
        const noteDepth = meta.note_depth !== undefined && meta.note_depth !== null && meta.note_depth !== '' && Number.isFinite(rawNoteDepth)
          ? Math.min(20, Math.max(0, Math.round(rawNoteDepth)))
          : undefined;
        const rawNoteInterval = Number(meta.note_interval);
        const noteInterval = meta.note_interval !== undefined && meta.note_interval !== null && meta.note_interval !== '' && Number.isFinite(rawNoteInterval)
          ? Math.min(20, Math.max(1, Math.round(rawNoteInterval)))
          : undefined;
        if (variables || notePrompt !== undefined || noteDepth !== undefined || noteInterval !== undefined) {
          chatMetadata = {
            ...(variables ? { variables } : {}),
            ...(notePrompt !== undefined ? { notePrompt } : {}),
            ...(noteDepth !== undefined ? { noteDepth } : {}),
            ...(noteInterval !== undefined ? { noteInterval } : {}),
          };
        }
      }
      headerMeta = {
        ...(typeof obj.user_name === 'string' && obj.user_name.trim() ? { userName: obj.user_name.trim().slice(0, 60) } : {}),
        ...(typeof obj.character_name === 'string' && obj.character_name.trim() ? { charName: obj.character_name.trim().slice(0, 100) } : {}),
        ...(typeof obj.create_date === 'string' && obj.create_date.trim() ? { createDate: obj.create_date.trim().slice(0, 80) } : {}),
        ...(chatMetadata ? { chatMetadata } : {}),
      };
      continue;
    }

    const extra = obj.extra && typeof obj.extra === 'object' && !Array.isArray(obj.extra)
      ? obj.extra as Record<string, unknown>
      : undefined;
    const ext = jsonlExtension(extra);
    const rawMes = typeof obj.mes === 'string'
      ? obj.mes
      : (typeof obj.content === 'string' ? obj.content : '');
    const parsedImages: string[] = [];
    const pushImg = (v: unknown) => {
      if (parsedImages.length >= 4 || typeof v !== 'string') return;
      const clean = v.trim();
      if (/^(?:data:image\/(?:png|jpe?g|webp|gif|avif);base64,|https?:\/\/)/i.test(clean) && !parsedImages.includes(clean)) {
        parsedImages.push(clean);
      }
    };
    if (Array.isArray(extra?.images)) extra!.images.forEach(pushImg);
    if (typeof extra?.image === 'string') pushImg(extra.image);
    if (Array.isArray(extra?.media)) {
      for (const m of extra!.media as any[]) pushImg(typeof m === 'string' ? m : m?.url);
    }
    const audioLabels = normalizeTavernAudioLabels(ext?.audioLabels);
    const flashImage = normalizeFlashImage(ext?.flashImage);
    const editHistory = normalizeMessageEditHistory(ext?.editHistory);
    const translatedContent = typeof ext?.translatedContent === 'string' ? ext.translatedContent.trim().slice(0, 200_000) : '';
    const translatedThinking = typeof ext?.translatedThinking === 'string' ? ext.translatedThinking.trim().slice(0, 40_000) : '';
    if (!rawMes.trim() && parsedImages.length === 0 && !audioLabels && !flashImage) continue;

    const isUser = obj.is_user === true || obj.role === 'user';
    const isSystem = obj.is_system === true || obj.role === 'system';
    const rawNameLower = typeof obj.name === 'string' ? obj.name.trim().toLowerCase() : '';
    const explicitSystemRole = extra?.ycy_role === 'system' || extra?.is_system_role === true;
    const isSystemRole = explicitSystemRole
      || obj.role === 'system'
      || (isSystem && (!rawNameLower || rawNameLower === 'system') && extra?.is_hidden !== true);
    const role: TavernStoredMessage['role'] = isUser ? 'user' : (isSystemRole ? 'system' : 'assistant');
    const identifiableSystemRole = role === 'system' && (explicitSystemRole || obj.role === 'system' || rawNameLower === 'system');
    const hiddenFromAi = extra?.is_hidden === true
      || obj.hiddenFromAi === true
      || (isSystem && !identifiableSystemRole && extra?.is_hidden !== false);
    const thinking = typeof extra?.reasoning === 'string' && extra.reasoning.trim()
      ? extra.reasoning.trim().slice(0, 40_000)
      : (typeof obj.thinking === 'string' && obj.thinking.trim() ? obj.thinking.trim().slice(0, 40_000) : undefined);

    const candidates = normalizeCandidateReplies(obj.swipes, rawMes.slice(0, 200_000), Number(obj.swipe_id));
    const candidateReplies = candidates?.texts;
    const activeCandidateIndex = candidates?.activeIndex;
    let swipeInfo: TavernStoredMessage['swipeInfo'];
    if (candidates && Array.isArray(obj.swipe_info)) {
      const slots: unknown[] = obj.swipe_info;
      const parsedSwipeInfo = candidates.sourceIndexes.map((index) => {
        const rawMeta = index === undefined ? undefined : slots[index];
        if (!rawMeta || typeof rawMeta !== 'object' || Array.isArray(rawMeta)) return undefined;
        const m = rawMeta as Record<string, unknown>;
        const mExtra = m.extra && typeof m.extra === 'object' && !Array.isArray(m.extra)
          ? m.extra as Record<string, unknown>
          : undefined;
        const slotExt = jsonlExtension(mExtra);
        const slotUsage = normalizeMessageUsage(slotExt?.usage);
        const speakerCardId = cleanJsonlId(slotExt?.speakerCardId, 160);
        const images = Array.isArray(slotExt?.images) ? slotExt.images.filter((url): url is string =>
          typeof url === 'string' && url.length <= 3_000_000 && /^(?:https?:\/\/|data:image\/(?:png|jpe?g|webp|gif|avif);base64,)/i.test(url)).slice(0, 4) : [];
        const mThinking = typeof mExtra?.reasoning === 'string' && mExtra.reasoning.trim()
          ? mExtra.reasoning.trim().slice(0, 40_000)
          : undefined;
        const mModel = typeof mExtra?.model === 'string' && mExtra.model.trim()
          ? mExtra.model.trim().slice(0, 120)
          : undefined;
        const rawMTokens = mExtra?.token_count;
        const mTokens = rawMTokens !== null && rawMTokens !== undefined && rawMTokens !== '' ? Number(rawMTokens) : NaN;
        const validMTokens = Number.isFinite(mTokens) && mTokens > 0 ? Math.round(mTokens) : undefined;
        const mPromptTok = typeof mExtra?.prompt_tokens === 'number' && Number.isFinite(mExtra.prompt_tokens) ? Math.round(mExtra.prompt_tokens) : undefined;
        const mCachedTok = typeof mExtra?.cached_tokens === 'number' && Number.isFinite(mExtra.cached_tokens) ? Math.round(mExtra.cached_tokens) : undefined;
        const mLatency = typeof mExtra?.latency_ms === 'number' && Number.isFinite(mExtra.latency_ms) ? Math.round(mExtra.latency_ms) : undefined;
        const mTps = typeof mExtra?.tokens_per_sec === 'number' && Number.isFinite(mExtra.tokens_per_sec) ? mExtra.tokens_per_sec : undefined;
        const mPinned = mExtra?.pinned === true ? true : undefined;
        const mEmotion = typeof mExtra?.emotion === 'string' && mExtra.emotion.trim() ? mExtra.emotion.trim() as TavernStoredMessage['emotion'] : undefined;
        const mThinkDur = normalizeTavernThinkingDurationMs(mExtra?.reasoning_duration ?? mExtra?.thinking_duration_ms);
        const mTs = parseSendDate(m.send_date, 0);
        const hasUsage = validMTokens !== undefined || mPromptTok !== undefined || mCachedTok !== undefined || mLatency !== undefined || mTps !== undefined;
        if (!mThinking && !mModel && !hasUsage && !mTs && !mPinned && !mEmotion && !mThinkDur && !slotUsage && !speakerCardId && !images.length) return undefined;
        return {
          ...(mThinking ? { thinking: mThinking } : {}),
          ...(mModel ? { model: mModel } : {}),
          ...(mTs > 0 ? { timestamp: mTs } : {}),
          ...(mPinned ? { pinned: true } : {}),
          ...(mEmotion ? { emotion: mEmotion } : {}),
          ...(mThinkDur ? { thinkingDurationMs: mThinkDur } : {}),
          ...(speakerCardId ? { speakerCardId } : {}),
          ...(images.length ? { images } : {}),
          ...(slotUsage ? { usage: slotUsage } : hasUsage ? {
            usage: {
              ...(validMTokens !== undefined ? { completionTokens: validMTokens } : {}),
              ...(mPromptTok !== undefined ? { promptTokens: mPromptTok } : {}),
              ...(mCachedTok !== undefined ? { cachedTokens: mCachedTok } : {}),
              ...(mLatency !== undefined ? { latencyMs: mLatency } : {}),
              ...(mTps !== undefined ? { tokensPerSec: mTps } : {}),
              ...(mModel ? { model: mModel } : {}),
            },
          } : {}),
        };
      });
      if (parsedSwipeInfo.some(Boolean)) swipeInfo = parsedSwipeInfo;
    }

    const selectedMeta = activeCandidateIndex === undefined ? undefined : swipeInfo?.[activeCandidateIndex];
    const displayedThinking = thinking ?? selectedMeta?.thinking;
    const thinkingDurationMs = normalizeTavernThinkingDurationMs(extra?.reasoning_duration ?? extra?.thinking_duration_ms) ?? selectedMeta?.thinkingDurationMs;
    const topModel = typeof extra?.model === 'string' && extra.model.trim()
      ? extra.model.trim().slice(0, 120)
      : undefined;
    const rawTopTokens = extra?.token_count;
    const topTokensNum = rawTopTokens !== null && rawTopTokens !== undefined && rawTopTokens !== '' ? Number(rawTopTokens) : NaN;
    const topUsage = (topModel || (Number.isFinite(topTokensNum) && topTokensNum > 0))
      ? {
          ...(Number.isFinite(topTokensNum) && topTokensNum > 0 ? { completionTokens: Math.round(topTokensNum) } : {}),
          ...(topModel ? { model: topModel } : {}),
        }
      : undefined;
    const resolvedUsage = normalizeMessageUsage(ext?.usage) ?? selectedMeta?.usage ?? topUsage;
    const parsedImageCaptions = normalizeTavernImageCaptions(extra?.image_captions, 4);
    const rawTopName = typeof obj.name === 'string' ? obj.name.trim().slice(0, 60) : '';
    const inferredGroupSpeaker = role === 'assistant'
      && rawTopName
      && (
        Boolean(obj.force_avatar)
        || Boolean(headerMeta?.charName && rawTopName.toLowerCase() !== headerMeta.charName.trim().toLowerCase())
      )
      ? rawTopName
      : undefined;
    const parsedSpeakerName = typeof extra?.speaker_name === 'string' && extra.speaker_name.trim()
      ? extra.speaker_name.trim().slice(0, 60)
      : inferredGroupSpeaker;
    const parsedEmotion = typeof extra?.emotion === 'string' && extra.emotion.trim()
      ? extra.emotion.trim() as TavernStoredMessage['emotion']
      : selectedMeta?.emotion;
    const originalId = cleanJsonlId(ext?.id, 200);
    let id = originalId && !usedIds.has(originalId) ? originalId : `st_jsonl_${i}_${baseTs.toString(36)}`;
    while (id !== originalId && (usedIds.has(id) || reservedIds.has(id))) id += '_';
    usedIds.add(id);
    const speakerCardId = cleanJsonlId(ext?.speakerCardId, 160);
    const persistentRegexRuleKeys = normalizePersistentRegexRuleKeys(ext?.persistentRegexRuleKeys);
    messages.push({
      id,
      ...(speakerCardId ? { speakerCardId } : {}),
      ...(audioLabels ? { audioLabels } : {}),
      ...(persistentRegexRuleKeys ? { persistentRegexRuleKeys } : {}),
      ...(ext?.isOOC === true ? { isOOC: true } : {}),
      role,
      content: rawMes.slice(0, 200_000) || (audioLabels ? '（发送了音频）' : flashImage ? '（发送了场景图）' : ''),
      ...(flashImage ? { flashImage } : {}),
      ...(editHistory ? { editHistory } : {}),
      ...(translatedContent ? { translatedContent } : {}),
      ...(translatedThinking ? { translatedThinking } : {}),
      timestamp: parseSendDate(obj.send_date ?? obj.timestamp, baseTs + i * 1000),
      ...(hiddenFromAi ? { hiddenFromAi: true } : {}),
      ...(typeof extra?.ycy_persistent_regex_key === 'string' && /^\d+:[a-z0-9]{1,7}$/.test(extra.ycy_persistent_regex_key) ? { persistentRegexContentKey: extra.ycy_persistent_regex_key } : {}),
      ...(typeof extra?.private_note === 'string' && extra.private_note.trim() ? { privateNote: extra.private_note.trim().slice(0, 500) } : {}),
      ...(extra?.pinned_to_context === true ? { pinnedToContext: true } : {}),
      ...(parsedImages.length > 0 ? { images: parsedImages } : {}),
      ...(parsedImageCaptions && parsedImageCaptions.length > 0 ? { imageCaptions: parsedImageCaptions } : {}),
      ...(parsedSpeakerName ? { speakerName: parsedSpeakerName } : {}),
      ...(parsedEmotion ? { emotion: parsedEmotion } : {}),
      ...(displayedThinking ? { thinking: displayedThinking } : {}),
      ...(thinkingDurationMs !== undefined ? { thinkingDurationMs } : {}),
      ...(resolvedUsage ? { usage: resolvedUsage } : {}),
      ...(candidateReplies ? { candidateReplies } : {}),
      ...(typeof activeCandidateIndex === 'number' && activeCandidateIndex >= 0 ? { activeCandidateIndex } : {}),
      ...(swipeInfo ? { swipeInfo } : {}),
    });
  }

  return { messages, headerMeta };
};

/**
 * 导出兼容 SillyTavern 直接导入的标准 `.jsonl` 对话文件。
 */
export const exportSillyTavernJsonl = (
  card: Pick<TavernCharacterCard, 'name'>,
  userName: string,
  messages: TavernStoredMessage[],
  chatMeta?: SillyTavernJsonlChatMetadata,
): string => {
  const safeUser = (userName || '旅人').trim();
  const safeChar = (card.name || 'Character').trim();
  const header = {
    user_name: safeUser,
    character_name: safeChar,
    create_date: new Date().toISOString(),
    chat_metadata: {
      exported_from: 'yiciyuan_tavern',
      ...(chatMeta?.variables && Object.keys(chatMeta.variables).length > 0 ? { variables: chatMeta.variables } : {}),
      ...(chatMeta?.notePrompt !== undefined && chatMeta.notePrompt.trim() ? { note_prompt: chatMeta.notePrompt.trim() } : {}),
      ...(chatMeta?.noteDepth !== undefined ? { note_depth: chatMeta.noteDepth } : {}),
      ...(chatMeta?.noteInterval !== undefined ? { note_interval: chatMeta.noteInterval } : {}),
    },
  };
  const lines: string[] = [JSON.stringify(header)];
  for (const msg of messages) {
    const isUser = msg.role === 'user';
    const swipes = msg.candidateReplies && msg.candidateReplies.length >= 2
      ? msg.candidateReplies
      : [msg.content];
    const swipeId = typeof msg.activeCandidateIndex === 'number' && msg.activeCandidateIndex >= 0 && msg.activeCandidateIndex < swipes.length
      ? msg.activeCandidateIndex
      : 0;
    const extra: Record<string, unknown> = { ycy_v1: { id: msg.id, speakerCardId: msg.speakerCardId, usage: msg.usage, isOOC: msg.isOOC,
      audioLabels: normalizeTavernAudioLabels(msg.audioLabels),
      flashImage: normalizeFlashImage(msg.flashImage),
      editHistory: normalizeMessageEditHistory(msg.editHistory),
      translatedContent: msg.translatedContent?.slice(0, 200_000),
      translatedThinking: msg.translatedThinking?.slice(0, 40_000),
      persistentRegexRuleKeys: normalizePersistentRegexRuleKeys(msg.persistentRegexRuleKeys),
    } };
    if (msg.thinking) extra.reasoning = msg.thinking;
    const thinkingDurationMs = normalizeTavernThinkingDurationMs(msg.thinkingDurationMs);
    if (thinkingDurationMs !== undefined) {
      extra.reasoning_duration = thinkingDurationMs;
      extra.thinking_duration_ms = thinkingDurationMs;
    }
    if (msg.role === 'system') extra.ycy_role = 'system';
    if (msg.hiddenFromAi) extra.is_hidden = true;
    else if (msg.role === 'system') extra.is_hidden = false;
    if (msg.persistentRegexContentKey) extra.ycy_persistent_regex_key = msg.persistentRegexContentKey;
    if (msg.privateNote) extra.private_note = msg.privateNote;
    if (msg.pinnedToContext) extra.pinned_to_context = true;
    if (msg.images && msg.images.length > 0) {
      extra.image = msg.images[0];
      extra.images = msg.images.slice(0, 4);
    }
    if (msg.imageCaptions && msg.imageCaptions.length > 0) extra.image_captions = msg.imageCaptions.slice(0, 4);
    if (msg.speakerName) extra.speaker_name = msg.speakerName;
    if (msg.emotion) extra.emotion = msg.emotion;
    if (msg.usage?.model) extra.model = msg.usage.model;
    if (msg.usage?.completionTokens) extra.token_count = msg.usage.completionTokens;
    const swipeInfo = msg.swipeInfo && msg.swipeInfo.length > 0
      ? swipes.map((_, idx) => {
          const meta = msg.swipeInfo?.[idx];
          if (!meta) return {};
          const mExtra: Record<string, unknown> = { ycy_v1: { speakerCardId: meta.speakerCardId, usage: meta.usage, images: meta.images } };
          if (meta.thinking) mExtra.reasoning = meta.thinking;
          if (meta.model || meta.usage?.model) mExtra.model = meta.model || meta.usage?.model;
          if (meta.usage?.completionTokens) mExtra.token_count = meta.usage.completionTokens;
          if (meta.usage?.promptTokens) mExtra.prompt_tokens = meta.usage.promptTokens;
          if (meta.usage?.cachedTokens) mExtra.cached_tokens = meta.usage.cachedTokens;
          if (meta.usage?.latencyMs) mExtra.latency_ms = meta.usage.latencyMs;
          if (meta.usage?.tokensPerSec) mExtra.tokens_per_sec = meta.usage.tokensPerSec;
          if (meta.pinned) mExtra.pinned = true;
          if (meta.emotion) mExtra.emotion = meta.emotion;
          const slotDuration = normalizeTavernThinkingDurationMs(meta.thinkingDurationMs);
          if (slotDuration !== undefined) {
            mExtra.reasoning_duration = slotDuration;
            mExtra.thinking_duration_ms = slotDuration;
          }
          return {
            ...(meta.timestamp !== undefined ? { send_date: safeIsoDate(meta.timestamp) } : {}),
            ...(Object.keys(mExtra).length > 0 ? { extra: mExtra } : {}),
          };
        })
      : undefined;
    lines.push(JSON.stringify({
      name: msg.speakerName || (msg.role === 'system' ? '' : (isUser ? safeUser : safeChar)),
      is_user: isUser,
      is_system: msg.role === 'system' || msg.hiddenFromAi === true,
      send_date: safeIsoDate(msg.timestamp),
      mes: msg.content,
      swipes,
      swipe_id: swipeId,
      ...(swipeInfo ? { swipe_info: swipeInfo } : {}),
      extra,
    }));
  }
  return lines.join('\n');
};

const escapeHtmlStory = (text: string): string => (
  String(text || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
);

/**
 * ST 1.19 `chats.js` 可读故事小说导出（Markdown / TXT / 独立精美 HTML 剧本格式）：
 * 自动过滤对 AI 隐藏的楼层，按角色昵称优雅排版，便于阅读、归档或分享。
 */
export const exportTavernChatAsStory = (
  card: Pick<TavernCharacterCard, 'id' | 'name' | 'nickname'>,
  userName: string,
  messages: Array<Pick<TavernStoredMessage, 'role' | 'content' | 'timestamp' | 'hiddenFromAi' | 'speakerCardId'>>,
  format: 'markdown' | 'txt' | 'html' = 'markdown',
  speakerNameMap?: Record<string, string>,
): string => {
  const safeUser = (userName || '旅人').trim();
  const safeChar = (card.nickname || card.name || '角色').trim();
  const visible = messages
    .filter((m) => !m.hiddenFromAi && typeof m.content === 'string')
    .map((m) => ({
      ...m,
      cleanContent: immersiveBodyText(m.content).trim(),
    }))
    .filter((m) => m.cleanContent.length > 0);
  const dateStr = new Date().toISOString().slice(0, 10);

  if (format === 'html') {
    const blocks = visible.map((m, idx) => {
      const isUser = m.role === 'user';
      const isSystem = m.role === 'system';
      const speaker = isUser
        ? safeUser
        : isSystem
          ? '旁白'
          : (m.speakerCardId && speakerNameMap?.[m.speakerCardId]) || safeChar;
      const clean = m.cleanContent;
      const paragraphs = clean
        .split(/\n{2,}/)
        .map((p) => `<p>${escapeHtmlStory(p).replace(/\n/g, '<br/>')}</p>`)
        .join('');
      const cls = isUser ? 'msg user' : isSystem ? 'msg sys' : 'msg char';
      const timeStr = safeLocaleDate(m.timestamp);
      return `<article class="${cls}"><header><span class="speaker">${escapeHtmlStory(speaker)}</span><span class="meta">#${idx + 1}${timeStr ? ` · ${escapeHtmlStory(timeStr)}` : ''}</span></header><div class="body">${paragraphs}</div></article>`;
    }).join('\n');
    return `<!DOCTYPE html>
<html lang="zh-CN">
<head>
<meta charset="utf-8"/>
<meta name="viewport" content="width=device-width,initial-scale=1"/>
<title>${escapeHtmlStory(safeChar)} · 对话故事集</title>
<style>
:root{--bg:#fdf8fa;--card:#ffffff;--text:#1e293b;--muted:#64748b;--accent:#db2777;--user-bg:#fff1f5;--border:#f1dbe5;}
@media(prefers-color-scheme:dark){:root{--bg:#120d14;--card:#1d1620;--text:#f1f5f9;--muted:#94a3b8;--accent:#f472b6;--user-bg:#2a1724;--border:#352436;}}
*{box-sizing:border-box}body{margin:0;background:var(--bg);color:var(--text);font:15px/1.8 -apple-system,BlinkMacSystemFont,"PingFang SC","Microsoft YaHei",sans-serif;padding:24px 14px 48px}
main{max-width:760px;margin:0 auto}.hero{border-bottom:1px solid var(--border);padding-bottom:14px;margin-bottom:22px}.hero h1{margin:0 0 6px;font-size:22px;color:var(--accent)}.hero p{margin:0;color:var(--muted);font-size:13px}
.msg{background:var(--card);border:1px solid var(--border);border-radius:16px;padding:14px 18px;margin-bottom:14px}.msg.user{background:var(--user-bg)}.msg.sys{opacity:.85;font-style:italic}
.msg header{display:flex;justify-content:space-between;align-items:baseline;margin-bottom:8px;gap:8px}.speaker{font-weight:700;color:var(--accent);font-size:14px}.meta{color:var(--muted);font-size:12px}
.body p{margin:0 0 10px}.body p:last-child{margin-bottom:0}
</style>
</head>
<body><main><section class="hero"><h1>${escapeHtmlStory(safeChar)} · 对话故事集</h1><p>玩家：${escapeHtmlStory(safeUser)} · 导出日期：${escapeHtmlStory(dateStr)} · 共 ${visible.length} 幕</p></section>${blocks}</main></body>
</html>`;
  }

  if (format === 'txt') {
    const header = `《${safeChar} · 对话故事集》\n导出日期：${dateStr} · 共 ${visible.length} 段\n${'='.repeat(36)}\n`;
    const body = visible.map((m) => {
      const speaker = m.role === 'user'
        ? safeUser
        : m.role === 'system'
          ? '【旁白】'
          : (m.speakerCardId && speakerNameMap?.[m.speakerCardId]) || safeChar;
      return `【${speaker}】\n${m.cleanContent}`;
    }).join('\n\n---\n\n');
    return `${header}\n${body}\n`;
  }

  const header = `# ${safeChar} · 故事剧本\n\n> 导出日期：${dateStr} · 玩家：${safeUser} · 共 ${visible.length} 幕\n`;
  const body = visible.map((m) => {
    const speaker = m.role === 'user'
      ? safeUser
      : m.role === 'system'
        ? '旁白'
        : (m.speakerCardId && speakerNameMap?.[m.speakerCardId]) || safeChar;
    return `### ${speaker}\n\n${m.cleanContent}`;
  }).join('\n\n---\n\n');
  return `${header}\n${body}\n`;
};

// ============================================================
// ST 多平台聊天记录导入转换器（SillyTavern JSONL / ChatGPT / Character.AI / OpenAI Messages）
// ============================================================

export type UniversalChatImportFormat =
  | 'sillytavern_jsonl'
  | 'chatgpt_json'
  | 'character_ai_json'
  | 'openai_messages_json'
  | 'unknown';

export interface UniversalChatImportResult {
  messages: TavernStoredMessage[];
  detectedFormat: UniversalChatImportFormat;
  headerMeta?: ParsedSillyTavernJsonl['headerMeta'];
  warnings: string[];
}

const extractChatGptMappingMessages = (conv: Record<string, unknown>): TavernStoredMessage[] => {
  const mapping = conv.mapping;
  if (!mapping || typeof mapping !== 'object' || Array.isArray(mapping)) return [];
  const nodeMap = mapping as Record<string, Record<string, unknown>>;
  const chain: Array<Record<string, unknown>> = [];
  const currentId = typeof conv.current_node === 'string' ? conv.current_node : '';
  const visited = new Set<string>();

  if (currentId && nodeMap[currentId]) {
    let cursor: string | undefined = currentId;
    while (cursor && nodeMap[cursor] && !visited.has(cursor)) {
      visited.add(cursor);
      const currentNode: Record<string, unknown> = nodeMap[cursor];
      chain.push(currentNode);
      const parentVal: unknown = currentNode.parent;
      cursor = typeof parentVal === 'string' ? parentVal : undefined;
    }
    chain.reverse();
  } else {
    for (const node of Object.values(nodeMap)) {
      if (node && typeof node === 'object') chain.push(node);
    }
  }

  const out: TavernStoredMessage[] = [];
  const baseTs = Date.now() - chain.length * 1000;
  for (let i = 0; i < chain.length; i += 1) {
    const msg = chain[i].message;
    if (!msg || typeof msg !== 'object' || Array.isArray(msg)) continue;
    const m = msg as Record<string, unknown>;
    const author = m.author && typeof m.author === 'object' ? m.author as Record<string, unknown> : {};
    const rawRole = String(author.role || '').toLowerCase();
    if (rawRole !== 'user' && rawRole !== 'assistant' && rawRole !== 'system') continue;
    const contentObj = m.content && typeof m.content === 'object' ? m.content as Record<string, unknown> : {};
    const parts = Array.isArray(contentObj.parts)
      ? contentObj.parts.filter((p): p is string => typeof p === 'string').join('\n').trim()
      : (typeof contentObj.text === 'string' ? contentObj.text.trim() : '');
    if (!parts) continue;
    const createTime = typeof m.create_time === 'number' && Number.isFinite(m.create_time) && m.create_time > 0
      ? Math.round(m.create_time * 1000)
      : baseTs + i * 1000;
    out.push({
      id: `chatgpt_${i}_${Date.now().toString(36)}`,
      role: rawRole as TavernStoredMessage['role'],
      content: parts.slice(0, 200_000),
      timestamp: createTime,
    });
  }
  return out;
};

const extractCharacterAiMessages = (raw: Record<string, unknown>): { messages: TavernStoredMessage[]; charName?: string } => {
  const out: TavernStoredMessage[] = [];
  const charName = typeof raw.character_name === 'string'
    ? raw.character_name
    : (typeof (raw.info as Record<string, unknown> | undefined)?.character_name === 'string'
        ? String((raw.info as Record<string, unknown>).character_name)
        : undefined);

  // 新版 Character.AI `turns` 格式
  const turns = Array.isArray(raw.turns) ? raw.turns : null;
  if (turns) {
    const baseTs = Date.now() - turns.length * 1000;
    turns.forEach((turn, idx) => {
      if (!turn || typeof turn !== 'object') return;
      const t = turn as Record<string, unknown>;
      const author = t.author && typeof t.author === 'object' ? t.author as Record<string, unknown> : {};
      const isHuman = author.is_human === true;
      const candidates = Array.isArray(t.candidates) ? t.candidates : [];
      const texts = candidates
        .map((c) => (c && typeof c === 'object' && typeof (c as Record<string, unknown>).raw_content === 'string'
          ? String((c as Record<string, unknown>).raw_content).trim()
          : ''))
        .filter(Boolean);
      const primary = texts[0] || '';
      if (!primary) return;
      out.push({
        id: `cai_turn_${idx}_${Date.now().toString(36)}`,
        role: isHuman ? 'user' : 'assistant',
        content: primary.slice(0, 200_000),
        timestamp: parseSendDate(t.create_time, baseTs + idx * 1000),
        ...(texts.length >= 2 ? { candidateReplies: texts, activeCandidateIndex: 0 } : {}),
      });
    });
    return { messages: out, charName };
  }

  // 旧版 Character.AI `histories[].msgs` 或顶层 `msgs`
  const histories = Array.isArray(raw.histories) ? raw.histories : [];
  const msgsList = Array.isArray(raw.msgs)
    ? raw.msgs
    : (histories[0] && typeof histories[0] === 'object' && Array.isArray((histories[0] as Record<string, unknown>).msgs)
        ? (histories[0] as Record<string, unknown>).msgs as unknown[]
        : []);
  const baseTs = Date.now() - msgsList.length * 1000;
  msgsList.forEach((entry, idx) => {
    if (!entry || typeof entry !== 'object') return;
    const e = entry as Record<string, unknown>;
    const text = typeof e.text === 'string' ? e.text.trim() : '';
    if (!text) return;
    const src = e.src && typeof e.src === 'object' ? e.src as Record<string, unknown> : {};
    const isHuman = src.is_human === true || e.is_human === true;
    out.push({
      id: `cai_msg_${idx}_${Date.now().toString(36)}`,
      role: isHuman ? 'user' : 'assistant',
      content: text.slice(0, 200_000),
      timestamp: parseSendDate(e.created, baseTs + idx * 1000),
    });
  });
  return { messages: out, charName };
};

/**
 * 通用多平台聊天记录导入器（自动识别格式 + 损坏行容错计数）：
 * 支持：
 * 1. SillyTavern `.jsonl`（含 ST 1.19 损坏首行/尾行容错）
 * 2. ChatGPT 导出 JSON（单会话或 `conversations.json` 数组）
 * 3. Character.AI 导出 JSON（`turns` / `histories.msgs` / `msgs`）
 * 4. 标准 OpenAI / Claude 消息数组（`[{ role, content }]` 或 `{ messages: [...] }`）
 */
export const parseUniversalChatImport = (rawText: string, fileName?: string): UniversalChatImportResult => {
  const warnings: string[] = [];
  if (typeof rawText !== 'string' || !rawText.trim()) {
    return { messages: [], detectedFormat: 'unknown', warnings: ['文件内容为空'] };
  }
  const trimmed = rawText.replace(/^\uFEFF/, '').trim();
  const isJsonlExt = String(fileName || '').toLowerCase().endsWith('.jsonl');

  // 1. 尝试整体 JSON 解析（ChatGPT / Character.AI / OpenAI Messages）
  if (!isJsonlExt && (trimmed.startsWith('{') || trimmed.startsWith('['))) {
    try {
      const parsed: unknown = JSON.parse(trimmed);

      // 1a. ChatGPT 单会话或 conversations.json 数组
      if (Array.isArray(parsed) && parsed.length > 0 && parsed[0] && typeof parsed[0] === 'object' && 'mapping' in (parsed[0] as Record<string, unknown>)) {
        const firstConv = parsed[0] as Record<string, unknown>;
        const messages = extractChatGptMappingMessages(firstConv);
        if (parsed.length > 1) warnings.push(`检测到 ChatGPT 导出包含 ${parsed.length} 条会话，已自动导入第 1 条`);
        if (messages.length > 0) {
          return {
            messages,
            detectedFormat: 'chatgpt_json',
            headerMeta: { charName: typeof firstConv.title === 'string' ? firstConv.title.slice(0, 80) : 'ChatGPT' },
            warnings,
          };
        }
      }
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed) && 'mapping' in (parsed as Record<string, unknown>)) {
        const conv = parsed as Record<string, unknown>;
        const messages = extractChatGptMappingMessages(conv);
        if (messages.length > 0) {
          return {
            messages,
            detectedFormat: 'chatgpt_json',
            headerMeta: { charName: typeof conv.title === 'string' ? conv.title.slice(0, 80) : 'ChatGPT' },
            warnings,
          };
        }
      }

      // 1b. Character.AI JSON
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        const obj = parsed as Record<string, unknown>;
        if (Array.isArray(obj.turns) || Array.isArray(obj.histories) || Array.isArray(obj.msgs)) {
          const cai = extractCharacterAiMessages(obj);
          if (cai.messages.length > 0) {
            return {
              messages: cai.messages,
              detectedFormat: 'character_ai_json',
              headerMeta: cai.charName ? { charName: cai.charName } : undefined,
              warnings,
            };
          }
        }
      }

      // 1c. OpenAI / Anthropic Messages 数组
      const msgArray = Array.isArray(parsed)
        ? parsed
        : (parsed && typeof parsed === 'object' && Array.isArray((parsed as Record<string, unknown>).messages)
            ? (parsed as Record<string, unknown>).messages as unknown[]
            : null);
      if (msgArray && msgArray.length > 0) {
        const baseTs = Date.now() - msgArray.length * 1000;
        const messages: TavernStoredMessage[] = [];
        msgArray.forEach((item, idx) => {
          if (!item || typeof item !== 'object' || Array.isArray(item)) return;
          const m = item as Record<string, unknown>;
          const role = m.role === 'user' || m.role === 'assistant' || m.role === 'system' ? m.role : null;
          const content = typeof m.content === 'string'
            ? m.content.trim()
            : (Array.isArray(m.content)
                ? m.content
                    .map((block) => (block && typeof block === 'object' && typeof (block as Record<string, unknown>).text === 'string'
                      ? String((block as Record<string, unknown>).text)
                      : ''))
                    .filter(Boolean)
                    .join('\n')
                    .trim()
                : '');
          if (!role || !content) return;
          messages.push({
            id: `oai_msg_${idx}_${Date.now().toString(36)}`,
            role,
            content: content.slice(0, 200_000),
            timestamp: parseSendDate(m.timestamp ?? m.created_at, baseTs + idx * 1000),
          });
        });
        if (messages.length > 0) {
          return { messages, detectedFormat: 'openai_messages_json', warnings };
        }
      }
    } catch {
      // 不是完整单一 JSON，继续走 JSONL 逐行容错解析
    }
  }

  // 2. SillyTavern `.jsonl` 逐行容错解析（ST 1.19 损坏行统计）
  const lines = trimmed.split(/\r?\n/).map((line) => line.trim()).filter(Boolean);
  let brokenLines = 0;
  for (const line of lines) {
    try {
      JSON.parse(line);
    } catch {
      brokenLines += 1;
    }
  }
  if (brokenLines > 0) {
    warnings.push(`检测到 ${brokenLines} 行损坏或截断的 JSONL 记录，已容错跳过`);
  }
  const stParsed = parseSillyTavernJsonl(trimmed);
  if (stParsed.messages.length > 0) {
    return {
      messages: stParsed.messages,
      detectedFormat: 'sillytavern_jsonl',
      headerMeta: stParsed.headerMeta,
      warnings,
    };
  }
  return { messages: [], detectedFormat: 'unknown', warnings };
};
