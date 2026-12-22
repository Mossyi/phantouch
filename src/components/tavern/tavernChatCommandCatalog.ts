import type { TavernCommandPaletteAction } from './TavernStoryToolsModals';

export interface TavernCommandPaletteHandlers {
  openStoryChoices: () => void;
  openWorldClock: () => void;
  openPlotOracle: () => void;
  openDirectiveBar: () => void;
  openWritingAnalytics: () => void;
  openInventory: () => void;
  openClueBoard: () => void;
  openWordBan: () => void;
  openNarrativeStyle: () => void;
  openArcBeats: () => void;
  openLocationMap: () => void;
  openWardrobe: () => void;
  openSpeechStyle: () => void;
  openFactions: () => void;
  openStatusEffects: () => void;
  openInWorldMessages: () => void;
  openContractsLedger: () => void;
  openPsychProfile: () => void;
  openMilestones: () => void;
  openOutputBlueprint: () => void;
  openSwipeCompare: () => void;
  openTracker: () => void;
  openCharacterStats: () => void;
  openGroupRelations: () => void;
  openTimeline: () => void;
  openNovelReader: () => void;
  openDiceTray: () => void;
  openSlopInspector: () => void;
  openWorldbookRecommender: () => void;
  openQuickPersona: () => void;
  openChapterCollapse: () => void;
  openCharacterBio: () => void;
  openPhraseSnippets: () => void;
  openQuoteCard: () => void;
  showChatCost: () => void;
  showPerfTelemetry: () => void;
  openAuthorNote: () => void;
  openMemory: () => void;
  openBranchTree: () => void;
  openPromptInspector: () => void;
  openGlobalSearch: () => void;
  cmd_hotkeys: () => void;
}

export const buildTavernCommandPaletteActions = (
  h: TavernCommandPaletteHandlers,
  extraActions: TavernCommandPaletteAction[] = [],
): TavernCommandPaletteAction[] => [
  { id: 'cmd_choices', title: '🧭 互动剧情分支选项 (CYOA)', subtitle: '生成 4 条不同路线的行动建议与后果预判', keywords: 'choices 分支 选项 互动 路线', badge: '/choices', run: h.openStoryChoices },
  { id: 'cmd_clock', title: '⏳ 世界时钟与日程倒计时', subtitle: '公历/奇幻纪元时钟、自动时段与定时事件到期提醒 @D2 注入', keywords: 'clock 时钟 日历 时间 倒计时 天气 calendar', badge: '/clock', run: h.openWorldClock },
  { id: 'cmd_oracle', title: '🔮 Mythic 命运神谕与反转卡组', subtitle: '零 Token 跑团是非判定、混乱度突发事件与 4 题材灵感火花', keywords: 'oracle twist 神谕 反转 灵感 跑团 mythic', badge: '/oracle', run: h.openPlotOracle },
  { id: 'cmd_stage', title: '🎬 导演舞台指令栏 (OOC Cue)', subtitle: '装载一次性或常驻 @D0 幕后导演指令与 8 套节奏预设', keywords: 'stage ooc 导演 指令 幕后 节奏 反转', badge: '/stage', run: h.openDirectiveBar },
  { id: 'cmd_analytics', title: '📊 剧情创作统计复盘', subtitle: '查看对白率、玩家/AI 篇幅占比、高频意象词与 Markdown 复盘', keywords: 'analytics 统计 复盘 对白率 字数 意象 wrapped', badge: '/analytics', run: h.openWritingAnalytics },
  { id: 'cmd_inv', title: '🎒 随身行囊与装备货币管理', subtitle: '结构化背包物品、装备穿戴与多币种钱包 @D2 注入', keywords: 'inv bag inventory 背包 行囊 装备 道具 金币 货币', badge: '/inv', run: h.openInventory },
  { id: 'cmd_clues', title: '🕵️ 伏笔线索与信息差防读心白板', subtitle: '追踪未解伏笔与「角色未知密情」，杜绝 AI 全知读心穿帮', keywords: 'clues foreshadow 伏笔 线索 秘密 信息差 推理 防读心', badge: '/clues', run: h.openClueBoard },
  { id: 'cmd_banword', title: '🚫 全模型动态套话禁词护栏', subtitle: '4 套去油/翻译腔禁词包 + 自定义禁词替代与最新回复审计', keywords: 'banword 禁词 套话 去油 翻译腔 护栏 negative', badge: '/banword', run: h.openWordBan },
  { id: 'cmd_pov', title: '🎭 叙事视角与文风锁定契约', subtitle: '锁定第一/二/三人称视角、目标字数、文风预设与防越俎代庖', keywords: 'pov style 人称 视角 文风 字数 godmoding 锁定', badge: '/pov', run: h.openNarrativeStyle },
  { id: 'cmd_arc', title: '🎬 章节剧情节拍表导演 (Arc Beats)', subtitle: '三幕剧/悬疑/慢热/副本节拍表，按当前节拍精准控场防跳步', keywords: 'arc beats 节拍 弧线 三幕剧 导演 节奏 story mode', badge: '/arc', run: h.openArcBeats },
  { id: 'cmd_map', title: '🗺️ 世界空间地图与快速移动', subtitle: '维护当前场景、相邻出口连通拓扑与一键前往 @D2 注入', keywords: 'map travel 地图 地点 场景 移动 拓扑 房间', badge: '/map', run: h.openLocationMap },
  { id: 'cmd_wardrobe', title: '👗 结构化穿搭衣橱与状态', subtitle: '按槽位追踪套装穿搭与淋湿/凌乱等实时状态 @D2 注入', keywords: 'outfit wardrobe 衣橱 穿搭 衣服 套装 换装', badge: '/outfit', run: h.openWardrobe },
  { id: 'cmd_speech', title: '🗣️ 角色语言指纹与口癖锁', subtitle: '锚定自称、称呼、句式节奏与口癖，防长对话滑向通用 AI 腔', keywords: 'voice style speech 语言 指纹 口癖 语气 说话', badge: '/voice-style', run: h.openSpeechStyle },
  { id: 'cmd_factions', title: '🏛️ 世界势力声望与局势紧张度', subtitle: '追踪各大阵营 -100~+100 声望阶梯与世界警戒度 @D3 注入', keywords: 'factions reputation 势力 阵营 声望 紧张度 世界观', badge: '/factions', run: h.openFactions },
  { id: 'cmd_effects', title: '⚡ 限时状态 Buff/Debuff 回合倒计时', subtitle: '追踪轻伤/微醺/隐匿/警惕等临时状态并随回合自动消退 @D2 注入', keywords: 'effects buff debuff 状态 倒计时 伤势 异常', badge: '/effects', run: h.openStatusEffects },
  { id: 'cmd_sms', title: '📡 世界内通讯收件箱 (短信/密信/快讯)', subtitle: '投递外部来讯并按 @D2 注入上下文，触发角色即时反应', keywords: 'sms inbox 短信 密信 快讯 手机 来电 收件箱', badge: '/sms', run: h.openInWorldMessages },
  { id: 'cmd_oaths', title: '🤝 契约与誓约账本 (Oaths & Deals)', subtitle: '记录口头约定、交易契约与禁忌誓约及违约后果 @D3 注入', keywords: 'oaths vow 契约 誓约 约定 承诺 交易 违约', badge: '/oaths', run: h.openContractsLedger },
  { id: 'cmd_psyche', title: '🧠 角色心理侧写、雷区与软肋矩阵', subtitle: '锚定核心执念、恐惧、防御机制、情绪雷区与软肋 @D2 注入', keywords: 'psyche 心理 雷区 软肋 执念 恐惧 防御', badge: '/psyche', run: h.openPsychProfile },
  { id: 'cmd_milestone', title: '📸 核心共同记忆与名场面纪念册', subtitle: '定格剧情高光瞬间按 @D3 永久铭记，百楼后依旧呼应', keywords: 'milestone 名场面 纪念册 记忆 定格 回忆', badge: '/milestone', run: h.openMilestones },
  { id: 'cmd_blueprint', title: '🎛️ 每轮回复结构蓝图 (Output Blueprint)', subtitle: '一键切换纯小说/附隐藏心声/分镜体/悬念钩子/私密手记', keywords: 'blueprint 蓝图 结构 格式 心声 分镜 钩子 手记', badge: '/blueprint', run: h.openOutputBlueprint },
  { id: 'cmd_swipecmp', title: '⚖️ 候选回复 A/B 差异对比', subtitle: '并排与逐句 Diff 对比最新多候选楼层的版本差异并一键采纳', keywords: 'swipe compare diff 对比 候选 版本', badge: '/compare-swipes', run: h.openSwipeCompare },
  { id: 'cmd_tracker', title: '📍 场景状态追踪 (ST Tracker)', subtitle: '维护时间、地点、衣着、情绪与随身物品 @D 注入', keywords: 'tracker 状态 追踪 地点 衣着 道具', badge: '/tracker', run: h.openTracker },
  { id: 'cmd_stats', title: '📊 角色关系与 RPG 属性面板', subtitle: '信任度/亲密度/HP/SAN 进度条与历史回滚', keywords: 'stats 关系 亲密 信任 属性 rpg bettersimtracker', badge: '/stats', run: h.openCharacterStats },
  { id: 'cmd_relations', title: '🔗 人物关系网约束矩阵', subtitle: '维护多角色/NPC 两两立场与隐藏关系 @D3 注入', keywords: 'relations 关系网 群聊 立场 阵营', badge: '/relations', run: h.openGroupRelations },
  { id: 'cmd_timeline', title: '📜 剧情楼层时间轴', subtitle: '快速浏览、搜索与一键跳转任意历史楼层', keywords: 'timeline 时间轴 跳转 楼层 导航', badge: '/timeline', run: h.openTimeline },
  { id: 'cmd_novel', title: '📖 纯享沉浸小说阅读器', subtitle: '全屏无干扰连续小说视图，支持宣纸/护眼/深夜主题', keywords: 'novel 小说 阅读器 电子书 沉浸', badge: '/novel', run: h.openNovelReader },
  { id: 'cmd_dicetray', title: '🎲 可视化跑团骰盘 (D&D Dice)', subtitle: 'd4–d100、修正值、优势/劣势与大成功检定', keywords: 'dice 骰子 跑团 检定 trpg 优势 劣势', badge: '/dicetray', run: h.openDiceTray },
  { id: 'cmd_slop', title: '🛡️ AI 防套话与复读体检', subtitle: '扫描高频八股文与跨轮复读，一键生成防套话规则', keywords: 'slop 套话 复读 体检 八股文 repetition', badge: '/inrep', run: h.openSlopInspector },
  { id: 'cmd_wirec', title: '📖 AI 提炼世界书词条', subtitle: '从近期剧情自动归纳新人物/地点/伏笔写入世界书', keywords: 'worldbook lorebook 提炼 世界书 词条', badge: '/wi-recommend', run: h.openWorldbookRecommender },
  { id: 'cmd_persona', title: '🎭 快捷切人设 & 临时身份补丁', subtitle: '对话内切换绑定人设或叠加不污染主档的临时伪装', keywords: 'persona 人设 补丁 伪装 马甲', badge: '/persona-overlay', run: h.openQuickPersona },
  { id: 'cmd_collapse', title: '📦 分段剧情章回折叠压缩', subtitle: '浓缩指定区间为章回摘要并隐藏原文省 Token', keywords: 'collapse 折叠 章回 总结 省token qvink', badge: '/collapse-range', run: h.openChapterCollapse },
  { id: 'cmd_bio', title: '🪪 角色设定速查 & 导出 .md', subtitle: '聊天内速查角色描述/性格/场景并导出 Markdown 说明书', keywords: 'bio 角色 档案 速查 说明书 markdown', badge: '/bio', run: h.openCharacterBio },
  { id: 'cmd_snippets', title: '✍️ 高频 RP 动作短语收藏夹', subtitle: '一键将常用动作描写或 OOC 微调追加到输入框', keywords: 'snippet 短语 动作 收藏夹 模板', badge: '/snippet', run: h.openPhraseSnippets },
  { id: 'cmd_quote', title: '🖼️ 生成台词金句分享海报', subtitle: '将最新精彩对白排成 1080×1350 高清 PNG 卡片', keywords: 'quote 海报 金句 卡片 分享 截图', badge: '/quote-card', run: h.openQuoteCard },
  { id: 'cmd_cost', title: '💰 估算当前对话 API 花费', subtitle: '按模型单价与缓存命中折扣统计美元/人民币费用', keywords: 'cost 费用 账单 省钱 缓存 token', badge: '/cost', run: h.showChatCost },
  { id: 'cmd_perf', title: '⚡ 查看分模型性能遥测', subtitle: '查看平均耗时、吐字速度 (tok/s) 与缓存命中率', keywords: 'perf 性能 速度 延迟 遥测 tps', badge: '/perf', run: h.showPerfTelemetry },
  { id: 'cmd_an', title: '📝 编辑作者注释 (Author Note)', subtitle: '打开场景导演笔记与模板库', keywords: 'author note 作者注释 导演 笔记 模板', badge: '/an', run: h.openAuthorNote },
  { id: 'cmd_memory', title: '🧠 长期记忆与上下文预算', subtitle: '查看摘要、固定事实与单角色上下文上限', keywords: 'memory 记忆 上下文 摘要 budget', badge: '/summarize', run: h.openMemory },
  { id: 'cmd_branch', title: '🌿 故事分支树与差异对比', subtitle: '可视化切换故事分支、检查点与双分支 Diff', keywords: 'branch 分支树 检查点 diff 对比', badge: '/branch', run: h.openBranchTree },
  { id: 'cmd_inspector', title: '🔬 提示词透视与宏实验室', subtitle: '检查真实发给模型的 Prompt 结构与实时宏求值', keywords: 'inspector 提示词 透视 宏 prompt debug', badge: '/macros', run: h.openPromptInspector },
  { id: 'cmd_search', title: '🔎 跨角色全局聊天搜索', subtitle: '一键检索全部角色的历史剧情记录', keywords: 'search 全局 搜索 跨角色 查找', run: h.openGlobalSearch },
  { id: 'cmd_hotkeys', title: '⌨️ 键盘快捷键速查表', subtitle: '查看 Swipe 切换、重生成、续写与 Markdown 快捷键', keywords: 'hotkeys keyboard 快捷键 键盘 速查', badge: '/hotkeys', run: h.cmd_hotkeys },
  ...extraActions,
];

export interface TavernGalleryDeletePlanResult<TMsg> {
  nextMessages: TMsg[] | null;
  nextGalleryImages: string[] | null;
  removedCount: number;
  skippedReadonly: number;
}

export const computeTavernGalleryDeletionPlan = <
  TMsg extends { id: string; flashImage?: unknown; images?: string[]; imageCaptions?: string[] },
>(
  ids: readonly string[],
  galleryMediaItems: ReadonlyArray<{ id: string; url: string }>,
  currentMessages: readonly TMsg[],
  currentGalleryImages: readonly string[] | undefined,
): TavernGalleryDeletePlanResult<TMsg> => {
  const idSet = new Set(ids);
  if (idSet.size === 0) {
    return { nextMessages: null, nextGalleryImages: null, removedCount: 0, skippedReadonly: 0 };
  }
  const deletedMsgGen = new Set<string>();
  const deletedMsgUploadUrls = new Map<string, Set<string>>();
  const deletedGalleryUrls = new Set<string>();
  let skippedReadonly = 0;

  for (const item of galleryMediaItems) {
    if (!idSet.has(item.id)) continue;
    if (item.id.startsWith('gen_')) {
      deletedMsgGen.add(item.id.slice(4));
    } else if (item.id.startsWith('up_')) {
      const lastUnderscore = item.id.lastIndexOf('_');
      const msgId = lastUnderscore > 3 ? item.id.slice(3, lastUnderscore) : '';
      if (msgId) {
        const urls = deletedMsgUploadUrls.get(msgId) || new Set<string>();
        urls.add(item.url);
        deletedMsgUploadUrls.set(msgId, urls);
      }
    } else if (item.id.startsWith('gal_')) {
      deletedGalleryUrls.add(item.url);
    } else {
      skippedReadonly += 1;
    }
  }

  let removedCount = 0;
  let nextMessages: TMsg[] | null = null;
  if (deletedMsgGen.size > 0 || deletedMsgUploadUrls.size > 0) {
    const mapped = currentMessages.map((m) => {
      let changed = false;
      let nextMsg = m;
      if (deletedMsgGen.has(m.id) && m.flashImage) {
        const { flashImage: _removedFlash, ...rest } = nextMsg;
        nextMsg = rest as TMsg;
        changed = true;
        removedCount += 1;
      }
      const dropUrls = deletedMsgUploadUrls.get(m.id);
      if (dropUrls && Array.isArray(nextMsg.images) && nextMsg.images.length > 0) {
        const nextImages: string[] = [];
        const nextCaptions: string[] = [];
        nextMsg.images.forEach((imgUrl, idx) => {
          if (dropUrls.has(imgUrl)) {
            removedCount += 1;
            changed = true;
          } else {
            nextImages.push(imgUrl);
            if (nextMsg.imageCaptions && nextMsg.imageCaptions[idx] !== undefined) {
              nextCaptions.push(nextMsg.imageCaptions[idx]);
            }
          }
        });
        if (changed) {
          nextMsg = {
            ...nextMsg,
            images: nextImages.length > 0 ? nextImages : undefined,
            imageCaptions: nextCaptions.length > 0 ? nextCaptions : undefined,
          };
        }
      }
      return changed ? nextMsg : m;
    });
    if (removedCount > 0) nextMessages = mapped;
  }

  let nextGalleryImages: string[] | null = null;
  if (deletedGalleryUrls.size > 0 && Array.isArray(currentGalleryImages)) {
    const filtered = currentGalleryImages.filter((u) => !deletedGalleryUrls.has(u));
    removedCount += currentGalleryImages.length - filtered.length;
    nextGalleryImages = filtered;
  }

  return { nextMessages, nextGalleryImages, removedCount, skippedReadonly };
};
