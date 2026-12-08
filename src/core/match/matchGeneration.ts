import type { ChatMessage, LLMConfig } from '../../types';
import { LLMClient, type LlmSendRuntimeOptions } from '../ai/llmClient';
import { compileTavernJailbreakPayload, loadTavernJailbreakConfig, processReplyWithJailbreakPreset, resolveActiveTavernJailbreakPreset } from '../tavern/tavernJailbreak';
import { buildTavernPlayerPromptContext } from '../tavern/tavernPlayerPresets';
import { parseTavernReplySuggestions } from '../tavern/tavernReplySuggestions';
import { stripThinkingArtifacts } from '../tavern/tavernTextSanitizer';
import { MATCH_SCENE_STARTERS, type MatchProfile } from './matchProfiles';
import {
  normalizeMatchSampleReplies, matchReactionContext, formatMatchPromptMessage, buildMatchAuxiliaryContext, buildMatchMacroPrivacy, buildMatchSystemParts, formatMatchReply, loadMatchImage, loadMatchSettings, mergeMatchAssistantBubbles,
  resolveEffectiveMatchJailbreak, resolveMatchLlmRuntime, type MatchReplyOptions, type MatchReplyResult, type MatchRoom, type MatchSelfieSpec,
} from './matchRooms';

export const generateMatchReplyRich = async (
  profile: MatchProfile,
  thread: MatchRoom,
  config: LLMConfig,
  signal: AbortSignal,
  options?: MatchReplyOptions,
): Promise<MatchReplyResult> => {
  const globalSettings = options?.globalSettings ?? loadMatchSettings();
  const trigger = options?.trigger ?? 'normal';
  const historyLimit = globalSettings.historyMessages ?? 24;
  const effectiveProfileId = thread.settings?.connectionProfileId || globalSettings.connectionProfileId;
  const runtime = await resolveMatchLlmRuntime(config, effectiveProfileId, options?.connectionProfiles);
  const sourceMessages = options?.overrideMessages ?? thread.messages;

  // 严格保留手动生图消息（无 aiImageContext）不传给聊天模型的隐私契约
  const history = sourceMessages
    .filter(message => !message.bookmarkOnly && !message.callMeta && (message.imageKind !== 'generated' || Boolean(message.aiImageContext)));
  const last = history.at(-1);

  if (!runtime.isConfigured) {
    if (options?.requireConfiguredModel) throw new Error("所选模型通道不可用");
    if (last?.imageKind === 'upload') {
      return {
        reply: '当前是示例模式，我还看不了图片。连接支持看图的聊天模型后就可以发图给我。',
        toolCalls: [],
      };
    }
    const index = Math.max(
      0,
      sourceMessages.filter(message => !message.bookmarkOnly && message.role === 'assistant' && message.imageKind !== 'generated').length - 1,
    );
    const sample = profile.sampleReplies[index % profile.sampleReplies.length];
    return { reply: sample, toolCalls: [] };
  }

  let tavernPlayerContext = options?.tavernPlayerContext ?? '';
  if (!tavernPlayerContext && globalSettings.useTavernPersona) {
    try {
      const { TavernStore } = await import('../tavern/tavernData');
      const playerProfile = TavernStore.getInstance().getPlayerProfile();
      tavernPlayerContext = buildTavernPlayerPromptContext(playerProfile);
    } catch {}
  }

  const parts = buildMatchSystemParts(
    profile,
    thread,
    globalSettings,
    tavernPlayerContext,
    last?.imageKind === 'upload',
    trigger,
    options?.directorNote,
  );

  const image = last?.imageKind === 'upload' ? await loadMatchImage(last.id) : null;
  if (last?.imageKind === 'upload' && !image) throw new Error('原图片已不可读取，请重新发送。');

  const outgoingBase = mergeMatchAssistantBubbles(history.slice(-120).map((message): ChatMessage => {
    if (message.imageKind === 'generated' && message.aiImageContext) {
      return {
        id: message.id,
        role: 'assistant',
        content: message.content
          ? `${message.content}\n（你随手发给对方一张照片：${message.aiImageContext}）`
          : `（你发给对方一张照片：${message.aiImageContext}）`,
        timestamp: message.timestamp,
      };
    }
    return {
      id: message.id,
      role: message.role,
      content: formatMatchPromptMessage(message, message.id === last?.id),
      timestamp: message.timestamp,
      // The LLM client only includes images on the last user turn as well.
      ...(image && message.id === last?.id ? { images: [image] } : {}),
    };
  })).slice(-historyLimit);

  if (trigger === 'continue' && outgoingBase.at(-1)?.role === 'assistant') {
    outgoingBase.push({
      id: `match_continue_${Date.now()}`,
      role: 'user',
      content: '（继续往下说，再给我发一条）',
      timestamp: Date.now(),
    });
  }

  const reaction = trigger === 'normal' ? matchReactionContext(history) : '';
  const latestTalk = outgoingBase.at(-1);
  if (reaction && latestTalk?.role === 'user') latestTalk.content += '\n' + reaction;

  const jbConfig = options?.jailbreakConfig ?? loadTavernJailbreakConfig();
  const effectiveJb = resolveEffectiveMatchJailbreak(
    jbConfig,
    thread.settings,
    globalSettings,
    runtime.llmConfig.model,
  );

  // 硬件工具默认严格关闭；只有房间显式开启且未触发急停锁时才授予限时硬件控制能力
  const hardwareEnabled = Boolean(!last?.quizMeta && !last?.gift && !last?.fateMeta && thread.settings?.hardwareEnabled && !options?.emergencyLocked && !options?.getEmergencyLocked?.());
  const preserveActions = parts.narrativeStyle === 'immersive';

  if (effectiveJb.enabled) {
    const lastUserMsg = [...outgoingBase].reverse().find(m => m.role === 'user')?.content || '';
    const lastCharMsg = [...outgoingBase].reverse().find(m => m.role === 'assistant')?.content || '';
    const compiled = compileTavernJailbreakPayload({
      systemPrompt: parts.systemPrompt,
      messages: outgoingBase.map(m => ({
        id: m.id,
        role: m.role,
        content: m.content,
        images: m.images,
        timestamp: m.timestamp,
      })),
      config: effectiveJb.effectiveConfig,
      macroContext: {
        char: profile.name,
        user: parts.userName,
        ...buildMatchMacroPrivacy(),
        description: `${profile.age}岁 · ${profile.presentation ?? profile.gender} · ${profile.style} · ${profile.voice}`,
        personality: profile.voice,
        scenario: profile.scene,
        lastMessage: outgoingBase.at(-1)?.content || '',
        lastUserMessage: lastUserMsg,
        lastCharMessage: lastCharMsg,
      },
      currentModelId: runtime.llmConfig.model,
      trigger,
      markerSlots: {
        char_card: parts.charCardSlot,
        player_profile: parts.playerProfileSlot || undefined,
        memory: parts.memorySlot || undefined,
      },
    });

    const activePreset = resolveActiveTavernJailbreakPreset(
      effectiveJb.effectiveConfig,
      runtime.llmConfig.model,
    ).preset;
    const samplers = activePreset?.importedSamplers;

    const effectiveMaxTokens = samplers?.maxTokens
      ? Math.min(4096, Math.max(256, Math.round(samplers.maxTokens)))
      : (preserveActions ? 1200 : 900);

    const effectiveConfig: LLMConfig = {
      ...runtime.llmConfig,
      ...(samplers?.temperature !== undefined ? { temperature: samplers.temperature } : {}),
    };

    const client = new LLMClient(effectiveConfig, {
      hardwareToolsEnabled: hardwareEnabled,
      authorizeHardwareTool: () => Boolean(hardwareEnabled && !options?.getEmergencyLocked?.()),
      generation: {
        ...runtime.generationOptions,
        maxTokens: effectiveMaxTokens,
        historyMessages: Math.max(historyLimit, compiled.messages.length),
        ...(samplers?.topP !== undefined ? { topP: samplers.topP } : {}),
        ...(samplers?.frequencyPenalty !== undefined ? { frequencyPenalty: samplers.frequencyPenalty } : {}),
        ...(samplers?.presencePenalty !== undefined ? { presencePenalty: samplers.presencePenalty } : {}),
        ...(samplers?.topK !== undefined ? { topK: samplers.topK } : {}),
        ...(samplers?.minP !== undefined ? { minP: samplers.minP } : {}),
        ...(samplers?.repetitionPenalty !== undefined ? { repetitionPenalty: samplers.repetitionPenalty } : {}),
        ...(samplers?.seed !== undefined ? { seed: samplers.seed } : {}),
      },
    });

    const runtimeOptions: LlmSendRuntimeOptions = {
      forceCustomSystemPrompt: true,
      assistantPrefill: compiled.activePrefillText,
      hiddenOutputTags: compiled.stripTags,
      stop: compiled.stopStrings,
      historyMessages: Math.max(1, compiled.messages.length),
      singleUserMode: compiled.postProcessing === 'single_user',
    };

    const compiledMessages: ChatMessage[] = compiled.messages.map((m, idx) => ({
      id: m.id || `jb_m_${Date.now()}_${idx}`,
      role: m.role,
      content: m.content,
      images: m.images,
      timestamp: m.timestamp || Date.now(),
    }));

    const { reply, toolLogs } = await client.sendMessage(
      compiledMessages,
      [],
      compiled.systemPrompt,
      signal,
      options?.onStream
        ? (partialText) => {
            const processed = processReplyWithJailbreakPreset(partialText, compiled, true);
            const cleaned = formatMatchReply(processed, profile.name, { preserveActions });
            if (cleaned) options.onStream?.(cleaned);
          }
        : undefined,
      runtimeOptions,
    );

    const processedFinal = processReplyWithJailbreakPreset(reply, compiled, false);
    const message = formatMatchReply(processedFinal, profile.name, { preserveActions })
      || formatMatchReply(reply, profile.name, { preserveActions });
    if (!message) throw new Error('AI 没有返回可用的消息');
    return {
      reply: message,
      toolCalls: toolLogs,
      usedJailbreakPreset: compiled.activePresetName,
      usedModel: runtime.llmConfig.model,
    };
  }

  const client = new LLMClient(runtime.llmConfig, {
    hardwareToolsEnabled: hardwareEnabled,
    authorizeHardwareTool: () => Boolean(hardwareEnabled && !options?.getEmergencyLocked?.()),
    generation: {
      ...runtime.generationOptions,
      maxTokens: preserveActions ? 1000 : 720,
      historyMessages: Math.max(historyLimit, outgoingBase.length),
    },
  });

  const { reply, toolLogs } = await client.sendMessage(
    outgoingBase,
    [],
    parts.systemPrompt,
    signal,
    options?.onStream
      ? (partialText) => {
          const cleaned = formatMatchReply(partialText, profile.name, { preserveActions });
          if (cleaned) options.onStream?.(cleaned);
        }
      : undefined,
  );
  const message = formatMatchReply(reply, profile.name, { preserveActions });
  if (!message) throw new Error('AI 没有返回可用的消息');
  return {
    reply: message,
    toolCalls: toolLogs,
    usedModel: runtime.llmConfig.model,
  };
};

export const generateMatchReply = async (
  profile: MatchProfile,
  thread: MatchRoom,
  config: LLMConfig,
  signal: AbortSignal,
  options?: MatchReplyOptions,
): Promise<string> => {
  const result = await generateMatchReplyRich(profile, thread, config, signal, options);
  return result.reply;
};

export const generateMatchReplySuggestions = async (
  profile: MatchProfile,
  thread: MatchRoom,
  config: LLMConfig,
  signal: AbortSignal,
  options?: Pick<MatchReplyOptions, 'globalSettings' | 'connectionProfiles'>,
): Promise<string[]> => {
  const globalSettings = options?.globalSettings ?? loadMatchSettings();
  const effectiveProfileId = thread.settings?.connectionProfileId || globalSettings.connectionProfileId;
  const runtime = await resolveMatchLlmRuntime(config, effectiveProfileId, options?.connectionProfiles);
  const starters = MATCH_SCENE_STARTERS[profile.style];
  if (!runtime.isConfigured) {
    return [...starters];
  }
  const recent = buildMatchAuxiliaryContext(profile, thread, 8);

  const prompt = [
    `你在帮用户构思与匹配对象「${profile.name}」（风格：${profile.style}，场景：${profile.scene}）的下一句私聊回复。`,
    '请根据最近对话，给出 3 条自然、口语化、可直接发出去的下一句回复（10–45 字，分别偏向：1.直球回应 2.暧昧拉扯 3.轻松调侃）。',
    '不要替对方说话，不要解释，不要生成设备指令。只输出 JSON 字符串数组，例如：["第一句","第二句","第三句"]。',
  ].join('\n');

  const client = new LLMClient(runtime.llmConfig, {
    hardwareToolsEnabled: false,
    generation: { ...runtime.generationOptions, maxTokens: 280, historyMessages: 4 },
  });
  try {
    const { reply } = await client.sendMessage(
      [{ id: `suggest_${Date.now()}`, role: 'user', content: recent || `开场：${profile.opener}`, timestamp: Date.now() }],
      [],
      prompt,
      signal,
    );
    const parsed = parseTavernReplySuggestions(reply).slice(0, 3);
    return parsed.length > 0 ? parsed : [...starters];
  } catch {
    if (signal.aborted) throw new Error('已取消生成建议');
    return [...starters];
  }
};

export const summarizeMatchRoomMemory = async (
  profile: MatchProfile,
  thread: MatchRoom,
  config: LLMConfig,
  signal: AbortSignal,
  options?: Pick<MatchReplyOptions, 'globalSettings' | 'connectionProfiles'>,
): Promise<string[]> => {
  const globalSettings = options?.globalSettings ?? loadMatchSettings();
  const effectiveProfileId = thread.settings?.connectionProfileId || globalSettings.connectionProfileId;
  const runtime = await resolveMatchLlmRuntime(config, effectiveProfileId, options?.connectionProfiles);

  const textMessages = thread.messages
    .filter(m => !m.callMeta && !m.bookmarkOnly && (m.imageKind !== 'generated' || Boolean(m.aiImageContext)) && m.content.trim())
    .slice(-36);
  if (textMessages.length < 3) return [];

  if (!runtime.isConfigured) {
    const userLines = textMessages.filter(m => m.role === 'user').slice(-3).map(m => m.content.slice(0, 40));
    return userLines.length > 0
      ? [`最近聊到：${userLines.join(' / ')}`]
      : [];
  }

  const transcript = textMessages
    .map(m => `${m.role === 'user' ? '用户' : profile.name}：${m.content.slice(0, 220)}`)
    .join('\n');

  const existingManual = (thread.memories || []).map(item => `- ${item.text}`).join('\n');
  const systemPrompt = [
    `请提炼用户与「${profile.name}」这段私聊中值得长期记住的关键事实（如称呼、喜好、约定、关系进展、禁忌或重要事件）。`,
    '输出 2 到 4 条极简要点（每条不超过 50 字），不要重复已有记忆，不要编造对话里没出现的内容。',
    '只输出 JSON 字符串数组，例如：["要点1","要点2"]。',
  ].join('\n');

  const client = new LLMClient(runtime.llmConfig, {
    hardwareToolsEnabled: false,
    generation: { ...runtime.generationOptions, maxTokens: 320, historyMessages: 4 },
  });
  const userContent = existingManual
    ? `【已有记忆】\n${existingManual}\n\n【近期对话】\n${transcript}`
    : `【近期对话】\n${transcript}`;

  const { reply } = await client.sendMessage(
    [{ id: `mem_sum_${Date.now()}`, role: 'user', content: userContent, timestamp: Date.now() }],
    [],
    systemPrompt,
    signal,
  );
  return parseTavernReplySuggestions(reply).slice(0, 4);
};

export function parseMatchModelObject(reply: string): Record<string, unknown> {
  const cleaned = stripThinkingArtifacts(reply, false).trim();
  const raw = cleaned.match(/`{3}(?:json)?\s*([\s\S]*?)`{3}/i)?.[1]?.trim() || cleaned.match(/\{[\s\S]*\}/)?.[0] || cleaned;
  const parsed:unknown=JSON.parse(raw);
  if(!parsed || typeof parsed!=='object' || Array.isArray(parsed)) throw new Error('模型未返回对象');
  return parsed as Record<string,unknown>;
}

export const generateMatchSelfieSpec = async (
  profile: MatchProfile,
  thread: MatchRoom,
  config: LLMConfig,
  signal: AbortSignal,
  options?: Pick<MatchReplyOptions, 'globalSettings' | 'connectionProfiles'>,
): Promise<MatchSelfieSpec> => {
  const globalSettings = options?.globalSettings ?? loadMatchSettings();
  const effectiveProfileId = thread.settings?.connectionProfileId || globalSettings.connectionProfileId;
  const runtime = await resolveMatchLlmRuntime(config, effectiveProfileId, options?.connectionProfiles);

  const appearanceHint = profile.presentation === '伪娘'
    ? `东亚成年清秀女装男生（伪娘），${profile.age}岁，精致柔美妆容与日常穿搭`
    : profile.gender === '男'
      ? `东亚成年男性，${profile.age}岁，氛围感生活照`
      : `东亚成年女性，${profile.age}岁，氛围感生活照`;

  const fallbackPrompt = `${appearanceHint}，场景：${profile.scene}，手机自然随拍质感，柔和室内暖光，电影感构图，高清写实人像`;
  const fallback: MatchSelfieSpec = {
    imagePrompt: fallbackPrompt,
    caption: '刚随手拍了一张，给你看。',
    aiImageContext: `${profile.scene}里的随手自拍`,
  };

  if (!runtime.isConfigured) return fallback;

  const recent = buildMatchAuxiliaryContext(profile, thread, 6);

  const systemPrompt = [
    `角色「${profile.name}」（${appearanceHint}，风格：${profile.style}，场景：${profile.scene}）准备给聊天对象随手发一张符合当前氛围的生活照/自拍。`,
    '请返回一个 JSON 对象，包含三个字段：',
    '- imagePrompt：60-140 字的中文生图画面描述（构图、光线、神态、环境细节，不含违禁词与水印文字）',
    '- caption：角色发图时顺口配的一句短消息（8-28字，符合其说话习惯）',
    '- aiImageContext：20 字以内的画面概括，用于后续聊天记忆',
    '只返回合法 JSON，不要解释。',
  ].join('\n');

  const client = new LLMClient(runtime.llmConfig, {
    hardwareToolsEnabled: false,
    generation: { ...runtime.generationOptions, maxTokens: 320, historyMessages: 4 },
  });
  try {
    const { reply } = await client.sendMessage(
      [{ id: `selfie_${Date.now()}`, role: 'user', content: recent || `场景：${profile.scene}`, timestamp: Date.now() }],
      [],
      systemPrompt,
      signal,
    );
    const parsed = parseMatchModelObject(reply) as Partial<MatchSelfieSpec>;
    const imagePrompt = typeof parsed.imagePrompt === 'string' && parsed.imagePrompt.trim().length >= 8
      ? parsed.imagePrompt.trim().slice(0, 560)
      : fallback.imagePrompt;
    const caption = typeof parsed.caption === 'string' && parsed.caption.trim()
      ? formatMatchReply(parsed.caption, profile.name).slice(0, 120) || fallback.caption
      : fallback.caption;
    const aiImageContext = typeof parsed.aiImageContext === 'string' && parsed.aiImageContext.trim()
      ? parsed.aiImageContext.trim().slice(0, 160)
      : imagePrompt.slice(0, 80);
    return { imagePrompt, caption, aiImageContext };
  } catch {
    if (signal.aborted) throw new Error('已取消生图。');
    return fallback;
  }
};



export async function draftMatchCustomProfile(profile: MatchProfile, config: LLMConfig, signal: AbortSignal): Promise<Partial<MatchProfile>> {
  const runtime = await resolveMatchLlmRuntime(config, loadMatchSettings().connectionProfileId);
  if (!runtime.isConfigured) throw new Error('未配置模型');
  const client = new LLMClient(runtime.llmConfig,{hardwareToolsEnabled:false,generation:{...runtime.generationOptions,maxTokens:420}});
  const msg = {id:'match_editor',role:'user' as const,content:JSON.stringify({name:profile.name,gender:profile.gender,presentation:profile.presentation,age:profile.age,style:profile.style,scene:profile.scene,voice:profile.voice,opener:profile.opener}),timestamp:0};
  const result = await client.sendMessage([msg],[],'为成年虚构角色补写场景、说话习惯和一句自然开场。只返回 JSON 对象，包含 scene、voice、opener 和两条不同长度的 sampleReplies，使用自然中文。',signal);
  const parsed = parseMatchModelObject(result.reply);
  const output: Partial<MatchProfile> = {};
  for (const [key,max] of [['scene',150],['voice',400],['opener',300]] as const) if (typeof parsed?.[key]==='string' && parsed[key].trim()) output[key]=parsed[key].trim().slice(0,max);
  if (Array.isArray(parsed.sampleReplies)) output.sampleReplies = normalizeMatchSampleReplies(parsed.sampleReplies,profile.style);
  if (!Object.keys(output).length) throw new Error('没有收到有效人设');
  return output;
}
