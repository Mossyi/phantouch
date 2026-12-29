import { normalizeTavernQualityGuard, type TavernQualityGuardConfig } from './tavernQualityGuard';
import { normalizeReplyLengthTarget, type TavernReplyLengthTarget } from './tavernReplyLength';

export type TavernGenerationPresetId = 'creative' | 'balanced' | 'precise' | 'longform' | 'custom';
export type TavernPromptSectionId = 'player' | 'memory' | 'style' | 'worldbook' | 'diary';

export type TavernContinuePostfix = 'none' | 'space' | 'newline' | 'double_newline';
export type TavernSendIfEmptyMode = 'off' | 'nudge' | 'silent' | 'continue';
export type TavernExampleDialogueMode = 'normal' | 'pin' | 'strip';
export type TavernChatDisplayMode = 'bubbles' | 'document' | 'single';
export type TavernSendOnEnterMode = 'auto' | 'enabled' | 'disabled';
export type TavernTtsNarrateMode = 'all' | 'dialogues_only' | 'quoted_only';
export type TavernEmotionClassifierMode = 'local' | 'llm';
export type TavernAvatarShape = 'circle' | 'rounded' | 'portrait';
export type TavernChatMaxWidth = 'compact' | 'standard' | 'wide' | 'full';

export interface TavernGenerationConfig {
  presetId: TavernGenerationPresetId;
  temperature: number;
  topP: number;
  maxTokens: number;
  historyMessages: number;
  contextWindowTokens: number;
  frequencyPenalty?: number;
  presencePenalty?: number;
  promptOrder: TavernPromptSectionId[];
  enabledPromptSections: TavernPromptSectionId[];
  /** ST 1.19 `trim_sentences`：输出触顶截断半句时自动修剪至上一完整句尾 */
  trimIncompleteSentences?: boolean;
  /** ST 1.19 `reasoning.add_to_prompts`：将最近 N 轮助手思维链重新带入上下文以维持推理连贯 */
  reasoningAddToPrompts?: boolean;
  /** ST 1.19 `reasoning.max_additions`：最多回传几轮思维链（1..10，默认 1） */
  reasoningMaxAdditions?: number;
  /** ST 1.19 自定义思考块起始标签（默认 `<think>`） */
  reasoningPrefix?: string;
  /** ST 1.19 自定义思考块结束标签（默认 `</think>`） */
  reasoningSuffix?: string;
  /** Wave 59: ST 思考块与正文间的自定义分隔符（默认 `\n\n`） */
  reasoningSeparator?: string;
  /** Wave 47: ST `reasoning.prefill` 思考起手预填（如 `<think>\n`），在破甲预设无显式预填时作为助手起手引导 */
  reasoningPrefill?: string;
  /** Wave 47: ST `extensions/tts` 跳过指定 XML/HTML 标签及其内部正文（如 status, ooc, small, details） */
  ttsSkipTags?: string[];
  /** Wave 47: ST `extensions/tts` 朗读前跳过括号旁白/OOC（`(...)`、`（...）`、`[...]`） */
  ttsSkipBrackets?: boolean;
  /** Wave 47: ST `extensions/tts` 保留星号动作文本（true=朗读星号内动作；false=仅剔除星号符号，默认 false） */
  ttsPassAsterisks?: boolean;
  /** ST 1.19 `auto_continue`：截断或未达目标字数时自动无缝续写 */
  autoContinueEnabled?: boolean;
  /** 自动续写目标最小字数（0 = 仅在半句截断时自动续写；200..4000 = 兼顾目标长度） */
  autoContinueTargetChars?: number;
  /** 单回合最多自动续写轮数（1..3，默认 2，防死循环） */
  autoContinueMaxSteps?: number;
  /** ST 1.19 `continue_prefill`：续写时直接将末尾未完成回复作为 assistant 预填，不额外追加 user 催促 */
  continuePrefill?: boolean;
  /** ST 1.19 `continue_postfix`：续写新段拼接分隔符（默认 none） */
  continuePostfix?: TavernContinuePostfix;
  /** ST 1.19 `send_if_empty`：空输入框点击发送时的推进模式（关闭 / 发送自定义推进语 / 静默续演不插用户气泡） */
  sendIfEmptyMode?: TavernSendIfEmptyMode;
  /** 空发送自定义推进语（默认 `[Continue]`） */
  sendIfEmptyText?: string;
  /** ST 1.19 `smooth_streaming`：流式回复平滑逐字缓冲渲染 */
  smoothStreaming?: boolean;
  /** ST 1.19 `stream_fade_in`：流式回复柔和淡入动效 */
  streamFadeIn?: boolean;
  /** ST 1.19 对话引号高亮与旁白斜体柔化排版开关 */
  quoteHighlight?: boolean;
  /** ST 1.19 `extensions/caption`：上传图片自动生成文字描述，便于纯文本模型和长历史记忆图片 */
  autoCaptionEnabled?: boolean;
  /** ST 1.19 `wrap_in_quotes`：玩家发送普通纯台词时自动包裹中文双引号“...” */
  wrapInQuotes?: boolean;
  /** ST 1.19 `collapse_newlines`：自动将 AI 输出连续 3 个及以上换行折叠为标准分段双换行 */
  collapseNewlines?: boolean;
  /** ST 1.19 `auto_swipe`：回复过短或命中拒答黑名单时自动重摇新 Swipe（最多 2 次安全上限） */
  autoSwipeEnabled?: boolean;
  /** 自动重摇最小字数阈值（0 = 不限字数，20..500 = 低于该字数触发重摇） */
  autoSwipeMinChars?: number;
  /** 自动重摇拒答黑名单关键词（命中任一即自动重摇） */
  autoSwipeBlacklist?: string[];
  /** ST 1.19 `auto_fix_generated_markdown`：渲染时自动修复错位空格与未闭合的星号/引号/代码块（默认开启，设为 false 关闭） */
  autoFixMarkdown?: boolean;
  /** ST 1.19 `user_prompt_bias`：全局回复开头引导预填文本（支持 {{char}} / {{user}} 宏） */
  userPromptBias?: string;
  /** ST 1.19 `show_user_prompt_bias`：是否在最终显示回复中保留引导开头（默认 true） */
  showUserPromptBias?: boolean;
  /** ST 1.19 `custom_stopping_strings`：独立于预设的全局自定义停止词（支持宏展开） */
  customStoppingStrings?: string[];
  /** ST 1.19 `pin_examples` / `strip_examples`：角色对话范例策略（默认 normal / 置顶 pin / 长对话自动剔除 strip） */
  exampleDialogueMode?: TavernExampleDialogueMode;
  /** ST 1.19 `prefer_character_prompt`：允许角色卡内置系统指令/后置指令参与覆盖预设（默认 true） */
  preferCharacterPrompt?: boolean;
  /** ST 1.19 `chat_display`：聊天阅读排版模式（气泡模式 bubbles / 小说文档模式 document） */
  chatDisplayMode?: TavernChatDisplayMode;
  /** ST 1.19 `mesIDDisplay_enabled`：每条消息显示楼层编号 #0/#1/#2 */
  showMessageIds?: boolean;
  /** ST 1.19 `hideChatAvatars_enabled`：隐藏聊天消息头像，沉浸纯文阅读 */
  hideChatAvatars?: boolean;
  /** ST 1.19 `squash_system_messages`：将连续的 system 提示词消息压扁合并为单条，提升缓存命中与兼容性 */
  squashSystemMessages?: boolean;
  /** ST 1.19 `names_behavior` 全局覆盖（-1 不带名 / 0 默认 / 1 API name 字段 / 2 正文 "角色名: " 前缀） */
  namesBehaviorOverride?: -1 | 0 | 1 | 2;
  /** ST 1.19 `markdown_escape_strings`：渲染前自动转义的符号列表（逗号或换行分隔，如 ~, _），避免误触发删除线/斜体 */
  markdownEscapeStrings?: string;
  /** ST 1.19 `custom_css`：酒馆聊天界面专属自定义 CSS（安全净化，禁止外部资源与脚本） */
  customCss?: string;
  /** ST 1.20.0 Custom CSS 独立总开关（默认开启 true，设为 false 临时停用但不丢失已写 CSS） */
  enableCustomCss?: boolean;
  /** ST 无代码聊天排版：正文字号（px，12..20，默认不覆盖） */
  chatFontSize?: number;
  /** ST 无代码聊天排版：正文行高（1.4..2.2，默认不覆盖） */
  chatLineHeight?: number;
  /** ST 无代码视觉：头像形状（circle 圆形 / rounded 圆角方 / portrait 竖幅立绘卡） */
  avatarShape?: TavernAvatarShape;
  /** ST 无代码视觉：气泡不透明度（60..100%，方便透出背景图） */
  bubbleOpacity?: number;
  /** ST 无代码视觉：气泡毛玻璃质感开关（默认开启） */
  bubbleBlur?: boolean;
  /** ST 1.17–1.19 无障碍：减弱动画与过渡效果 (reduced_motion) */
  reducedMotion?: boolean;
  /** ST 1.17–1.19 无障碍：高对比度阅读模式 (high_contrast) */
  highContrast?: boolean;
  /** ST 1.18 宽屏阅读宽度档位（compact 420px / standard 默认 / wide 680px / full 全宽） */
  chatMaxWidth?: TavernChatMaxWidth;
  /** ST 1.19 `spoiler_free_mode`：角色库防剧透模式（隐藏卡片简介/设定预览，点击再揭开） */
  spoilerFreeMode?: boolean;
  /** ST 1.19 `fast_ui_mode`：极速流畅模式（全局关闭毛玻璃模糊与重阴影，大幅提升手机端滚动帧率） */
  fastUiMode?: boolean;
  /** ST `Dialogue Colorizer`：台词引号自定义染色（#RRGGBB） */
  dialogueColor?: string;
  /** ST `Dialogue Colorizer`：旁白/动作斜体自定义染色（#RRGGBB） */
  italicsColor?: string;
  /** ST 1.19 `random_greeting`：新建对话时从角色多开场白中随机抽取一条作为初始开场 */
  randomGreeting?: boolean;
  /** ST 1.19 `play_message_sound`：AI 回复生成完成时播放柔和轻提示音 */
  playMessageSound?: boolean;
  /** ST 1.19 `send_on_enter`：回车发送策略（auto 默认 / enabled 总是发送 / disabled 回车仅换行） */
  sendOnEnter?: TavernSendOnEnterMode;
  /** ST 1.19 `timestamps_enabled`：每条消息显示发送时间戳（HH:mm） */
  showTimestamps?: boolean;
  /** ST 1.19 `confirm_message_delete`：删除单条消息前是否弹出确认框（默认 true；设为 false 跳过二次确认） */
  confirmMessageDelete?: boolean;
  /** ST 1.19 `auto_scroll_chat_to_bottom`：流式生成时是否自动滚动到底部（默认 true；设为 false 手动翻阅不抢滚动） */
  autoScrollToBottom?: boolean;
  /** ST 1.19 `smooth_streaming_speed`：平滑打字机速度档位（1 柔和慢速 .. 10 极速，默认 4） */
  smoothStreamingSpeed?: number;
  /** ST 1.19 `extensions/tts` 朗读过滤模式（all 全部朗读 / dialogues_only 跳过星号旁白 / quoted_only 仅朗读引号内台词） */
  ttsNarrateMode?: TavernTtsNarrateMode;
  /** ST 1.19 `extensions/tts` 朗读时自动跳过代码块（默认 true；设为 false 保留） */
  ttsSkipCodeblocks?: boolean;
  /** ST 1.19 全局默认续写引导词（未启用破甲预设或预设未指定时兜底生效） */
  customContinuePrompt?: string;
  /** ST 1.19 全局默认代我回复引导词（未启用破甲预设或预设未指定时兜底生效） */
  customImpersonationPrompt?: string;
  /** ST 1.19 `enable_md_hotkeys`：输入框支持 Ctrl+B/I/U/K/Shift+~ 快速包裹 Markdown（默认开启） */
  enableMdHotkeys?: boolean;
  /** ST 1.19 `quick_continue`：在输入框旁常驻显示一键「续写」快捷按钮 */
  quickContinue?: boolean;
  /** ST 1.19 `quick_impersonate`：在输入框旁常驻显示一键「代我回复」快捷按钮 */
  quickImpersonate?: boolean;
  /** ST 1.19 `continue_on_send`：输入框为空时点击发送/回车自动触发续写（勾选 quickImpersonate 且未勾选 continueOnSend 时触发代写） */
  continueOnSend?: boolean;
  /** ST 1.19 `smooth_streaming_no_think`：思考过程直出零延迟，仅对正文启用平滑打字机缓冲 */
  smoothStreamingNoThink?: boolean;
  /** ST 1.19 `extensions/tts: narrate_by_paragraphs`：长回复按段落分段入队播报，首段秒出声 */
  ttsNarrateByParagraphs?: boolean;
  /** ST 1.19 `extensions/tts: apply_regex`：朗读前应用自定义正则过滤（不修改聊天正文） */
  ttsApplyRegex?: boolean;
  /** ST 1.19 `extensions/tts: regex_pattern`：朗读前剔除的正则表达式 */
  ttsRegexPattern?: string;
  /** ST 1.19 `extensions/tts`: 旁白与台词双音色分轨朗读（旁白用专属旁白声优，引号台词用角色声优） */
  ttsDualVoiceEnabled?: boolean;
  /** 旁白专属音色 ID（仅在开启 ttsDualVoiceEnabled 时生效） */
  ttsNarratorVoiceId?: string;
  /** ST 1.19 `extensions/tts: voiceMap`：群聊/多角色按发言人名称映射专属音色 ID */
  ttsSpeakerVoiceMap?: Record<string, string>;
  /** ST 1.19 `world_info_overflow_alert`：世界书命中条目超预算被裁切时弹出轻量提醒（默认 true） */
  worldInfoOverflowAlert?: boolean;
  /** ST 1.19 `replace_macro_in_input`：玩家发言中的宏（{{roll}} / {{char}} / {{random}}）自动展开策略 */
  expandUserInputMacros?: 'off' | 'prompt_only' | 'display_and_prompt';
  /** ST 1.19 `context-template.js` Story String 设定包装模板 */
  storyStringTemplateId?: 'default' | 'xml_structured' | 'literary_script' | 'compact_budget' | 'chatml_minimal' | 'custom';
  /** 自定义 Story String 模板文本（仅 storyStringTemplateId === 'custom' 时生效） */
  customStoryStringTemplate?: string;
  /** 检测到 AI 正文内嵌 [IMG: ...] / <scene_img> 标签时自动触发配图（默认 false，手动一键点击生图始终可用） */
  autoGenerateInlineSceneImages?: boolean;
  /** 每隔 N 轮自动打一个轻量检查点（0 = 关闭；范围 5..100） */
  autoCheckpointInterval?: number;
  /** 即时聊天连发多气泡展示模式（将 AI 多段普通文本按空行拆分为连续短气泡，不改动底层历史） */
  multiBubbleImMode?: boolean;
  /** Wave 42: 回复质检与拒答自动重摇护栏 */
  qualityGuard?: TavernQualityGuardConfig;
  /** Wave 42: 快捷篇幅/节奏目标（off/short/medium/long，@D1 软引导不破坏前缀缓存） */
  replyLengthTarget?: TavernReplyLengthTarget;
  /** Wave 43: ST `power-user.js` 超过 6 行的代码/JSON 块默认折叠并带展开/复制栏 */
  collapseCodeBlocks?: boolean;
  /** Wave 43: ST `power-user.js: expand_message_actions` 常驻展示每条气泡高频操作栏 */
  expandMessageActions?: boolean;
  /** Wave 43: ST `world_info_recursive` 全局默认启用世界书递归扫描 */
  worldbookDefaultRecursiveScan?: boolean;
  /** Wave 60: ST `wiFormat` 是否同步包裹 `@D` (`in_chat`) 与 `outlet` 条目 */
  worldbookWiFormatWrapAll?: boolean;
  /** Wave 60: ST `world_info_use_group_scoring` 全局默认启用互斥分组关键词打分 */
  worldbookDefaultUseGroupScoring?: boolean;
  /** Wave 60: ST `prioritize_inclusion` 优先按互斥分组保护命中词条 */
  worldbookPrioritizeInclusion?: boolean;
  /** Wave 44: ST `No Blur Effect` 关闭全局毛玻璃与重阴影以提帧省电 */
  reduceBlurEffects?: boolean;
  /** Wave 44: ST `Chat Width` 聊天画布宽度百分比（60..100，默认 100） */
  chatWidthPercent?: number;
  /** Wave 44: 聊天正文排版字体族（system 无衬线 / serif 文学衬线 / mono 等宽） */
  chatFontFamily?: 'system' | 'serif' | 'mono';
  /** Wave 44: ST Summarize 长期记忆总结风格体裁模板 */
  memorySummaryStyle?: 'chronicle' | 'facts' | 'relations' | 'compact' | 'custom';
  /** Wave 44: 自定义长期记忆总结提示词（memorySummaryStyle === 'custom' 时生效） */
  customMemorySummaryPrompt?: string;
  /** Wave 45: ST `play_sound_unfocused` 仅在切出标签页或应用后台时播放提示音 */
  playSoundUnfocused?: boolean;
  /** Wave 45: ST `world_info_budget` 按上下文窗口百分比动态计算世界书预算（0 = 关闭，5..80%） */
  worldbookContextPercent?: number;
  /** Wave 45: ST `world_info_min_activations_depth_max` 最少激活条数加深扫描最大深度（0 = 不限，1..200） */
  worldbookMinActivationsDepthMax?: number;
  /** ST 1.19 `reasoning.auto_expand`：AI 思维链思考块默认自动展开（默认折叠） */
  reasoningAutoExpand?: boolean;
  /** ST 1.19 `message_token_count_enabled`：每条消息显示估算 Token 数与耗时信息（默认开启，设为 false 隐藏） */
  showMessageTokenCount?: boolean;
  /** ST 1.19 `gestures`：移动端左右滑动 AI 气泡切换/新抽 Swipe 候选回复（默认开启，设为 false 关闭） */
  touchSwipeGestures?: boolean;
  /** 双击消息气泡原地快速进入编辑（默认开启，设为 false 关闭） */
  doubleTapEditMessage?: boolean;
  /** 超过 1200 字的较早历史楼层（非最新 2 条）自动柔和折叠以提升长对话滚动帧率（默认开启，设为 false 关闭） */
  collapseLongOldMessages?: boolean;
  /** ST 1.19 `openai.js: n`：单次发送并行生成候选回复数（1..4，默认 1；>1 时自动产出多条 Swipe 供切换） */
  candidateCount?: number;
  /** ST 1.19 `openai.js: assistant_impersonation`：AI 代写玩家回复时的开头引导预填文本（支持宏） */
  assistantImpersonationPrefill?: string;
  /** Wave 70 (ST openai.js: new_chat_prompt)：全局自定义新对话开场系统锚点（支持 {{char}}/{{user}} 宏，预设未覆写时兜底） */
  newChatPrompt?: string;
  /** Wave 70 (ST openai.js: group_nudge_prompt)：全局自定义群聊轮次催促提示词（支持 {{char}}/{{user}} 宏，预设未覆写时兜底） */
  groupNudgePrompt?: string;
  /** ST 1.19 `power-user.js: chat_truncation`：长对话首屏默认渲染的最近楼层数（20..500，默认 50） */
  chatDisplayTruncation?: number;
  /** ST 1.19 `world-info.js: world_info_budget_cap`：多本世界书合计总 Token 预算封顶（0 = 不限；512..32768） */
  worldbookGlobalTokenCap?: number;
  /** ST 1.19 `extensions/expressions`：差分立绘情绪识别方式（local 本地规则 / llm 主模型轻量单字语义分类） */
  emotionClassifierMode?: TavernEmotionClassifierMode;
  /** ST 1.19 `fallback_expression`：未识别出明确情绪时的默认兜底表情 */
  fallbackEmotion?: 'neutral' | 'smile' | 'blush' | 'aroused' | 'angry' | 'sad' | 'shocked' | 'smug';
  /** Wave 48 (ST `extensions/expressions`): VN 舞台立绘缩放百分比（75..135，默认 100） */
  vnSpriteScale?: number;
  /** Wave 48 (ST `extensions/expressions`): VN 舞台立绘不透明度百分比（55..100，默认 100） */
  vnSpriteOpacity?: number;
  /** ST 1.19 `hotswap_enabled`：在聊天顶部显示星标/置顶角色的 1 秒快切头像栏 */
  showHotswapBar?: boolean;
  /** ST 1.19 `extensions/vectors` Data Bank 混合语义向量检索开关 */
  dataBankVectorRag?: boolean;
  /** ST 1.19 `world_info_min_activations`：全局最少激活世界书条数（0 = 关闭，1..10） */
  worldbookMinActivations?: number;
  /** ST 1.19 `world_info_max_recursion_steps`：世界书递归最大层数（1..5，默认 3） */
  worldbookMaxRecursionSteps?: number;
  /** ST 1.19 `world_info_character_strategy`：多本世界书插入优先级（even / character_first / global_first） */
  worldbookInsertionStrategy?: 'even' | 'character_first' | 'global_first';
  /** ST 1.19 `world_info_case_sensitive`：世界书全局默认区分大小写 */
  worldbookDefaultCaseSensitive?: boolean;
  /** ST 1.19 `world_info_match_whole_words`：世界书全局默认整词匹配 */
  worldbookDefaultMatchWholeWords?: boolean;
  /** Wave 49 (ST `world_info_include_names`): 世界书关键词扫描时是否把发言人/角色姓名纳入扫描文本（默认 true；设为 false 避免角色名误触） */
  worldbookIncludeNames?: boolean;
  /** ST 1.19 右滑/右箭头越过最后一条候选时自动生成新候选回复（默认开启） */
  swipeRightToGenerate?: boolean;
  /** ST 1.19 `extensions/tts: narrate_translated_only`：存在双语译文时优先朗读中文译文 */
  ttsNarrateTranslatedOnly?: boolean;
  /** ST 1.19 `extensions/tts: ignore_brackets`：朗读时跳过括号内心理/动作描写（（）/()/【】） */
  ttsIgnoreBrackets?: boolean;
  /** ST 1.19 `extensions/tts: playback_rate`：语音朗读倍速（0.7..1.8，默认 1.0） */
  ttsPlaybackRate?: number;
  /** ST 1.19 `reasoning.js`：思维链解析模板预设（auto / think_xml / think_xml_compact / thinking_xml / thought_xml / gemma4 / openai_harmony / bracket_thought / thinking_process / custom） */
  reasoningTemplateId?: 'auto' | 'think_xml' | 'think_xml_compact' | 'thinking_xml' | 'thought_xml' | 'gemma4' | 'openai_harmony' | 'bracket_thought' | 'thinking_process' | 'custom';
  /** Wave 49 (ST `power-user.js: paste_long_text_as_file`): 粘贴超长文本时自动转为轻量 .txt 聊天附件 */
  pasteLongTextAsFile?: boolean;
  /** Wave 49: 长粘贴转附件触发字数阈值（1000..20000，默认 3000） */
  pasteLongTextThreshold?: number;
  /** Wave 50: 隐私与缓存保护开关——默认关闭（false），仅显式开启时才允许 AI 读取手机真实时间与全部时间宏 */
  allowAiReadDeviceTime?: boolean;
  /** ST 1.19 `restore_user_input`：请求中止或报错且未生成有效回复时，自动把用户输入还原回输入框（默认 true） */
  restoreUserInput?: boolean;
  /** ST 1.19 `openai.js: request_images`：请求原生多模态生图返回（Gemini responseModalities / OpenRouter modalities） */
  requestInlineImages?: boolean;
  /** 无 Function Calling 模型（Anthropic/Gemini/DeepSeek R1/DZMM 等）的 `<shock>JSON</shock>` 标签硬件联动兜底（默认开启，设为 false 关闭） */
  shockTagFallbackEnabled?: boolean;
  /** `<shock>` 协议提示词注入深度（0 = 系统提示词顶部；1..6 = 聊天内 @D 深度注入，默认 1 贴近最新回复，防长对话遗忘） */
  shockTagPromptDepth?: number;
  /** ST 1.18 可配置工具调用递归深度上限（1..10，默认 5，防 MCP/硬件工具循环失控） */
  toolCallingMaxRounds?: number;
  /** ST 1.18 代我回复（Impersonate）保留最后一条用户消息前缀 */
  impersonateLastUserPrefix?: boolean;
  /** ST 1.16–1.18 全局现代采样器（单通道未单独覆盖时作为兜底生效） */
  topK?: number;
  minP?: number;
  repetitionPenalty?: number;
  dryMultiplier?: number;
  dryBase?: number;
  dryAllowedLength?: number;
  dryPenaltyLastN?: number;
  xtcProbability?: number;
  xtcThreshold?: number;
  adaptiveTarget?: number;
  adaptiveDecay?: number;
  /** ST 1.17 OpenRouter 供应商路由过滤（仅 OpenRouter 域名自动生效） */
  openRouterProviders?: string[];
  openRouterIgnoreProviders?: string[];
  openRouterAllowFallbacks?: boolean;
}

export const DEFAULT_AUTO_SWIPE_BLACKLIST: string[] = [
  'As an AI',
  'I cannot fulfill',
  'I cannot assist',
  'I apologize, but I cannot',
  '作为人工智能',
  '作为一个AI',
  '我无法满足',
  '违反安全政策',
];

export const TAVERN_PROMPT_SECTION_LABELS: Record<TavernPromptSectionId, string> = {
  player: '玩家身份与预设',
  memory: '长期记忆',
  style: '风格增强',
  worldbook: '角色世界书',
  diary: '共享日记',
};

export const TAVERN_PROMPT_SECTION_IDS = Object.keys(TAVERN_PROMPT_SECTION_LABELS) as TavernPromptSectionId[];

export const TAVERN_GENERATION_PRESETS: Record<Exclude<TavernGenerationPresetId, 'custom'>, Omit<TavernGenerationConfig, 'presetId' | 'promptOrder' | 'enabledPromptSections'>> = {
  creative: { temperature: 1.1, topP: 0.96, maxTokens: 3_600, historyMessages: 300, contextWindowTokens: 65_536, frequencyPenalty: 0.4, presencePenalty: 0.3 },
  balanced: { temperature: 0.8, topP: 0.9, maxTokens: 3_000, historyMessages: 300, contextWindowTokens: 65_536, frequencyPenalty: 0.35, presencePenalty: 0.25 },
  precise: { temperature: 0.45, topP: 0.78, maxTokens: 2_048, historyMessages: 200, contextWindowTokens: 32_768, frequencyPenalty: 0.3, presencePenalty: 0.2 },
  longform: { temperature: 0.9, topP: 0.94, maxTokens: 4_096, historyMessages: 300, contextWindowTokens: 65_536, frequencyPenalty: 0.35, presencePenalty: 0.25 },
};

export const DEFAULT_TAVERN_GENERATION_CONFIG: TavernGenerationConfig = {
  presetId: 'balanced',
  ...TAVERN_GENERATION_PRESETS.balanced,
  promptOrder: [...TAVERN_PROMPT_SECTION_IDS],
  enabledPromptSections: [...TAVERN_PROMPT_SECTION_IDS],
};

const finiteNumber = (value: unknown, fallback: number, min: number, max: number, decimals = 2): number => {
  if (value === null || value === undefined || value === '') return fallback;
  const parsed = Number(value);
  if (!Number.isFinite(parsed)) return fallback;
  const bounded = Math.min(max, Math.max(min, parsed));
  const scale = 10 ** decimals;
  return Math.round(bounded * scale) / scale;
};

const normalizeSections = (value: unknown, includeMissing: boolean): TavernPromptSectionId[] => {
  const valid = Array.isArray(value)
    ? value.filter((item): item is TavernPromptSectionId => TAVERN_PROMPT_SECTION_IDS.includes(item as TavernPromptSectionId))
    : [];
  const unique = [...new Set(valid)];
  return includeMissing
    ? [...unique, ...TAVERN_PROMPT_SECTION_IDS.filter((id) => !unique.includes(id))]
    : unique;
};

export const normalizeTavernGenerationConfig = (value: unknown): TavernGenerationConfig => {
  const raw = value && typeof value === 'object' && !Array.isArray(value)
    ? value as Record<string, unknown>
    : {};
  const presetId: TavernGenerationPresetId = ['creative', 'balanced', 'precise', 'longform', 'custom'].includes(String(raw.presetId))
    ? raw.presetId as TavernGenerationPresetId
    : DEFAULT_TAVERN_GENERATION_CONFIG.presetId;
  const isLegacyMessageWindow = raw.contextWindowTokens === undefined;
  // 旧版本 balanced(1200) 和 precise(900) 在思维链大模型下容易截断，非自定义配置时自动升级至当前预设推荐预算
  const isLegacyLowPresetMaxTokens = (raw.maxTokens === 1_200 || raw.maxTokens === 900) && presetId !== 'custom';
  const effectiveMaxTokens = isLegacyLowPresetMaxTokens
    ? (TAVERN_GENERATION_PRESETS[presetId as Exclude<TavernGenerationPresetId, 'custom'>]?.maxTokens ?? DEFAULT_TAVERN_GENERATION_CONFIG.maxTokens)
    : raw.maxTokens;
  return {
    presetId,
    temperature: finiteNumber(raw.temperature, DEFAULT_TAVERN_GENERATION_CONFIG.temperature, 0, 2),
    topP: finiteNumber(raw.topP, DEFAULT_TAVERN_GENERATION_CONFIG.topP, 0.05, 1),
    maxTokens: finiteNumber(effectiveMaxTokens, DEFAULT_TAVERN_GENERATION_CONFIG.maxTokens, 128, 65_536, 0),
    historyMessages: isLegacyMessageWindow
      ? 200
      : finiteNumber(raw.historyMessages, DEFAULT_TAVERN_GENERATION_CONFIG.historyMessages, 20, 2_000, 0),
    contextWindowTokens: finiteNumber(raw.contextWindowTokens, DEFAULT_TAVERN_GENERATION_CONFIG.contextWindowTokens, 4_096, 1_048_576, 0),
    frequencyPenalty: finiteNumber(raw.frequencyPenalty, DEFAULT_TAVERN_GENERATION_CONFIG.frequencyPenalty ?? 0.35, -2, 2),
    presencePenalty: finiteNumber(raw.presencePenalty, DEFAULT_TAVERN_GENERATION_CONFIG.presencePenalty ?? 0.25, -2, 2),
    promptOrder: normalizeSections(raw.promptOrder, true),
    enabledPromptSections: raw.enabledPromptSections === undefined
      ? [...TAVERN_PROMPT_SECTION_IDS]
      : normalizeSections(raw.enabledPromptSections, false),
    ...(raw.trimIncompleteSentences === true ? { trimIncompleteSentences: true } : {}),
    ...(raw.reasoningAddToPrompts === true ? { reasoningAddToPrompts: true } : {}),
    ...(raw.reasoningMaxAdditions !== undefined
      ? { reasoningMaxAdditions: finiteNumber(raw.reasoningMaxAdditions, 1, 1, 10, 0) }
      : {}),
    ...(typeof raw.reasoningPrefix === 'string' && raw.reasoningPrefix.trim()
      ? { reasoningPrefix: raw.reasoningPrefix.trim().slice(0, 40) }
      : {}),
    ...(typeof raw.reasoningSuffix === 'string' && raw.reasoningSuffix.trim()
      ? { reasoningSuffix: raw.reasoningSuffix.trim().slice(0, 40) }
      : {}),
    ...(typeof raw.reasoningSeparator === 'string'
      ? { reasoningSeparator: raw.reasoningSeparator.slice(0, 32) }
      : {}),
    ...(typeof raw.reasoningPrefill === 'string' && raw.reasoningPrefill.trim()
      ? { reasoningPrefill: raw.reasoningPrefill.slice(0, 500) }
      : {}),
    ...(Array.isArray(raw.ttsSkipTags)
      ? (() => {
          const cleaned = [...new Set(
            raw.ttsSkipTags
              .filter((t): t is string => typeof t === 'string')
              .map((t) => t.trim().toLowerCase().replace(/^<|>$/g, '').replace(/[^a-z0-9_-]/g, ''))
              .filter(Boolean),
          )].slice(0, 20);
          return cleaned.length > 0 ? { ttsSkipTags: cleaned } : {};
        })()
      : {}),
    ...(raw.ttsSkipBrackets === true ? { ttsSkipBrackets: true } : {}),
    ...(raw.ttsPassAsterisks === true ? { ttsPassAsterisks: true } : {}),
    ...(raw.autoContinueEnabled === true ? { autoContinueEnabled: true } : {}),
    ...(raw.autoContinueTargetChars !== undefined
      ? { autoContinueTargetChars: finiteNumber(raw.autoContinueTargetChars, 0, 0, 4_000, 0) }
      : {}),
    ...(raw.autoContinueMaxSteps !== undefined
      ? { autoContinueMaxSteps: finiteNumber(raw.autoContinueMaxSteps, 2, 1, 3, 0) }
      : {}),
    ...(raw.continuePrefill === true ? { continuePrefill: true } : {}),
    ...(raw.continuePostfix === 'none' || raw.continuePostfix === 'space' || raw.continuePostfix === 'newline' || raw.continuePostfix === 'double_newline'
      ? { continuePostfix: raw.continuePostfix }
      : {}),
    ...(raw.sendIfEmptyMode === 'off' || raw.sendIfEmptyMode === 'nudge' || raw.sendIfEmptyMode === 'silent' || raw.sendIfEmptyMode === 'continue'
      ? { sendIfEmptyMode: raw.sendIfEmptyMode }
      : {}),
    ...(typeof raw.sendIfEmptyText === 'string' && raw.sendIfEmptyText.trim()
      ? { sendIfEmptyText: raw.sendIfEmptyText.trim().slice(0, 200) }
      : {}),
    ...(raw.smoothStreaming === true ? { smoothStreaming: true } : {}),
    ...(raw.streamFadeIn === true ? { streamFadeIn: true } : {}),
    ...(raw.quoteHighlight === true ? { quoteHighlight: true } : {}),
    ...(raw.autoCaptionEnabled === true ? { autoCaptionEnabled: true } : {}),
    ...(raw.wrapInQuotes === true ? { wrapInQuotes: true } : {}),
    ...(raw.collapseNewlines === true ? { collapseNewlines: true } : {}),
    ...(raw.autoSwipeEnabled === true ? { autoSwipeEnabled: true } : {}),
    ...(raw.autoSwipeMinChars !== undefined
      ? { autoSwipeMinChars: finiteNumber(raw.autoSwipeMinChars, 0, 0, 500, 0) }
      : {}),
    ...(Array.isArray(raw.autoSwipeBlacklist)
      ? {
          autoSwipeBlacklist: [...new Set(
            raw.autoSwipeBlacklist
              .filter((s): s is string => typeof s === 'string' && s.trim().length > 0)
              .map((s) => s.trim().slice(0, 80)),
          )].slice(0, 30),
        }
      : {}),
    ...(raw.autoFixMarkdown === false ? { autoFixMarkdown: false } : {}),
    ...(typeof raw.userPromptBias === 'string' && raw.userPromptBias.trim()
      ? { userPromptBias: raw.userPromptBias.slice(0, 300) }
      : {}),
    ...(raw.showUserPromptBias === false ? { showUserPromptBias: false } : {}),
    ...(Array.isArray(raw.customStoppingStrings)
      ? {
          customStoppingStrings: [...new Set(
            raw.customStoppingStrings
              .filter((s): s is string => typeof s === 'string' && s.length > 0)
              .map((s) => s.slice(0, 80)),
          )].slice(0, 12),
        }
      : {}),
    ...(raw.exampleDialogueMode === 'normal' || raw.exampleDialogueMode === 'pin' || raw.exampleDialogueMode === 'strip'
      ? { exampleDialogueMode: raw.exampleDialogueMode }
      : {}),
    ...(raw.preferCharacterPrompt === false ? { preferCharacterPrompt: false } : {}),
    ...(raw.chatDisplayMode === 'bubbles' || raw.chatDisplayMode === 'document' || raw.chatDisplayMode === 'single'
      ? { chatDisplayMode: raw.chatDisplayMode }
      : {}),
    ...(raw.showMessageIds === true ? { showMessageIds: true } : {}),
    ...(raw.hideChatAvatars === true ? { hideChatAvatars: true } : {}),
    ...(raw.squashSystemMessages === true ? { squashSystemMessages: true } : {}),
    ...(raw.namesBehaviorOverride === -1 || raw.namesBehaviorOverride === 0 || raw.namesBehaviorOverride === 1 || raw.namesBehaviorOverride === 2
      ? { namesBehaviorOverride: raw.namesBehaviorOverride }
      : {}),
    ...(typeof raw.markdownEscapeStrings === 'string' && raw.markdownEscapeStrings.trim()
      ? { markdownEscapeStrings: raw.markdownEscapeStrings.slice(0, 200) }
      : {}),
    ...(typeof raw.customCss === 'string' && raw.customCss.trim()
      ? { customCss: raw.customCss.slice(0, 8_000) }
      : {}),
    ...(raw.enableCustomCss === false ? { enableCustomCss: false } : {}),
    ...(raw.chatFontSize !== undefined && Number(raw.chatFontSize) >= 12
      ? { chatFontSize: finiteNumber(raw.chatFontSize, 14, 12, 20, 0) }
      : {}),
    ...(raw.chatLineHeight !== undefined && Number(raw.chatLineHeight) >= 1.4
      ? { chatLineHeight: finiteNumber(raw.chatLineHeight, 1.7, 1.4, 2.2, 2) }
      : {}),
    ...(raw.avatarShape === 'circle' || raw.avatarShape === 'rounded' || raw.avatarShape === 'portrait'
      ? { avatarShape: raw.avatarShape }
      : {}),
    ...(raw.bubbleOpacity !== undefined && Number(raw.bubbleOpacity) >= 60 && Number(raw.bubbleOpacity) <= 100
      ? { bubbleOpacity: finiteNumber(raw.bubbleOpacity, 95, 60, 100, 0) }
      : {}),
    ...(raw.bubbleBlur === false ? { bubbleBlur: false } : {}),
    ...(raw.reducedMotion === true ? { reducedMotion: true } : {}),
    ...(raw.highContrast === true ? { highContrast: true } : {}),
    ...(raw.chatMaxWidth === 'compact' || raw.chatMaxWidth === 'standard' || raw.chatMaxWidth === 'wide' || raw.chatMaxWidth === 'full'
      ? { chatMaxWidth: raw.chatMaxWidth }
      : {}),
    ...(raw.spoilerFreeMode === true ? { spoilerFreeMode: true } : {}),
    ...(raw.fastUiMode === true ? { fastUiMode: true } : {}),
    ...(typeof raw.dialogueColor === 'string' && /^#[0-9a-fA-F]{6}$/.test(raw.dialogueColor.trim())
      ? { dialogueColor: raw.dialogueColor.trim() }
      : {}),
    ...(typeof raw.italicsColor === 'string' && /^#[0-9a-fA-F]{6}$/.test(raw.italicsColor.trim())
      ? { italicsColor: raw.italicsColor.trim() }
      : {}),
    ...(raw.randomGreeting === true ? { randomGreeting: true } : {}),
    ...(raw.playMessageSound === true ? { playMessageSound: true } : {}),
    ...(raw.sendOnEnter === 'auto' || raw.sendOnEnter === 'enabled' || raw.sendOnEnter === 'disabled'
      ? { sendOnEnter: raw.sendOnEnter }
      : {}),
    ...(raw.showTimestamps === true ? { showTimestamps: true } : {}),
    ...(raw.confirmMessageDelete === false ? { confirmMessageDelete: false } : {}),
    ...(raw.autoScrollToBottom === false ? { autoScrollToBottom: false } : {}),
    ...(raw.smoothStreamingSpeed !== undefined
      ? { smoothStreamingSpeed: finiteNumber(raw.smoothStreamingSpeed, 4, 1, 10, 0) }
      : {}),
    ...(raw.ttsNarrateMode === 'all' || raw.ttsNarrateMode === 'dialogues_only' || raw.ttsNarrateMode === 'quoted_only'
      ? { ttsNarrateMode: raw.ttsNarrateMode }
      : {}),
    ...(raw.ttsSkipCodeblocks === false ? { ttsSkipCodeblocks: false } : {}),
    ...(typeof raw.customContinuePrompt === 'string' && raw.customContinuePrompt.trim()
      ? { customContinuePrompt: raw.customContinuePrompt.trim().slice(0, 1_500) }
      : {}),
    ...(typeof raw.customImpersonationPrompt === 'string' && raw.customImpersonationPrompt.trim()
      ? { customImpersonationPrompt: raw.customImpersonationPrompt.trim().slice(0, 1_500) }
      : {}),
    ...(raw.enableMdHotkeys === false ? { enableMdHotkeys: false } : {}),
    ...(raw.quickContinue === true ? { quickContinue: true } : {}),
    ...(raw.quickImpersonate === true ? { quickImpersonate: true } : {}),
    ...(raw.continueOnSend === true ? { continueOnSend: true } : {}),
    ...(raw.smoothStreamingNoThink === true ? { smoothStreamingNoThink: true } : {}),
    ...(raw.ttsNarrateByParagraphs === true ? { ttsNarrateByParagraphs: true } : {}),
    ...(raw.ttsApplyRegex === true ? { ttsApplyRegex: true } : {}),
    ...(typeof raw.ttsRegexPattern === 'string' && raw.ttsRegexPattern.trim()
      ? { ttsRegexPattern: raw.ttsRegexPattern.trim().slice(0, 300) }
      : {}),
    ...(raw.ttsDualVoiceEnabled === true ? { ttsDualVoiceEnabled: true } : {}),
    ...(typeof raw.ttsNarratorVoiceId === 'string' && raw.ttsNarratorVoiceId.trim()
      ? { ttsNarratorVoiceId: raw.ttsNarratorVoiceId.trim().slice(0, 120) }
      : {}),
    ...(() => {
      if (!raw.ttsSpeakerVoiceMap || typeof raw.ttsSpeakerVoiceMap !== 'object' || Array.isArray(raw.ttsSpeakerVoiceMap)) return {};
      const entries = Object.entries(raw.ttsSpeakerVoiceMap as Record<string, unknown>)
        .map(([k, v]) => [String(k || '').trim().slice(0, 60), String(v || '').trim().slice(0, 120)] as const)
        .filter(([k, v]) => k.length > 0 && v.length > 0)
        .slice(0, 40);
      return entries.length > 0 ? { ttsSpeakerVoiceMap: Object.fromEntries(entries) } : {};
    })(),
    ...(raw.worldInfoOverflowAlert === false ? { worldInfoOverflowAlert: false } : {}),
    ...(raw.expandUserInputMacros === 'prompt_only' || raw.expandUserInputMacros === 'display_and_prompt'
      ? { expandUserInputMacros: raw.expandUserInputMacros }
      : {}),
    ...(typeof raw.storyStringTemplateId === 'string' && ['default', 'xml_structured', 'literary_script', 'compact_budget', 'chatml_minimal', 'custom'].includes(raw.storyStringTemplateId) && raw.storyStringTemplateId !== 'default'
      ? { storyStringTemplateId: raw.storyStringTemplateId as TavernGenerationConfig['storyStringTemplateId'] }
      : {}),
    ...(typeof raw.customStoryStringTemplate === 'string' && raw.customStoryStringTemplate.trim()
      ? { customStoryStringTemplate: raw.customStoryStringTemplate.slice(0, 3_000) }
      : {}),
    ...(raw.autoGenerateInlineSceneImages === true ? { autoGenerateInlineSceneImages: true } : {}),
    ...(raw.autoCheckpointInterval !== undefined && Number(raw.autoCheckpointInterval) >= 5
      ? { autoCheckpointInterval: finiteNumber(raw.autoCheckpointInterval, 0, 5, 100, 0) }
      : {}),
    ...(raw.multiBubbleImMode === true ? { multiBubbleImMode: true } : {}),
    ...(() => {
      if (!raw.qualityGuard || typeof raw.qualityGuard !== 'object') return {};
      const qg = normalizeTavernQualityGuard(raw.qualityGuard);
      return qg.enabled ? { qualityGuard: qg } : {};
    })(),
    ...(() => {
      const target = normalizeReplyLengthTarget(raw.replyLengthTarget);
      return target !== 'off' ? { replyLengthTarget: target } : {};
    })(),
    ...(raw.collapseCodeBlocks === true ? { collapseCodeBlocks: true } : {}),
    ...(raw.expandMessageActions === true ? { expandMessageActions: true } : {}),
    ...(raw.worldbookDefaultRecursiveScan === true ? { worldbookDefaultRecursiveScan: true } : {}),
    ...(raw.worldbookWiFormatWrapAll === true ? { worldbookWiFormatWrapAll: true } : {}),
    ...(raw.worldbookDefaultUseGroupScoring === true ? { worldbookDefaultUseGroupScoring: true } : {}),
    ...(raw.worldbookPrioritizeInclusion === true ? { worldbookPrioritizeInclusion: true } : {}),
    ...(raw.reduceBlurEffects === true ? { reduceBlurEffects: true } : {}),
    ...(raw.chatWidthPercent !== undefined && Number(raw.chatWidthPercent) >= 60 && Number(raw.chatWidthPercent) < 100
      ? { chatWidthPercent: finiteNumber(raw.chatWidthPercent, 100, 60, 100, 0) }
      : {}),
    ...(raw.chatFontFamily === 'serif' || raw.chatFontFamily === 'mono'
      ? { chatFontFamily: raw.chatFontFamily }
      : {}),
    ...(raw.memorySummaryStyle === 'facts' || raw.memorySummaryStyle === 'relations' || raw.memorySummaryStyle === 'compact' || raw.memorySummaryStyle === 'custom'
      ? { memorySummaryStyle: raw.memorySummaryStyle }
      : {}),
    ...(typeof raw.customMemorySummaryPrompt === 'string' && raw.customMemorySummaryPrompt.trim()
      ? { customMemorySummaryPrompt: raw.customMemorySummaryPrompt.trim().slice(0, 1200) }
      : {}),
    ...(raw.playSoundUnfocused === true ? { playSoundUnfocused: true } : {}),
    ...(raw.worldbookContextPercent !== undefined && Number(raw.worldbookContextPercent) >= 5
      ? { worldbookContextPercent: finiteNumber(raw.worldbookContextPercent, 0, 5, 80, 0) }
      : {}),
    ...(raw.worldbookMinActivationsDepthMax !== undefined && Number(raw.worldbookMinActivationsDepthMax) > 0
      ? { worldbookMinActivationsDepthMax: finiteNumber(raw.worldbookMinActivationsDepthMax, 0, 1, 200, 0) }
      : {}),
    ...(raw.reasoningAutoExpand === true ? { reasoningAutoExpand: true } : {}),
    ...(raw.showMessageTokenCount === false ? { showMessageTokenCount: false } : {}),
    ...(raw.touchSwipeGestures === false ? { touchSwipeGestures: false } : {}),
    ...(raw.doubleTapEditMessage === false ? { doubleTapEditMessage: false } : {}),
    ...(raw.collapseLongOldMessages === false ? { collapseLongOldMessages: false } : {}),
    ...(raw.candidateCount !== undefined && Number(raw.candidateCount) > 1
      ? { candidateCount: finiteNumber(raw.candidateCount, 1, 1, 4, 0) }
      : {}),
    ...(typeof raw.assistantImpersonationPrefill === 'string' && raw.assistantImpersonationPrefill.trim()
      ? { assistantImpersonationPrefill: raw.assistantImpersonationPrefill.slice(0, 1_000) }
      : {}),
    ...(typeof raw.newChatPrompt === 'string' && raw.newChatPrompt.trim()
      ? { newChatPrompt: raw.newChatPrompt.trim().slice(0, 1_000) }
      : {}),
    ...(typeof raw.groupNudgePrompt === 'string' && raw.groupNudgePrompt.trim()
      ? { groupNudgePrompt: raw.groupNudgePrompt.trim().slice(0, 1_000) }
      : {}),
    ...(raw.chatDisplayTruncation !== undefined
      ? { chatDisplayTruncation: finiteNumber(raw.chatDisplayTruncation, 50, 20, 500, 0) }
      : {}),
    ...(raw.worldbookGlobalTokenCap !== undefined && Number(raw.worldbookGlobalTokenCap) > 0
      ? { worldbookGlobalTokenCap: finiteNumber(raw.worldbookGlobalTokenCap, 0, 512, 32_768, 0) }
      : {}),
    ...(raw.emotionClassifierMode === 'llm' ? { emotionClassifierMode: 'llm' } : {}),
    ...(typeof raw.fallbackEmotion === 'string' && ['neutral', 'smile', 'blush', 'aroused', 'angry', 'sad', 'shocked', 'smug'].includes(raw.fallbackEmotion) && raw.fallbackEmotion !== 'neutral'
      ? { fallbackEmotion: raw.fallbackEmotion as TavernGenerationConfig['fallbackEmotion'] }
      : {}),
    ...(raw.vnSpriteScale !== undefined && Number.isFinite(Number(raw.vnSpriteScale)) && Number(raw.vnSpriteScale) !== 100
      ? { vnSpriteScale: finiteNumber(raw.vnSpriteScale, 100, 75, 135, 0) }
      : {}),
    ...(raw.vnSpriteOpacity !== undefined && Number.isFinite(Number(raw.vnSpriteOpacity)) && Number(raw.vnSpriteOpacity) !== 100
      ? { vnSpriteOpacity: finiteNumber(raw.vnSpriteOpacity, 100, 55, 100, 0) }
      : {}),
    ...(raw.showHotswapBar === true ? { showHotswapBar: true } : {}),
    ...(raw.dataBankVectorRag === true ? { dataBankVectorRag: true } : {}),
    ...(raw.worldbookMinActivations !== undefined && Number(raw.worldbookMinActivations) > 0
      ? { worldbookMinActivations: finiteNumber(raw.worldbookMinActivations, 0, 1, 10, 0) }
      : {}),
    ...(raw.worldbookMaxRecursionSteps !== undefined && Number(raw.worldbookMaxRecursionSteps) > 0
      ? { worldbookMaxRecursionSteps: finiteNumber(raw.worldbookMaxRecursionSteps, 3, 1, 5, 0) }
      : {}),
    ...(raw.worldbookInsertionStrategy === 'character_first' || raw.worldbookInsertionStrategy === 'global_first'
      ? { worldbookInsertionStrategy: raw.worldbookInsertionStrategy }
      : {}),
    ...(raw.worldbookDefaultCaseSensitive === true ? { worldbookDefaultCaseSensitive: true } : {}),
    ...(raw.worldbookDefaultMatchWholeWords === true ? { worldbookDefaultMatchWholeWords: true } : {}),
    ...(raw.worldbookIncludeNames === false ? { worldbookIncludeNames: false } : {}),
    ...(raw.swipeRightToGenerate === false ? { swipeRightToGenerate: false } : {}),
    ...(raw.ttsNarrateTranslatedOnly === true ? { ttsNarrateTranslatedOnly: true } : {}),
    ...(raw.ttsIgnoreBrackets === true ? { ttsIgnoreBrackets: true } : {}),
    ...(raw.ttsPlaybackRate !== undefined && Number(raw.ttsPlaybackRate) !== 1
      ? { ttsPlaybackRate: finiteNumber(raw.ttsPlaybackRate, 1, 0.7, 1.8, 2) }
      : {}),
    ...(typeof raw.reasoningTemplateId === 'string' && ['think_xml', 'think_xml_compact', 'thinking_xml', 'thought_xml', 'gemma4', 'openai_harmony', 'bracket_thought', 'thinking_process', 'custom'].includes(raw.reasoningTemplateId)
      ? { reasoningTemplateId: raw.reasoningTemplateId as TavernGenerationConfig['reasoningTemplateId'] }
      : {}),
    ...(raw.pasteLongTextAsFile === true ? { pasteLongTextAsFile: true } : {}),
    ...(raw.pasteLongTextThreshold !== undefined && Number.isFinite(Number(raw.pasteLongTextThreshold)) && Number(raw.pasteLongTextThreshold) !== 3000
      ? { pasteLongTextThreshold: finiteNumber(raw.pasteLongTextThreshold, 3000, 1000, 20_000, 0) }
      : {}),
    ...(raw.allowAiReadDeviceTime === true ? { allowAiReadDeviceTime: true } : {}),
    ...(raw.restoreUserInput === false ? { restoreUserInput: false } : {}),
    ...(raw.requestInlineImages === true ? { requestInlineImages: true } : {}),
    ...(raw.shockTagFallbackEnabled === false ? { shockTagFallbackEnabled: false } : {}),
    ...(raw.shockTagPromptDepth !== undefined && raw.shockTagPromptDepth !== null && raw.shockTagPromptDepth !== '' && Number.isFinite(Number(raw.shockTagPromptDepth))
      ? { shockTagPromptDepth: finiteNumber(raw.shockTagPromptDepth, 1, 0, 6, 0) }
      : {}),
    ...(raw.toolCallingMaxRounds !== undefined && raw.toolCallingMaxRounds !== null && raw.toolCallingMaxRounds !== '' && Number.isFinite(Number(raw.toolCallingMaxRounds))
      ? { toolCallingMaxRounds: finiteNumber(raw.toolCallingMaxRounds, 5, 1, 10, 0) }
      : {}),
    ...(raw.impersonateLastUserPrefix === true ? { impersonateLastUserPrefix: true } : {}),
    ...(raw.topK !== undefined && Number(raw.topK) >= 1
      ? { topK: finiteNumber(raw.topK, 0, 1, 500, 0) }
      : {}),
    ...(raw.minP !== undefined && Number(raw.minP) > 0
      ? { minP: finiteNumber(raw.minP, 0, 0.001, 1, 3) }
      : {}),
    ...(raw.repetitionPenalty !== undefined && Number(raw.repetitionPenalty) >= 0.5 && Number(raw.repetitionPenalty) !== 1
      ? { repetitionPenalty: finiteNumber(raw.repetitionPenalty, 1, 0.5, 2, 3) }
      : {}),
    ...(raw.dryMultiplier !== undefined && Number(raw.dryMultiplier) > 0
      ? { dryMultiplier: finiteNumber(raw.dryMultiplier, 0, 0.05, 5, 2) }
      : {}),
    ...(raw.dryBase !== undefined && Number(raw.dryBase) >= 1
      ? { dryBase: finiteNumber(raw.dryBase, 1.75, 1, 4, 2) }
      : {}),
    ...(raw.dryAllowedLength !== undefined && Number(raw.dryAllowedLength) >= 1
      ? { dryAllowedLength: finiteNumber(raw.dryAllowedLength, 2, 1, 20, 0) }
      : {}),
    ...(raw.dryPenaltyLastN !== undefined && Number(raw.dryPenaltyLastN) > 0
      ? { dryPenaltyLastN: finiteNumber(raw.dryPenaltyLastN, 0, 1, 8_192, 0) }
      : {}),
    ...(raw.xtcProbability !== undefined && Number(raw.xtcProbability) > 0
      ? { xtcProbability: finiteNumber(raw.xtcProbability, 0, 0.01, 1, 3) }
      : {}),
    ...(raw.xtcThreshold !== undefined && Number(raw.xtcThreshold) >= 0 && Number(raw.xtcThreshold) <= 0.5 && raw.xtcThreshold !== ''
      ? { xtcThreshold: finiteNumber(raw.xtcThreshold, 0.1, 0, 0.5, 3) }
      : {}),
    ...(raw.adaptiveTarget !== undefined && Number(raw.adaptiveTarget) > 0 && Number(raw.adaptiveTarget) < 1
      ? { adaptiveTarget: finiteNumber(raw.adaptiveTarget, 0, 0.01, 0.99, 3) }
      : {}),
    ...(raw.adaptiveDecay !== undefined && Number(raw.adaptiveDecay) >= 0 && Number(raw.adaptiveDecay) <= 0.99 && raw.adaptiveDecay !== ''
      ? { adaptiveDecay: finiteNumber(raw.adaptiveDecay, 0.9, 0, 0.99, 3) }
      : {}),
    ...(Array.isArray(raw.openRouterProviders) && raw.openRouterProviders.length > 0
      ? {
          openRouterProviders: [...new Set(
            raw.openRouterProviders
              .filter((s): s is string => typeof s === 'string' && s.trim().length > 0)
              .map((s) => s.trim().slice(0, 60)),
          )].slice(0, 10),
        }
      : {}),
    ...(Array.isArray(raw.openRouterIgnoreProviders) && raw.openRouterIgnoreProviders.length > 0
      ? {
          openRouterIgnoreProviders: [...new Set(
            raw.openRouterIgnoreProviders
              .filter((s): s is string => typeof s === 'string' && s.trim().length > 0)
              .map((s) => s.trim().slice(0, 60)),
          )].slice(0, 12),
        }
      : {}),
    ...(raw.openRouterAllowFallbacks === false ? { openRouterAllowFallbacks: false } : {}),
  };
};

/**
 * 合并单通道高级采样器与全局默认采样器（单通道显式配置优先，否则回退至全局生成设置）。
 */
export const resolveEffectiveAdvancedSamplers = (
  gen: TavernGenerationConfig,
  channel?: {
    topK?: number;
    minP?: number;
    repetitionPenalty?: number;
    dryMultiplier?: number;
    dryBase?: number;
    dryAllowedLength?: number;
    dryPenaltyLastN?: number;
    xtcProbability?: number;
    xtcThreshold?: number;
    adaptiveTarget?: number;
    adaptiveDecay?: number;
    openRouterProviders?: string[];
    openRouterIgnoreProviders?: string[];
    openRouterAllowFallbacks?: boolean;
  } | null,
) => ({
  ...(channel?.topK !== undefined ? { topK: channel.topK } : gen.topK !== undefined ? { topK: gen.topK } : {}),
  ...(channel?.minP !== undefined ? { minP: channel.minP } : gen.minP !== undefined ? { minP: gen.minP } : {}),
  ...(channel?.repetitionPenalty !== undefined ? { repetitionPenalty: channel.repetitionPenalty } : gen.repetitionPenalty !== undefined ? { repetitionPenalty: gen.repetitionPenalty } : {}),
  ...(channel?.dryMultiplier !== undefined ? { dryMultiplier: channel.dryMultiplier } : gen.dryMultiplier !== undefined ? { dryMultiplier: gen.dryMultiplier } : {}),
  ...(channel?.dryBase !== undefined ? { dryBase: channel.dryBase } : gen.dryBase !== undefined ? { dryBase: gen.dryBase } : {}),
  ...(channel?.dryAllowedLength !== undefined ? { dryAllowedLength: channel.dryAllowedLength } : gen.dryAllowedLength !== undefined ? { dryAllowedLength: gen.dryAllowedLength } : {}),
  ...(channel?.dryPenaltyLastN !== undefined ? { dryPenaltyLastN: channel.dryPenaltyLastN } : gen.dryPenaltyLastN !== undefined ? { dryPenaltyLastN: gen.dryPenaltyLastN } : {}),
  ...(channel?.xtcProbability !== undefined ? { xtcProbability: channel.xtcProbability } : gen.xtcProbability !== undefined ? { xtcProbability: gen.xtcProbability } : {}),
  ...(channel?.xtcThreshold !== undefined ? { xtcThreshold: channel.xtcThreshold } : gen.xtcThreshold !== undefined ? { xtcThreshold: gen.xtcThreshold } : {}),
  ...(channel?.adaptiveTarget !== undefined ? { adaptiveTarget: channel.adaptiveTarget } : gen.adaptiveTarget !== undefined ? { adaptiveTarget: gen.adaptiveTarget } : {}),
  ...(channel?.adaptiveDecay !== undefined ? { adaptiveDecay: channel.adaptiveDecay } : gen.adaptiveDecay !== undefined ? { adaptiveDecay: gen.adaptiveDecay } : {}),
  ...(channel?.openRouterProviders?.length ? { openRouterProviders: channel.openRouterProviders } : gen.openRouterProviders?.length ? { openRouterProviders: gen.openRouterProviders } : {}),
  ...(channel?.openRouterIgnoreProviders?.length ? { openRouterIgnoreProviders: channel.openRouterIgnoreProviders } : gen.openRouterIgnoreProviders?.length ? { openRouterIgnoreProviders: gen.openRouterIgnoreProviders } : {}),
  ...(channel?.openRouterAllowFallbacks !== undefined
    ? { openRouterAllowFallbacks: channel.openRouterAllowFallbacks }
    : gen.openRouterAllowFallbacks === false
      ? { openRouterAllowFallbacks: false }
      : {}),
});

// Display cleanup must not rewrite code, including partially streamed fenced blocks.
const transformOutsideMarkdownCode = (text: string, transform: (part: string) => string, closeFence = false): string => {
  const lines = text.match(/[^\r\n]*(?:\r\n|\r|\n|$)/g) || [];
  let result = '';
  let prose = '';
  let fence = '';
  const flush = () => {
    const spans = prose.split(/((?<!`)(`+)(?!`)[^\r\n]*?\2(?!`))/);
    for (let i = 0; i < spans.length; i += 3) {
      result += transform(spans[i]);
      if (i + 1 < spans.length) result += spans[i + 1];
    }
    prose = '';
  };
  for (const line of lines) {
    if (fence) {
      result += line;
      const closing = /^ {0,3}(`{3,}|~{3,})[ \t]*(?:\r\n|\r|\n|$)$/.exec(line)?.[1];
      if (closing && closing[0] === fence[0] && closing.length >= fence.length) fence = '';
    } else {
      const opening = /^ {0,3}(`{3,}|~{3,})([^\r\n]*)/.exec(line);
      if (!opening || (opening[1][0] === '`' && opening[2].includes('`'))) {
        prose += line;
        continue;
      }
      flush();
      fence = opening[1];
      result += line;
    }
  }
  flush();
  if (closeFence && fence) result += (/[\r\n]$/.test(result) ? '' : '\n') + fence;
  return result;
};

/**
 * ST 1.19 `markdown_escape_strings`：在 Markdown 渲染前将用户指定的符号（如 `~`、`_`、`#`）转义，
 * 跳过 ``` 代码块内部，避免 `~撒娇~` 或 `snake_case` 被误渲染为删除线/斜体。
 */
export const applyMarkdownEscapeStrings = (text: string, escapeStrings?: string): string => {
  if (typeof text !== 'string' || !text || typeof escapeStrings !== 'string' || !escapeStrings.trim()) return text || '';
  const tokens = [...new Set(
    escapeStrings
      .split(/[\n,，]+/)
      .map((s) => s.trim())
      .filter((s) => s.length > 0 && s.length <= 16),
  )].slice(0, 24);
  if (tokens.length === 0) return text;

  const escapedRegex = new RegExp(
    tokens
      .sort((a, b) => b.length - a.length)
      .map((t) => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))
      .join('|'),
    'g',
  );

  return transformOutsideMarkdownCode(text, (part) => part.replace(escapedRegex, (token, offset: number) => {
    let slashes = 0;
    for (let i = offset - 1; i >= 0 && part[i] === '\\'; i -= 1) slashes += 1;
    return slashes % 2 === 1 ? token : `\\${token}`;
  }));
};

/**
 * ST 1.19 `custom_css` 安全净化器：
 * 允许自定义颜色、字体、气泡圆角、边框与排版，严格屏蔽 `@import`、`url(...)`、`expression(...)`、`javascript:` 与 `</style>` 逃逸。
 */
export const sanitizeTavernCustomCss = (css?: string): string => {
  if (typeof css !== 'string' || !css.trim()) return '';
  const root = '.tavern-chat-root';
  const allowedProperty = /^(?:color|background|background-color|font(?:-family|-size|-weight|-style)?|line-height|letter-spacing|word-spacing|text-(?:align|decoration|indent|transform|shadow)|white-space|overflow-wrap|word-break|border(?:-(?:top|right|bottom|left|width|style|color|radius))?|(?:margin|padding)(?:-(?:top|right|bottom|left|inline|block))?|box-shadow|display|opacity)$/i;
  const safeSelector = /^(?:[.#]?[a-zA-Z_][\w-]*|[*]|[ >]|:(?:hover|active|focus-visible|first-child|last-child|first-of-type|last-of-type)\b)+$/;
  const safeFunction = /^(?:rgb|rgba|hsl|hsla|hwb|oklab|oklch|lch|lab|color|calc|min|max|clamp|linear-gradient|radial-gradient|repeating-linear-gradient)$/i;
  const input = css.slice(0, 8_000).replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/<script\b[^>]*>[\s\S]*?<\/script\s*>/gi, '').replace(/<[^>]*>/g, '');
  const out: string[] = [];
  let cursor = 0;
  while (cursor < input.length) {
    const open = input.indexOf('{', cursor);
    if (open < 0) break;
    const selector = input.slice(cursor, open).trim().split(';').at(-1)?.trim() || '';
    let depth = 1;
    let close = open + 1;
    for (; close < input.length && depth; close++) {
      if (input[close] === '{') depth++;
      if (input[close] === '}') depth--;
    }
    if (depth) break;
    const body = input.slice(open + 1, close - 1);
    cursor = close;
    if (!selector || selector.startsWith('@') || /[{}]/.test(body)) continue;
    const selectors = selector.split(',').map((item) => item.trim());
    if (!selectors.every((item) => safeSelector.test(item) && !/^(?:html|body)(?:$|[.#: >])/.test(item))) continue;
    const declarations = body.split(';').flatMap((decl) => {
      const delimiter = decl.indexOf(':');
      if (delimiter < 1) return [];
      const property = decl.slice(0, delimiter).trim().toLowerCase();
      const value = decl.slice(delimiter + 1).trim();
      if (!allowedProperty.test(property) || !value || /[\\@{}<>:]|\/\//.test(value)) return [];
      if ([...value.matchAll(/([a-z_-]+)\s*\(/gi)].some((match) => !safeFunction.test(match[1]))) return [];
      return [property + ': ' + value];
    });
    if (declarations.length) {
      const scoped = selectors.map((item) => item === root || item.startsWith(root + ' ') || item.startsWith(root + '>')
        ? item : root + ' ' + item);
      out.push(scoped.join(', ') + ' { ' + declarations.join('; ') + '; }');
    }
  }
  return out.join('\n');
};

/**
 * 将无代码聊天排版与视觉定制选项编译为作用域限定在 `.tavern-chat-root` 的安全 CSS。
 */
export const buildTavernVisualCustomCss = (config?: Partial<TavernGenerationConfig>): string => {
  if (!config) return '';
  const rules: string[] = [];
  const rootVars: string[] = [];
  const proseSurfaceSelector = [
    '.tavern-chat-root .liquid-bubble-ai',
    '.tavern-chat-root .liquid-bubble-user',
    '.tavern-chat-root .liquid-bubble-sese',
    '.tavern-chat-root .tavern-document-ai',
    '.tavern-chat-root .story-template-message',
  ].join(', ');
  const proseBodySelector = [
    '.tavern-chat-root [data-tavern-original-prose]',
    '.tavern-chat-root [data-tavern-original-prose] > div',
    '.tavern-chat-root [data-tavern-translation]',
    '.tavern-chat-root [data-tavern-translation] > div',
  ].join(', ');
  const proseAllSelector = `${proseSurfaceSelector}, ${proseBodySelector}`;

  if (typeof config.chatFontSize === 'number' && Number.isFinite(config.chatFontSize)) {
    const px = Math.min(20, Math.max(12, Math.round(config.chatFontSize)));
    rootVars.push(`--tavern-prose-size: ${px}px;`);
    rules.push(`${proseAllSelector} { font-size: ${px}px !important; }`);
  }
  const hasExplicitLineHeight = typeof config.chatLineHeight === 'number' && Number.isFinite(config.chatLineHeight);
  if (hasExplicitLineHeight) {
    const lh = Math.min(2.2, Math.max(1.4, Math.round(config.chatLineHeight! * 100) / 100));
    rootVars.push(`--tavern-prose-lh: ${lh};`);
    rules.push(`${proseAllSelector} { line-height: ${lh} !important; }`);
  }
  if (typeof config.bubbleOpacity === 'number' && Number.isFinite(config.bubbleOpacity) && config.bubbleOpacity < 100) {
    const alpha = Math.min(1, Math.max(0.6, Math.round(config.bubbleOpacity) / 100));
    rules.push(`${proseSurfaceSelector} { opacity: ${alpha}; }`);
  }
  if (config.bubbleBlur === false) {
    rules.push(`${proseSurfaceSelector} { backdrop-filter: none !important; -webkit-backdrop-filter: none !important; }`);
  }
  if (config.avatarShape === 'rounded') {
    rules.push(`.tavern-chat-root .tavern-msg-avatar { border-radius: 10px !important; }`);
  } else if (config.avatarShape === 'portrait') {
    rules.push(`.tavern-chat-root .tavern-msg-avatar { border-radius: 10px !important; height: 48px !important; width: 34px !important; }`);
  }
  if (config.chatMaxWidth === 'compact') {
    rules.push(`.tavern-chat-root { max-width: 26rem !important; }`);
  } else if (config.chatMaxWidth === 'wide') {
    rules.push(`.tavern-chat-root { max-width: 44rem !important; }`);
  } else if (config.chatMaxWidth === 'full') {
    rules.push(`.tavern-chat-root { max-width: 100% !important; }`);
  }
  if (config.reducedMotion === true) {
    rules.push(`.tavern-chat-root *, .tavern-chat-root *::before, .tavern-chat-root *::after { animation-duration: 0.001ms !important; animation-iteration-count: 1 !important; transition-duration: 0.001ms !important; scroll-behavior: auto !important; }`);
  }
  if (config.highContrast === true) {
    rules.push(`${proseSurfaceSelector} { border-width: 1.5px !important; border-color: rgba(15, 23, 42, 0.45) !important; color: #0f172a !important; background-color: rgba(255, 255, 255, 0.96) !important; }`);
  }
  if (config.chatDisplayMode === 'single') {
    rules.push(`.tavern-chat-root .tavern-msg-avatar { display: none !important; }`);
    rules.push(`${proseSurfaceSelector} { border-radius: 12px !important; max-width: 100% !important;${hasExplicitLineHeight ? '' : ' line-height: 1.85 !important;'} letter-spacing: 0.015em; }`);
  } else if (config.hideChatAvatars === true) {
    rules.push(`.tavern-chat-root .tavern-msg-avatar { display: none !important; }`);
  }
  if (config.fastUiMode === true || config.reduceBlurEffects === true) {
    rules.push(`.tavern-chat-root, .tavern-chat-root * { backdrop-filter: none !important; -webkit-backdrop-filter: none !important; box-shadow: none !important; }`);
  }
  if (typeof config.chatWidthPercent === 'number' && Number.isFinite(config.chatWidthPercent) && config.chatWidthPercent >= 60 && config.chatWidthPercent < 100) {
    const pct = Math.min(100, Math.max(60, Math.round(config.chatWidthPercent)));
    rules.push(`.tavern-chat-root .tavern-scroll-canvas > div { width: ${pct}% !important; margin-left: auto !important; margin-right: auto !important; }`);
  }
  if (config.chatFontFamily === 'serif') {
    const serifStack = '"Songti SC", "Noto Serif SC", "STSong", Georgia, serif';
    rootVars.push(`--tavern-prose-font: ${serifStack};`);
    rules.push(`${proseAllSelector} { font-family: ${serifStack} !important; }`);
  } else if (config.chatFontFamily === 'mono') {
    const monoStack = 'ui-monospace, SFMono-Regular, Menlo, Consolas, monospace';
    rootVars.push(`--tavern-prose-font: ${monoStack};`);
    rules.push(`${proseAllSelector} { font-family: ${monoStack} !important; }`);
  }
  if (typeof config.dialogueColor === 'string' && /^#[0-9a-fA-F]{6}$/.test(config.dialogueColor.trim())) {
    const c = config.dialogueColor.trim();
    rules.push(`.tavern-chat-root .liquid-bubble-ai .tavern-dialogue-quote, .tavern-chat-root .liquid-bubble-sese .tavern-dialogue-quote, .tavern-chat-root .tavern-document-ai .tavern-dialogue-quote, .tavern-chat-root .bg-white\\/85 .tavern-dialogue-quote { color: ${c} !important; }`);
  }
  if (typeof config.italicsColor === 'string' && /^#[0-9a-fA-F]{6}$/.test(config.italicsColor.trim())) {
    const c = config.italicsColor.trim();
    rules.push(`.tavern-chat-root .liquid-bubble-ai .tavern-narrative-italic, .tavern-chat-root .liquid-bubble-sese .tavern-narrative-italic, .tavern-chat-root .tavern-document-ai .tavern-narrative-italic, .tavern-chat-root .bg-white\\/85 .tavern-narrative-italic { color: ${c} !important; }`);
  }
  if (rootVars.length > 0) {
    rules.unshift(`.tavern-chat-root { ${rootVars.join(' ')} }`);
  }
  return rules.join('\n');
};

/**
 * ST 1.19 `play_message_sound` + `play_sound_unfocused`：纯 Web Audio API 合成的柔和双音轻提示音（零外部资源、无异常抛出）。
 */
export const playTavernReplyChime = (options?: { onlyWhenUnfocused?: boolean }): boolean => {
  if (typeof window === 'undefined') return false;
  if (options?.onlyWhenUnfocused && typeof document !== 'undefined') {
    const isHidden = document.hidden === true;
    const isBlurred = typeof document.hasFocus === 'function' ? !document.hasFocus() : false;
    if (!isHidden && !isBlurred) return false;
  }
  try {
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return false;
    const ctx = new AudioCtx();
    const now = ctx.currentTime;
    const playTone = (freq: number, startOffset: number, duration: number, peakGain: number) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, now + startOffset);
      gain.gain.setValueAtTime(0.0001, now + startOffset);
      gain.gain.exponentialRampToValueAtTime(peakGain, now + startOffset + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + startOffset + duration);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + startOffset);
      osc.stop(now + startOffset + duration + 0.02);
    };
    playTone(587.33, 0, 0.16, 0.06); // D5
    playTone(880, 0.09, 0.24, 0.05); // A5
    window.setTimeout(() => { void ctx.close().catch(() => {}); }, 600);
    return true;
  } catch {
    return false;
  }
};

/**
 * ST 1.19 `power-user.js` `fixMarkdown`：
 * 1. 清除成对 `* 动作 *` / `** 强调 **` 内侧紧邻标记的多余空格；
 * 2. 在 `forDisplay=true` 渲染模式下，自动补全行内落单的 `*`、`"` 以及未闭合的代码块围栏 ```，
 *    同时不篡改原始落盘消息，确保 `/continue` 续写无缝衔接。
 */
export const fixGeneratedMarkdown = (text: string, forDisplay = true): string => {
  if (typeof text !== 'string' || !text) return '';
  // 1. 剥离成对 *...* / **...** / _..._ 内侧多余空白（跳过代码块与行内代码）
  const trimmedSpacing = transformOutsideMarkdownCode(text, (part) => {
    let result = part;
    const formatRegex = /(?<!\\)([*_]{1,2})([\s\S]*?)(?<!\\)\1/gm;
    const matches: RegExpExecArray[] = [];
    let match: RegExpExecArray | null;
    while ((match = formatRegex.exec(result)) !== null) {
      matches.push(match);
    }
    for (let i = matches.length - 1; i >= 0; i -= 1) {
      const m = matches[i];
      const matchText = m[0];
      if (matchText.includes('\n')) continue;
      const replacement = matchText.replace(
        /(\*|_)([\t \u00a0\u1680\u2000-\u200a\u202f\u205f\u3000\ufeff]+)|([\t \u00a0\u1680\u2000-\u200a\u202f\u205f\u3000\ufeff]+)(\*|_)/g,
        '$1$4',
      );
      result = result.slice(0, m.index) + replacement + result.slice(m.index + matchText.length);
    }
    return result;
  }, forDisplay);

  if (!forDisplay) return trimmedSpacing;

  // 2. 整行奇偶配对补全落单的 * 与 "：仅排除行内 `code` 内容计数，避免跨行内代码的成对引号/星号被误拆
  const lines = trimmedSpacing.split('\n');
  let fence = '';
  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i];
    if (fence) {
      const closing = /^ {0,3}(`{3,}|~{3,})[ \t]*\r?$/.exec(line)?.[1];
      if (closing && closing[0] === fence[0] && closing.length >= fence.length) fence = '';
      continue;
    }
    const opening = /^ {0,3}(`{3,}|~{3,})([^\r\n]*)/.exec(line);
    if (opening && !(opening[1][0] === '`' && opening[2].includes('`'))) {
      fence = opening[1];
      continue;
    }
    let fixedLine = line;
    const withoutInlineCode = fixedLine.replace(/(?<!`)(`+)(?!`)[^\r\n]*?\1(?!`)/g, '');
    const listPrefixStripped = /^\s*\*\s+/.test(withoutInlineCode)
      ? withoutInlineCode.replace(/^\s*\*\s+/, '')
      : withoutInlineCode;
    const starCount = (listPrefixStripped.match(/(?<!\\)\*/g) || []).length;
    if (starCount > 0 && starCount % 2 === 1) {
      fixedLine = `${fixedLine.trimEnd()}*`;
    }
    const quoteCount = (withoutInlineCode.match(/"/g) || []).length;
    if (quoteCount > 0 && quoteCount % 2 === 1) {
      fixedLine = `${fixedLine.trimEnd()}"`;
    }
    lines[i] = fixedLine;
  }
  return lines.join('\n');
};

export const MAX_CLIENT_STOP_STRINGS = 12;

/**
 * ST 1.19 `custom_stopping_strings`：合并预设停止词与全局自定义停止词，支持宏展开与去重。
 * 默认 maxCount=4 兼容上游 OpenAI API 硬上限；传入 MAX_CLIENT_STOP_STRINGS (12) 用于客户端实时流式截停兜底。
 */
export const mergeCustomStoppingStrings = (
  presetStops: readonly string[] | undefined,
  customStops: readonly string[] | undefined,
  expand?: (text: string) => string,
  maxCount = 4,
): string[] => {
  const limit = Math.max(1, Math.min(MAX_CLIENT_STOP_STRINGS, Math.round(maxCount)));
  const merged: string[] = [];
  const seen = new Set<string>();
  const pushAll = (list?: readonly string[]) => {
    if (!Array.isArray(list)) return;
    for (const raw of list) {
      if (typeof raw !== 'string') continue;
      // 支持用户输入字面量 \n 表示换行停止词
      const unescaped = raw.replace(/\\n/g, '\n').replace(/\\r/g, '\r').replace(/\\t/g, '\t');
      const expanded = expand ? expand(unescaped) : unescaped;
      if (!expanded || seen.has(expanded)) continue;
      seen.add(expanded);
      merged.push(expanded);
      if (merged.length >= limit) return;
    }
  };
  pushAll(presetStops);
  if (merged.length < limit) pushAll(customStops);
  return merged;
};

/**
 * Wave 46: 客户端实时停止词截停兜底（兼容忽略 API stop 的推理模型与 >4 条停止词）。
 * 自动跳过 `<think>...</think>` / `<thinking>...</thinking>` / `<thought>...</thought>` 区域，避免误截思考过程。
 */
export const applyClientStopStrings = (
  text: string,
  stops: readonly string[] | undefined,
  options?: { skipThinkBlocks?: boolean },
): { text: string; matchedStop: string | null } => {
  if (typeof text !== 'string' || !text || !Array.isArray(stops) || stops.length === 0) {
    return { text: typeof text === 'string' ? text : '', matchedStop: null };
  }
  const activeStops = stops.filter((s) => typeof s === 'string' && s.length > 0).slice(0, MAX_CLIENT_STOP_STRINGS);
  if (activeStops.length === 0) return { text, matchedStop: null };

  const skipThink = options?.skipThinkBlocks !== false;
  const blockedRanges: Array<[number, number]> = [];
  if (skipThink) {
    const thinkOpenRe = /<(think|thinking|thought)\b[^>]*>/gi;
    let m: RegExpExecArray | null;
    while ((m = thinkOpenRe.exec(text)) !== null) {
      const tag = m[1].toLowerCase();
      const closeRe = new RegExp(`</${tag}>`, 'i');
      const rest = text.slice(m.index + m[0].length);
      const closeMatch = closeRe.exec(rest);
      if (closeMatch) {
        const end = m.index + m[0].length + closeMatch.index + closeMatch[0].length;
        blockedRanges.push([m.index, end]);
        thinkOpenRe.lastIndex = end;
      } else {
        // 未闭合的思考流式块：整段至末尾都不做停止词截停
        blockedRanges.push([m.index, text.length]);
        break;
      }
    }
  }

  const isInsideBlocked = (pos: number): boolean => (
    blockedRanges.some(([start, end]) => pos >= start && pos < end)
  );

  let earliestIdx = -1;
  let matchedStop: string | null = null;
  for (const stop of activeStops) {
    let searchFrom = 0;
    while (searchFrom < text.length) {
      const idx = text.indexOf(stop, searchFrom);
      if (idx < 0) break;
      if (!isInsideBlocked(idx)) {
        if (earliestIdx < 0 || idx < earliestIdx) {
          earliestIdx = idx;
          matchedStop = stop;
        }
        break;
      }
      searchFrom = idx + 1;
    }
  }

  if (earliestIdx < 0) return { text, matchedStop: null };
  return { text: text.slice(0, earliestIdx), matchedStop };
};


/** Filter a cumulative stream before consumers that cannot undo output (speech, in particular). */
export const applyStreamingClientStopStrings = (text: string, stops: readonly string[]): string => {
  const result = applyClientStopStrings(text, stops);
  if (result.matchedStop !== null) return result.text;
  let pending = 0;
  // Do not release the tail of a marker that spans two incoming chunks.
  for (const stop of stops.slice(0, MAX_CLIENT_STOP_STRINGS)) {
    for (let n = Math.min(stop.length - 1, text.length); n > pending; n--) {
      if (text.endsWith(stop.slice(0, n))) { pending = n; break; }
    }
  }
  return pending ? text.slice(0, -pending) : text;
};

/**
 * ST 1.19 `user_prompt_bias` + `show_user_prompt_bias`：将回复开头引导无缝拼接到模型输出首部（防重复叠加）。
 */
export const stitchUserPromptBias = (reply: string, bias: string, showBias = true): string => {
  const cleanBias = typeof bias === 'string' ? bias : '';
  if (!showBias || !cleanBias.trim()) return reply;
  const trimmedReply = reply.trimStart();
  const trimmedBias = cleanBias.trimStart();
  if (trimmedReply.startsWith(trimmedBias)) return reply;
  return `${cleanBias}${reply}`;
};

/** ST 1.19 `collapse_newlines`：将连续 3 个及以上换行折叠为双换行，去除无意义空行刷屏 */
export const applyCollapseNewlines = (text: string): string => (
  typeof text === 'string' ? transformOutsideMarkdownCode(text, (part) => part.replace(/\r\n/g, '\n').replace(/\n{3,}/g, '\n\n')) : ''
);

/**
 * ST 1.19 `auto_swipe` 检测：判断 AI 回复是否过短或命中拒答黑名单，返回命中原因（null 表示合格）。
 */
export const evaluateAutoSwipeTrigger = (
  replyText: string,
  config: Pick<TavernGenerationConfig, 'autoSwipeEnabled' | 'autoSwipeMinChars' | 'autoSwipeBlacklist'>,
): { triggered: boolean; reason: string } => {
  if (!config.autoSwipeEnabled) return { triggered: false, reason: '' };
  const clean = String(replyText || '').trim();
  const minChars = typeof config.autoSwipeMinChars === 'number' && config.autoSwipeMinChars > 0 ? config.autoSwipeMinChars : 0;
  if (minChars > 0 && clean.length < minChars) {
    return { triggered: true, reason: `回复仅 ${clean.length} 字（低于 ${minChars} 字阈值）` };
  }
  const blacklist = config.autoSwipeBlacklist && config.autoSwipeBlacklist.length > 0
    ? config.autoSwipeBlacklist
    : DEFAULT_AUTO_SWIPE_BLACKLIST;
  const lower = clean.toLowerCase();
  for (const phrase of blacklist) {
    const needle = phrase.trim().toLowerCase();
    if (needle && lower.includes(needle)) {
      return { triggered: true, reason: `命中拒答黑名单「${phrase.trim()}」` };
    }
  }
  return { triggered: false, reason: '' };
};

/**
 * ST 1.19 `wrap_in_quotes`：自动用中文双引号包裹普通台词；
 * 若已含引号、动作星号、心理括号、OOC 或斜杠命令则原样保持。
 */
export const applyWrapInQuotes = (text: string): string => {
  const trimmed = text.trim();
  if (!trimmed) return '';
  if (/^[/（(【[*“"「『]/.test(trimmed) || /[”"」』*]$/.test(trimmed)) return trimmed;
  return `“${trimmed}”`;
};

/**
 * ST 1.19 `input-md-formatting.js`：输入框 Markdown 快捷键（Ctrl+B / Ctrl+I / Ctrl+U / Ctrl+K / Ctrl+Shift+~）。
 * 纯函数实现，兼容 React 受控 textarea：
 * - 有选区时自动包裹或撤销已有的同符号包裹（尾随空格保持在格式符号之外）；
 * - 光标落在词中间时自动扩展至两侧空白边界再切换包裹；
 * - 无选区且不在词中时插入成对符号并将光标置于中间。
 */
export const toggleMarkdownSelection = (
  value: string,
  selectionStart: number,
  selectionEnd: number,
  marker: string,
): { value: string; selectionStart: number; selectionEnd: number } => {
  const src = String(value ?? '');
  const m = String(marker || '');
  const len = m.length;
  if (!len) return { value: src, selectionStart, selectionEnd };
  const start = Math.max(0, Math.min(src.length, Math.min(selectionStart, selectionEnd)));
  const end = Math.max(start, Math.min(src.length, Math.max(selectionStart, selectionEnd)));

  if (start !== end) {
    let selected = src.slice(start, end);
    const hasSurrounding =
      start >= len
      && end + len <= src.length
      && src.slice(start - len, start) === m
      && src.slice(end, end + len) === m;
    if (hasSurrounding) {
      const nextVal = src.slice(0, start - len) + selected + src.slice(end + len);
      return {
        value: nextVal,
        selectionStart: start - len,
        selectionEnd: end - len,
      };
    }
    if (selected.startsWith(m) && selected.endsWith(m) && selected.length >= len * 2) {
      const unwrapped = selected.slice(len, selected.length - len);
      const nextVal = src.slice(0, start) + unwrapped + src.slice(end);
      return {
        value: nextVal,
        selectionStart: start,
        selectionEnd: start + unwrapped.length,
      };
    }
    let trailingSpace = '';
    if (selected.endsWith(' ') && selected.trim().length > 0) {
      trailingSpace = ' ';
      selected = selected.slice(0, -1);
    }
    const nextVal = src.slice(0, start) + m + selected + m + trailingSpace + src.slice(end);
    return {
      value: nextVal,
      selectionStart: start + len,
      selectionEnd: start + len + selected.length,
    };
  }

  const beforeChar = start > 0 ? src[start - 1] : '';
  const afterChar = start < src.length ? src[start] : '';
  const inWord = beforeChar !== '' && afterChar !== '' && !/\s/.test(beforeChar) && !/\s/.test(afterChar);
  if (inWord) {
    let wordStart = start;
    let wordEnd = start;
    while (wordStart > 0 && !/\s/.test(src[wordStart - 1])) wordStart -= 1;
    while (wordEnd < src.length && !/\s/.test(src[wordEnd])) wordEnd += 1;
    const word = src.slice(wordStart, wordEnd);
    if (word.startsWith(m) && word.endsWith(m) && word.length >= len * 2) {
      const unwrapped = word.slice(len, word.length - len);
      const nextVal = src.slice(0, wordStart) + unwrapped + src.slice(wordEnd);
      const nextCursor = Math.max(wordStart, Math.min(wordStart + unwrapped.length, start - len));
      return { value: nextVal, selectionStart: nextCursor, selectionEnd: nextCursor };
    }
    const nextVal = src.slice(0, wordStart) + m + word + m + src.slice(wordEnd);
    const nextCursor = start + len;
    return { value: nextVal, selectionStart: nextCursor, selectionEnd: nextCursor };
  }

  const nextVal = src.slice(0, start) + m + m + src.slice(end);
  return {
    value: nextVal,
    selectionStart: start + len,
    selectionEnd: start + len,
  };
};

export const getContinuePostfixString = (postfix?: TavernContinuePostfix): string => {
  if (postfix === 'space') return ' ';
  if (postfix === 'newline') return '\n';
  if (postfix === 'double_newline') return '\n\n';
  return '';
};

/**
 * Wave 50: 生成发给 AI 的手机现实时间上下文块（仅当用户显式开启 `allowAiReadDeviceTime` 时调用）。
 */
export const isAiDeviceTimeAllowed = (): boolean => {
  try {
    if (typeof localStorage === 'undefined') return false;
    const raw = localStorage.getItem('ycy_tavern_generation_config');
    if (!raw) return false;
    const parsed = JSON.parse(raw) as { allowAiReadDeviceTime?: unknown } | null;
    return parsed?.allowAiReadDeviceTime === true;
  } catch {
    return false;
  }
};

export const buildDeviceTimePromptBlock = (now: Date = new Date()): string => {
  const safe = now instanceof Date && !isNaN(now.getTime()) ? now : new Date();
  const pad2 = (n: number) => (n < 10 ? `0${n}` : `${n}`);
  const weekdays = ['星期日', '星期一', '星期二', '星期三', '星期四', '星期五', '星期六'];
  const y = safe.getFullYear();
  const m = pad2(safe.getMonth() + 1);
  const d = pad2(safe.getDate());
  const hh = pad2(safe.getHours());
  const mm = pad2(safe.getMinutes());
  const wk = weekdays[safe.getDay()] || '星期日';
  const offsetMinutes = -safe.getTimezoneOffset();
  const sign = offsetMinutes >= 0 ? '+' : '-';
  const absMins = Math.abs(offsetMinutes);
  const offH = Math.floor(absMins / 60);
  const offM = absMins % 60;
  const tz = offM > 0 ? `UTC${sign}${offH}:${pad2(offM)}` : `UTC${sign}${offH}`;
  return `[现实设备时间] 当前手机本地时间：${y}-${m}-${d} ${wk} ${hh}:${mm}（${tz}）`;
};

export const applyTavernGenerationPreset = (
  value: unknown,
  presetId: Exclude<TavernGenerationPresetId, 'custom'>,
): TavernGenerationConfig => normalizeTavernGenerationConfig({
  ...normalizeTavernGenerationConfig(value),
  ...TAVERN_GENERATION_PRESETS[presetId],
  presetId,
});

export const isTavernPromptSectionEnabled = (value: unknown, section: TavernPromptSectionId): boolean => (
  normalizeTavernGenerationConfig(value).enabledPromptSections.includes(section)
);

export const assembleTavernPromptSections = (
  basePrompt: string,
  sections: Partial<Record<TavernPromptSectionId, string>>,
  value: unknown,
): string => {
  const config = normalizeTavernGenerationConfig(value);
  const enabled = new Set(config.enabledPromptSections);
  return [
    basePrompt.trim(),
    ...config.promptOrder
      .filter((section) => enabled.has(section))
      .map((section) => String(sections[section] || '').trim())
      .filter(Boolean),
  ].filter(Boolean).join('\n\n').slice(0, 80_000);
};
