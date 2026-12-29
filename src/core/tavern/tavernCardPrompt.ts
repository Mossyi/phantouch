import type { TavernCharacterCard } from './tavernTypes';
import { expandTavernMacros, type TavernMacroContext } from './tavernMacros';
import { renderTavernStoryString, type TavernStoryStringTemplateId } from './tavernStoryString';
import type { SillyTavernRegexScript } from './tavernRegexScripts';
import {
  DEFAULT_TAVERN_WORLDBOOK_TOKEN_BUDGET,
  buildTavernWorldbookInjection,
  type TavernWorldbook,
  type TavernWorldbookDepthEntry,
  type TavernWorldbookDroppedMatch,
  type TavernWorldbookMatch,
  type TavernWorldbookScanData,
} from './tavernWorldbooks';

export interface TavernWorldbookInjectionOptions {
  sessionKey?: string;
  commitTimingState?: boolean;
  rng?: () => number;
  scanData?: TavernWorldbookScanData;
  worldInfoRegexScripts?: SillyTavernRegexScript[];
  chatBoundWorldbookIds?: string[];
  personaBoundWorldbookIds?: string[];
  /** Wave 51: 群聊活跃参演角色卡（纳入其内置与绑定世界书，自动去重） */
  participantCards?: readonly TavernCharacterCard[];
  participantCardIds?: string[];
  minActivations?: number;
  minActivationsDepthMax?: number;
  insertionStrategy?: 'even' | 'character_first' | 'global_first';
  maxRecursionSteps?: number;
  defaultCaseSensitive?: boolean;
  defaultMatchWholeWords?: boolean;
  defaultRecursiveScan?: boolean;
  defaultUseGroupScoring?: boolean;
  prioritizeInclusion?: boolean;
  vectorMatchedEntryKeys?: Set<string>;
  vectorThreshold?: number;
  includeNames?: boolean;
  extraScanTexts?: string[];
  contextPercent?: number;
  contextWindowTokens?: number;
  globalTokenCap?: number;
  wiFormat?: string;
  wiFormatWrapAll?: boolean;
}

/**
 * 检测首条开场白（first_mes）是否更像作者广告/使用说明/模型推荐，而真正剧情开场在 alternate_greetings 里。
 */
export const detectNoticeStyleFirstGreeting = (
  card: Pick<TavernCharacterCard, 'firstMessage' | 'alternateGreetings'>,
): { likelyNotice: boolean; recommendedIndex: number; reason: string } => {
  const first = String(card.firstMessage || '').trim();
  const alts = (card.alternateGreetings || []).map((g) => String(g || '').trim()).filter(Boolean);
  if (!first || alts.length === 0) {
    return { likelyNotice: false, recommendedIndex: 0, reason: '' };
  }
  const noticeCueRegex = /(?:https?:\/\/|\.com\b|\.cn\b|\.net\b|酒馆专属|专属大模型|欢迎大家|注意事项|免责声明|作者\s*[:：—\-]|网络获取|获取更多|关注|点赞|教程|启动器|预设|推荐使用|破限|开场白在后面|备用开场|切换开场)/i;
  const matchedCues = first.match(new RegExp(noticeCueRegex.source, 'gi')) || [];
  const longestAltLen = Math.max(...alts.map((a) => a.length));
  const bestAltIdx = alts.findIndex((a) => a.length === longestAltLen);
  if (matchedCues.length >= 2 || (matchedCues.length >= 1 && first.length <= 420 && longestAltLen >= first.length * 1.8)) {
    return {
      likelyNotice: true,
      recommendedIndex: bestAltIdx >= 0 ? bestAltIdx + 1 : 1,
      reason: '第 1 条开场白包含作者说明或链接，真实剧情开场在备用开场白中',
    };
  }
  return { likelyNotice: false, recommendedIndex: 0, reason: '' };
};

/**
 * 对齐 SillyTavern `openai.js` `prepareExamples`：按 `<START>` 拆分对话范例块，
 * 并在预算不足时按块渐进淘汰尾部范例（不把一条完整对话拦腰截断）。
 */
export const parseMesExampleBlocks = (
  rawExamples: string | undefined,
  macroContext?: TavernMacroContext,
): string[] => {
  if (typeof rawExamples !== 'string' || !rawExamples.trim()) return [];
  const expanded = macroContext ? expandTavernMacros(rawExamples, macroContext) : rawExamples;
  const parts = expanded
    .split(/(?:^|\n)\s*<START>\s*(?:\n|$)/i)
    .map((block) => block.trim())
    .filter(Boolean);
  return parts;
};

export const budgetMesExampleBlocks = (
  rawExamples: string | undefined,
  maxTokens = 2_400,
  macroContext?: TavernMacroContext,
  newExampleChatPrompt?: string,
): string => {
  const blocks = parseMesExampleBlocks(rawExamples, macroContext);
  if (blocks.length === 0) return '';
  const charBudget = Math.max(400, Math.round(maxTokens * 3.5));
  const dividerRaw = typeof newExampleChatPrompt === 'string' && newExampleChatPrompt.trim()
    ? (macroContext ? expandTavernMacros(newExampleChatPrompt.trim(), macroContext) : newExampleChatPrompt.trim())
    : '<START>';
  const kept: string[] = [];
  let used = 0;
  for (const block of blocks) {
    if (used > 0 && used + block.length + dividerRaw.length + 2 > charBudget) break;
    kept.push(block);
    used += block.length + dividerRaw.length + 2;
  }
  if (kept.length === 0) return blocks[0].slice(0, charBudget);
  const prefix = dividerRaw !== '<START>' ? `${dividerRaw}\n` : '';
  return `${prefix}${kept.join(`\n${dividerRaw}\n`)}`;
};

/**
 * 为酒馆角色注入“硬件支配附魔” System Prompt
 */
export const buildEnchantedSystemPrompt = (
  card: TavernCharacterCard,
  macroContext?: Partial<TavernMacroContext>,
  options?: {
    maxExampleTokens?: number;
    scenarioFormat?: string;
    personalityFormat?: string;
    newExampleChatPrompt?: string;
    authorNoteBeforeScenario?: string;
    authorNoteAfterScenario?: string;
    stripExamples?: boolean;
    pinExamples?: boolean;
    preferCharacterPrompt?: boolean;
    storyStringTemplateId?: TavernStoryStringTemplateId;
    customStoryStringTemplate?: string;
  },
): string => {
  const displayCharName = card.nickname || card.name;
  const context: TavernMacroContext = { ...macroContext, char: displayCharName, user: macroContext?.user };
  const rawPersonality = expandTavernMacros(card.personality, context).trim();
  const personality = rawPersonality && options?.personalityFormat?.includes('{0}')
    ? expandTavernMacros(options.personalityFormat, context).replace(/\{0\}/g, () => rawPersonality)
    : rawPersonality;
  const description = expandTavernMacros(card.description, context).trim();
  const detailed = card.detailedDescription && card.detailedDescription.trim() !== card.description.trim()
    ? expandTavernMacros(card.detailedDescription, context).trim()
    : '';
  const rawScenario = expandTavernMacros(card.scenario, context).trim();
  const scenario = rawScenario && options?.scenarioFormat?.includes('{0}')
    ? expandTavernMacros(options.scenarioFormat, context).replace(/\{0\}/g, () => rawScenario)
    : rawScenario;
  const includeCardPromptOverrides = options?.preferCharacterPrompt !== false;
  const systemPromptAddon = includeCardPromptOverrides && card.systemPromptAddon
    ? expandTavernMacros(card.systemPromptAddon, context).trim()
    : '';
  const mesExamples = !options?.stripExamples && card.mesExamples
    ? budgetMesExampleBlocks(
        card.mesExamples,
        options?.pinExamples ? 8_000 : (options?.maxExampleTokens ?? 2_400),
        context,
        options?.newExampleChatPrompt,
      )
    : '';
  const postHistoryInstructions = includeCardPromptOverrides && card.postHistoryInstructions
    ? expandTavernMacros(card.postHistoryInstructions, context).trim()
    : '';

  const useCustomStoryString = Boolean(
    options?.storyStringTemplateId && options.storyStringTemplateId !== 'default',
  );
  const basePrompt = useCustomStoryString
    ? [
        renderTavernStoryString(options?.storyStringTemplateId, options?.customStoryStringTemplate, {
          char: displayCharName,
          user: context.user || '旅人',
          description: [description, detailed].filter(Boolean).join('\n'),
          personality,
          scenario: [options?.authorNoteBeforeScenario?.trim(), scenario, options?.authorNoteAfterScenario?.trim()].filter(Boolean).join('\n'),
          persona: context.persona,
          mesExamples,
        }),
        systemPromptAddon ? ('\n【附加设定】\n' + systemPromptAddon) : '',
        postHistoryInstructions ? ('\n【历史后置指令】\n' + postHistoryInstructions) : '',
      ].filter(Boolean).join('\n').trim()
    : [
        '【角色设定】',
        '名字：' + displayCharName,
        personality ? ('性格：' + personality) : '',
        description ? ('背景与描述：' + description) : '',
        detailed ? ('详细设定：' + detailed) : '',
        options?.authorNoteBeforeScenario?.trim() || '',
        scenario ? ('当前场景：' + scenario) : '',
        options?.authorNoteAfterScenario?.trim() || '',
        systemPromptAddon ? ('\n【附加设定】\n' + systemPromptAddon) : '',
        mesExamples ? ('\n【对话范例】\n' + mesExamples) : '',
        postHistoryInstructions ? ('\n【历史后置指令】\n' + postHistoryInstructions) : '',
      ].filter(Boolean).join('\n').trim();

  if (!card.hardwareEnchanted) {
    return basePrompt;
  }

  const hardwareInjection = [
    '【已启用的附加能力：幻触硬件联动】',
    '这项能力像一条随角色卡自动加载的功能预设，只增加可用动作，不覆盖角色设定、原有语气、对话内容或剧情节奏。',
    '请先按照角色卡和对话历史自然回复。只有当前情节确实需要时才使用硬件能力；不要求每轮使用或提及，也不得用设备说明、状态播报或固定话术替代正常角色回复。',
    '',
    '【可用能力】',
    '1. 电击强度控制：set_ems_strength (channel: \'A\'|\'B\'|\'AB\', strength: 0-200)',
    '2. 电击波形切换：send_ems_wave (wave_name: \'breathe\' | \'tide\' | \'sawtooth_grind\' | \'orgasm_drain\' | \'sensory_tickle\')',
    '3. 飞机杯多马达：set_toy_motor (motorA: 0-20, motorB: 0-20, motorC: 0-20)',
    '4. 全局安全急停：emergency_stop（立即将所有输出清零，不接受持续时间参数）',
    '',
    '【联动原则】',
    '- 角色人设、说话方式、篇幅习惯和当前话题优先，开启联动前后应保持同一个角色。',
    '- 硬件动作是回复之外的附加执行结果；工具调用前已生成的台词必须保留，工具完成后不要重写或复述原台词。',
    '- 当用户明确要求停止或出现安全风险时，立即调用 emergency_stop。',
  ].join('\n').trim();

  return basePrompt + '\n\n' + hardwareInjection;
};

/**
 * 使用新版世界书 v2 引擎评估角色卡内置 `character_book`（支持 @D 深度注入、3 跳递归、正则、整词、概率与粘性/冷却）。
 */
export const buildWorldBookInjection = (
  card: TavernCharacterCard,
  messages: Array<{ role?: string; content: string }>,
  macroContext?: TavernMacroContext,
  options?: TavernWorldbookInjectionOptions,
): ReturnType<typeof buildTavernWorldbookInjection> => {
  if (!card.worldBookEntries?.length) {
    return {
      topContext: '',
      beforeCharContext: '',
      afterCharContext: '',
      beforeAnContext: '',
      afterAnContext: '',
      beforeEmContext: '',
      afterEmContext: '',
      outletEntries: {},
      depthEntries: [],
      matches: [],
      droppedMatches: [],
      automationIds: [],
    };
  }
  const syntheticBook: TavernWorldbook = {
    id: `cardbook_${card.id}`,
    name: card.worldBookName || `${card.name} 内置世界书`,
    description: '',
    enabled: true,
    boundCardIds: [card.id],
    scanDepth: card.worldBookScanDepth ?? 8,
    tokenBudget: card.worldBookTokenBudget ?? DEFAULT_TAVERN_WORLDBOOK_TOKEN_BUDGET,
    recursiveScan: card.worldBookRecursiveScan === true,
    entries: card.worldBookEntries.map((e, index) => ({
      id: e.id || `cardbook_${index}`,
      name: e.name || e.keywords[0] || `条目 ${index + 1}`,
      keywords: e.keywords || [],
      secondaryKeywords: e.secondaryKeywords || [],
      content: e.content,
      enabled: e.enabled !== false,
      constant: e.constant === true,
      priority: e.order ?? e.priority ?? 100,
      caseSensitive: e.caseSensitive ?? null,
      position: e.position || 'before_char',
      outletName: e.outletName,
      depth: e.depth,
      role: e.role,
      selectiveLogic: e.selectiveLogic,
      matchWholeWords: e.matchWholeWords ?? null,
      useRegex: e.useRegex,
      probability: e.probability,
      useProbability: e.useProbability,
      sticky: e.sticky,
      cooldown: e.cooldown,
      delay: e.delay,
      excludeRecursion: e.excludeRecursion,
      preventRecursion: e.preventRecursion,
      delayUntilRecursion: e.delayUntilRecursion,
      scanDepth: e.scanDepth,
      group: e.group,
      groupOverride: e.groupOverride,
      groupWeight: e.groupWeight,
      useGroupScoring: e.useGroupScoring,
      ignoreBudget: e.ignoreBudget,
      triggers: e.triggers,
      characterFilter: e.characterFilter,
      personaFilter: e.personaFilter,
      matchPersonaDescription: e.matchPersonaDescription,
      matchCharacterDescription: e.matchCharacterDescription,
      matchCharacterPersonality: e.matchCharacterPersonality,
      matchCharacterDepthPrompt: e.matchCharacterDepthPrompt,
      matchScenario: e.matchScenario,
      matchCreatorNotes: e.matchCreatorNotes,
      decorators: e.decorators,
      vectorized: e.vectorized,
      automationId: e.automationId,
    })),
    createdAt: 0,
    updatedAt: 0,
  };
  const defaultScanData: TavernWorldbookScanData = {
    characterName: card.nickname || card.name,
    characterTags: [...new Set([...(card.tags || []), ...(card.tag || '').split('/').map((t) => t.trim())])].filter(Boolean),
    characterDescription: card.description,
    characterPersonality: card.personality,
    characterDepthPrompt: card.depthPrompt?.prompt,
    scenario: card.scenario,
    creatorNotes: card.creatorNotes,
    personaDescription: macroContext?.persona,
    personaName: macroContext?.user,
    ...options?.scanData,
  };
  return buildTavernWorldbookInjection(
    [syntheticBook],
    messages,
    { char: card.nickname || card.name, ...macroContext },
    {
      cardId: card.id,
      sessionKey: options?.sessionKey ? `${options.sessionKey}_cardbook` : undefined,
      commitTimingState: options?.commitTimingState,
      rng: options?.rng,
      scanData: defaultScanData,
      worldInfoRegexScripts: options?.worldInfoRegexScripts,
      chatBoundWorldbookIds: options?.chatBoundWorldbookIds,
      personaBoundWorldbookIds: options?.personaBoundWorldbookIds,
      minActivations: options?.minActivations,
      minActivationsDepthMax: options?.minActivationsDepthMax,
      insertionStrategy: options?.insertionStrategy,
      maxRecursionSteps: options?.maxRecursionSteps,
      defaultCaseSensitive: options?.defaultCaseSensitive,
      defaultMatchWholeWords: options?.defaultMatchWholeWords,
      defaultRecursiveScan: options?.defaultRecursiveScan,
      defaultUseGroupScoring: options?.defaultUseGroupScoring,
      prioritizeInclusion: options?.prioritizeInclusion,
      vectorMatchedEntryKeys: options?.vectorMatchedEntryKeys,
      vectorThreshold: options?.vectorThreshold,
      includeNames: options?.includeNames,
      extraScanTexts: options?.extraScanTexts,
      contextPercent: options?.contextPercent,
      contextWindowTokens: options?.contextWindowTokens,
      globalTokenCap: options?.globalTokenCap,
      wiFormat: options?.wiFormat,
      wiFormatWrapAll: options?.wiFormatWrapAll,
    },
  );
};

/**
 * 统一汇总角色卡内置世界书、共享/绑定世界书与角色自带 `extensions.depth_prompt`。
 * 若角色卡已通过 `linkedWorldbookId` 同步到世界书管理器中，自动跳过内置副本避免双份重复注入。
 */
export const resolveCombinedWorldbookInjection = (
  card: TavernCharacterCard,
  sharedBooks: readonly TavernWorldbook[],
  messages: Array<{ role?: string; content: string }>,
  macroContext?: TavernMacroContext,
  options?: TavernWorldbookInjectionOptions & { suppressPrimaryCardDepthPrompt?: boolean },
): {
  cardTopContext: string;
  sharedTopContext: string;
  beforeCharContext: string;
  afterCharContext: string;
  beforeAnContext: string;
  afterAnContext: string;
  beforeEmContext: string;
  afterEmContext: string;
  outletEntries: Record<string, string>;
  depthEntries: TavernWorldbookDepthEntry[];
  matches: TavernWorldbookMatch[];
  droppedMatches: TavernWorldbookDroppedMatch[];
  automationIds: string[];
} => {
  const fullMacroCtx: TavernMacroContext = { char: card.nickname || card.name, ...macroContext };
  const definedScanOverrides = options?.scanData
    ? Object.fromEntries(Object.entries(options.scanData).filter(([, v]) => v !== undefined)) as Partial<TavernWorldbookScanData>
    : {};
  const effectiveScanData: TavernWorldbookScanData = {
    characterName: card.nickname || card.name,
    characterTags: [...new Set([...(card.tags || []), ...(card.tag || '').split('/').map((t) => t.trim())])].filter(Boolean),
    characterDescription: card.description,
    characterPersonality: card.personality,
    characterDepthPrompt: card.depthPrompt?.prompt,
    scenario: card.scenario,
    creatorNotes: card.creatorNotes,
    personaDescription: macroContext?.persona,
    personaName: macroContext?.user,
    ...definedScanOverrides,
  };
  const buildSyntheticCardBook = (targetCard: TavernCharacterCard): TavernWorldbook | null => {
    const synced = Boolean(
      targetCard.linkedWorldbookId && sharedBooks.some((book) => book.id === targetCard.linkedWorldbookId),
    );
    if (synced || !targetCard.worldBookEntries?.length) return null;
    return {
      id: `cardbook_${targetCard.id}`,
      name: targetCard.worldBookName || `${targetCard.name} 内置世界书`,
      description: '',
      enabled: true,
      boundCardIds: [targetCard.id],
      scanDepth: targetCard.worldBookScanDepth ?? 8,
      tokenBudget: targetCard.worldBookTokenBudget ?? DEFAULT_TAVERN_WORLDBOOK_TOKEN_BUDGET,
      recursiveScan: targetCard.worldBookRecursiveScan === true,
      entries: targetCard.worldBookEntries.map((e, index) => ({
        id: e.id || `cardbook_${index}`,
        name: e.name || e.keywords[0] || `条目 ${index + 1}`,
        keywords: e.keywords || [],
        secondaryKeywords: e.secondaryKeywords || [],
        content: e.content,
        enabled: e.enabled !== false,
        constant: e.constant === true,
        priority: e.order ?? e.priority ?? 100,
        caseSensitive: e.caseSensitive ?? null,
        position: e.position || 'before_char',
        outletName: e.outletName,
        depth: e.depth,
        role: e.role,
        selectiveLogic: e.selectiveLogic,
        matchWholeWords: e.matchWholeWords ?? null,
        useRegex: e.useRegex,
        probability: e.probability,
        useProbability: e.useProbability,
        sticky: e.sticky,
        cooldown: e.cooldown,
        delay: e.delay,
        excludeRecursion: e.excludeRecursion,
        preventRecursion: e.preventRecursion,
        delayUntilRecursion: e.delayUntilRecursion,
        scanDepth: e.scanDepth,
        group: e.group,
        groupOverride: e.groupOverride,
        groupWeight: e.groupWeight,
        useGroupScoring: e.useGroupScoring,
        ignoreBudget: e.ignoreBudget,
        triggers: e.triggers,
        characterFilter: e.characterFilter,
        personaFilter: e.personaFilter,
        matchPersonaDescription: e.matchPersonaDescription,
        matchCharacterDescription: e.matchCharacterDescription,
        matchCharacterPersonality: e.matchCharacterPersonality,
        matchCharacterDepthPrompt: e.matchCharacterDepthPrompt,
        matchScenario: e.matchScenario,
        matchCreatorNotes: e.matchCreatorNotes,
        decorators: e.decorators,
        vectorized: e.vectorized,
        automationId: e.automationId,
      })),
      createdAt: 0,
      updatedAt: 0,
    };
  };
  const syntheticBooks: TavernWorldbook[] = [];
  const seenCardIds = new Set<string>();
  const syntheticBookIds = new Set<string>();
  for (const candidateCard of [card, ...(options?.participantCards || [])]) {
    if (!candidateCard?.id || seenCardIds.has(candidateCard.id)) continue;
    seenCardIds.add(candidateCard.id);
    const book = buildSyntheticCardBook(candidateCard);
    if (book) {
      syntheticBooks.push(book);
      syntheticBookIds.add(book.id);
    }
  }
  const mergedParticipantCardIds = [...new Set([
    ...(options?.participantCardIds || []),
    ...((options?.participantCards || []).map((c) => c.id)),
  ].filter((id) => Boolean(id) && id !== card.id))];
  const allBooks = [...syntheticBooks, ...sharedBooks];
  const combinedResult = buildTavernWorldbookInjection(
    allBooks,
    messages,
    fullMacroCtx,
    {
      cardId: card.id,
      ...(mergedParticipantCardIds.length > 0 ? { participantCardIds: mergedParticipantCardIds } : {}),
      sessionKey: options?.sessionKey,
      commitTimingState: options?.commitTimingState,
      rng: options?.rng,
      scanData: effectiveScanData,
      worldInfoRegexScripts: options?.worldInfoRegexScripts,
      chatBoundWorldbookIds: options?.chatBoundWorldbookIds,
      personaBoundWorldbookIds: options?.personaBoundWorldbookIds,
      minActivations: options?.minActivations,
      minActivationsDepthMax: options?.minActivationsDepthMax,
      insertionStrategy: options?.insertionStrategy,
      maxRecursionSteps: options?.maxRecursionSteps,
      defaultCaseSensitive: options?.defaultCaseSensitive,
      defaultMatchWholeWords: options?.defaultMatchWholeWords,
      defaultRecursiveScan: options?.defaultRecursiveScan,
      defaultUseGroupScoring: options?.defaultUseGroupScoring,
      prioritizeInclusion: options?.prioritizeInclusion,
      vectorMatchedEntryKeys: options?.vectorMatchedEntryKeys,
      vectorThreshold: options?.vectorThreshold,
      includeNames: options?.includeNames,
      extraScanTexts: options?.extraScanTexts,
      contextPercent: options?.contextPercent,
      contextWindowTokens: options?.contextWindowTokens,
      globalTokenCap: options?.globalTokenCap,
      wiFormat: options?.wiFormat,
      wiFormatWrapAll: options?.wiFormatWrapAll,
    },
  );
  const outletEntries: Record<string, string> = { ...combinedResult.outletEntries };
  const depthEntries: TavernWorldbookDepthEntry[] = [...combinedResult.depthEntries];
  // Wave 60: 群聊回合同步合并所有活跃成员的角色级 extensions.depth_prompt（按角色 ID 去重）
  const depthPromptCards: TavernCharacterCard[] = [card, ...(options?.participantCards || [])];
  const seenDepthPromptCardIds = new Set<string>();
  for (const dpCard of depthPromptCards) {
    if (!dpCard?.id || seenDepthPromptCardIds.has(dpCard.id)) continue;
    seenDepthPromptCardIds.add(dpCard.id);
    if (options?.suppressPrimaryCardDepthPrompt && dpCard.id === card.id) continue;
    if (dpCard.depthPrompt?.prompt?.trim()) {
      const expandedDepthPrompt = expandTavernMacros(dpCard.depthPrompt.prompt, {
        ...fullMacroCtx,
        char: dpCard.nickname || dpCard.name,
        outlets: outletEntries,
      }).trim();
      if (expandedDepthPrompt) {
        depthEntries.push({
          id: `card_depth_prompt_${dpCard.id}`,
          depth: dpCard.depthPrompt.depth,
          role: dpCard.depthPrompt.role,
          order: dpCard.id === card.id ? 9_999 : 9_998,
          content: expandedDepthPrompt,
        });
      }
    }
  }
  const hasEmbeddedHit = syntheticBookIds.size > 0
    ? combinedResult.matches.some((m) => syntheticBookIds.has(m.bookId))
    : false;
  const hasSharedHit = syntheticBookIds.size > 0
    ? combinedResult.matches.some((m) => !syntheticBookIds.has(m.bookId))
    : combinedResult.matches.length > 0;
  return {
    cardTopContext: hasEmbeddedHit && !hasSharedHit ? combinedResult.topContext : '',
    sharedTopContext: hasSharedHit ? combinedResult.topContext : '',
    beforeCharContext: combinedResult.beforeCharContext,
    afterCharContext: combinedResult.afterCharContext,
    beforeAnContext: combinedResult.beforeAnContext,
    afterAnContext: combinedResult.afterAnContext,
    beforeEmContext: combinedResult.beforeEmContext,
    afterEmContext: combinedResult.afterEmContext,
    outletEntries,
    depthEntries,
    matches: combinedResult.matches,
    droppedMatches: combinedResult.droppedMatches,
    automationIds: combinedResult.automationIds,
  };
};

export const buildWorldBookContext = (card: TavernCharacterCard, text: string, macroContext?: { user?: string }): string => {
  if (!card.worldBookEntries?.length) return '';
  const fullMacro: TavernMacroContext = { char: card.name, user: macroContext?.user };
  const result = buildWorldBookInjection(card, [{ role: 'user', content: text }], fullMacro);
  if (result.matches.length === 0) return '';
  const charBudget = (card.worldBookTokenBudget ?? DEFAULT_TAVERN_WORLDBOOK_TOKEN_BUDGET) * 4;
  const chunks: string[] = [];
  let used = 0;
  for (const match of result.matches) {
    const content = expandTavernMacros(match.entry.content, fullMacro).trim();
    if (!content) continue;
    const remaining = charBudget - used;
    if (remaining <= 0) break;
    const piece = content.slice(0, remaining);
    chunks.push(piece);
    used += piece.length + 2;
  }
  return chunks.join('\n\n');
};
