import {
  loadGlobalTavernVariables,
  mergeTavernVariables,
  saveGlobalTavernVariables,
  type TavernVariableMap,
} from './tavernVariables';
import { estimateTavernTokenCount } from './tavernMemory';
import { parseShockSlashInvocation } from './tavernShockTagBridge';
import { evaluateTavernDiceRoll, type TavernDiceRollResult } from './tavernDice';
import { expandTavernMacros } from './tavernMacros';
import { hasNestedQuantifierRisk } from './tavernRegexScripts';
import {
  KNOWN_STSCRIPT_COMMANDS,
  consumeEphemeralTavernPromptInjections,
  flushTavernPromptInjections,
  getTavernPromptInjections,
  isTavernSlashScript,
  setTavernPromptInjection,
  splitStScriptPipeline,
  splitStScriptPipelineDetailed,
  type TavernPromptInjection,
} from './tavernSlashRuntimeLite';

export {
  evaluateTavernDiceRoll,
  type TavernDiceRollResult,
  consumeEphemeralTavernPromptInjections,
  flushTavernPromptInjections,
  getTavernPromptInjections,
  isTavernSlashScript,
  setTavernPromptInjection,
  splitStScriptPipeline,
  type TavernPromptInjection,
};

export type ParsedTavernSlashCommand =
  | { type: 'roll'; expression: string }
  | { type: 'setvar'; key: string; value: string }
  | { type: 'getvar'; key: string }
  | { type: 'delvar'; key: string }
  | { type: 'sys'; text: string }
  | { type: 'send'; text: string }
  | { type: 'impersonate'; guidance: string }
  | { type: 'continue' }
  | { type: 'hide'; count: number }
  | { type: 'unhide'; count: number }
  | { type: 'help' };

export const TAVERN_SLASH_COMMANDS_HELP = [
  '支持斜杠命令与 STscript 管道（用 `|` 串联，`{{pipe}}` 传递上一步结果）：',
  '/roll 1d20+3 — 掷骰（单条发送至对话；管道中向 {{pipe}} 输出点数）',
  '/if {{pipe}} >= 12 {: /incvar favor 1 | /send 判定成功({{pipe}}) :} else {: /send 判定失败({{pipe}}) :}',
  '/inject id=rule position=chat depth=0 ephemeral=false 文本 — 动态往 Prompt 深度注入临时规则（/flushinject 清理）',
  '/let 临时键=值 / /setvar 键=值 / /getvar 键 / /incvar 键 [增量] / /decvar 键 [减量] / /delvar 键 / /flushvar',
  '/setglobalvar 键=值 / /getglobalvar 键 / /incglobalvar 键 / /flushglobalvar — 跨角色全局变量',
  '/add / /sub / /mul / /div / /max / /min / /rand — 数值运算与随机抽取',
  '/pass 文本 / /echo 提示 / /gen 静默生成提示词 — 管道数据与静默模型生成',
  '/impersonate [方向] / /continue / /sys 旁白 / /send 文本 / /hide [N] / /unhide [N] / /cut <楼层> / /del [N]',
].join('\n');

export interface TavernSlashCommandCatalogItem {
  name: string;
  usage: string;
  description: string;
  insertText: string;
  category: 'chat' | 'prompt' | 'vars' | 'script';
}

export const TAVERN_SLASH_COMMAND_CATALOG: TavernSlashCommandCatalogItem[] = [
  { name: 'send', usage: '/send 文本', description: '以玩家身份发送消息并触发回复', insertText: '/send ', category: 'chat' },
  { name: 'impersonate', usage: '/impersonate [方向]', description: 'AI 代我回复（按人设生成玩家发言）', insertText: '/impersonate ', category: 'chat' },
  { name: 'continue', usage: '/continue', description: '无缝续写最后一条 AI 消息', insertText: '/continue', category: 'chat' },
  { name: 'sys', usage: '/sys 旁白内容', description: '插入一条仅本地展示的旁白/系统记录', insertText: '/sys ', category: 'chat' },
  { name: 'hide', usage: '/hide [N | 起始-结束]', description: '对 AI 隐藏最近 N 条或楼层区间（如 /hide 0-20）', insertText: '/hide 0-10', category: 'chat' },
  { name: 'unhide', usage: '/unhide [N | 起始-结束]', description: '取消隐藏最近 N 条或楼层区间（如 /unhide 0-20）', insertText: '/unhide 0-10', category: 'chat' },
  { name: 'cut', usage: '/cut <楼层号>', description: '删除指定楼层及之后的全部消息（0 起）', insertText: '/cut ', category: 'chat' },
  { name: 'del', usage: '/del [N]', description: '删除末尾 N 条消息（默认 1）', insertText: '/del 1', category: 'chat' },
  { name: 'delname', usage: '/delname <角色名|user>', description: 'ST 1.19 按发言人名称批量清理对应消息（自动备份）', insertText: '/delname ', category: 'chat' },
  { name: 'delswipe', usage: '/delswipe', description: 'ST 1.19 删除最后一条 AI 消息当前展示的候选回复（保留至少 1 条）', insertText: '/delswipe', category: 'chat' },
  { name: 'checkpoint', usage: '/checkpoint [检查点名称]', description: 'ST 1.19 在当前位置创建检查点快照（不跳出当前对话）', insertText: '/checkpoint ', category: 'chat' },
  { name: 'backtomain', usage: '/backtomain', description: 'ST 1.19 从分支/检查点一键返回父级主线对话', insertText: '/backtomain', category: 'chat' },
  { name: 'bg', usage: '/bg [图片URL或 clear]', description: 'ST 1.19 锁定或清除当前角色的专属聊天背景图', insertText: '/bg ', category: 'chat' },
  { name: 'jump', usage: '/jump <楼层号|top|bottom>', description: 'ST 1.19 长对话快速定位跳转到指定楼层（#1 起）', insertText: '/jump ', category: 'chat' },
  { name: 'buttons', usage: '/buttons labels=["选项A","选项B"] 提示词', description: 'ST 1.19 弹出交互式按钮选择框并将所选文本输出到管道 {{pipe}}', insertText: '/buttons labels=["继续探索","原地观察"] 请选择行动', category: 'script' },
  { name: 'input', usage: '/input [default=默认值] 提示词', description: 'ST 1.19 弹出交互式文本输入框并将输入内容输出到管道 {{pipe}}', insertText: '/input 请输入内容', category: 'script' },
  { name: 'fuzzy', usage: '/fuzzy list=["词1","词2"] 查询词', description: 'ST 1.19 在候选列表中模糊匹配最接近项并输出到管道 {{pipe}}', insertText: '/fuzzy list=["选项A","选项B"] ', category: 'script' },
  { name: 'reroll-pick', usage: '/reroll-pick [新种子]', description: 'ST 1.16+ 刷新当前会话 {{pick::...}} 确定性伪随机种子并送入管道 {{pipe}}', insertText: '/reroll-pick', category: 'script' },
  { name: 'while', usage: '/while 条件 {: 循环体 :}', description: 'ST 1.18 条件循环执行子脚本（上限 20 次，支持 /break 提前退出）', insertText: '/while {{getvar::hp}} > 0 {: /decvar hp 1 :}', category: 'script' },
  { name: 'break', usage: '/break [返回值]', description: 'ST 1.18 提前跳出当前 /while 或 /times 循环并可选写入 {{pipe}}', insertText: '/break ', category: 'script' },
  { name: 'message-role', usage: '/message-role [id=-1] user|assistant|system', description: 'ST 1.15 修改指定楼层（默认最新楼）的消息角色归属', insertText: '/message-role assistant', category: 'chat' },
  { name: 'message-name', usage: '/message-name [id=-1] 新发言人名', description: 'ST 1.15 修改指定楼层（默认最新楼）的消息发言人显示名', insertText: '/message-name ', category: 'chat' },
  { name: 'addswipe', usage: '/addswipe 候选回复文本', description: 'ST 1.19 为最后一条 AI 回复追加一条新候选 (Swipe)', insertText: '/addswipe ', category: 'chat' },
  { name: 'getmessage', usage: '/getmessage [id=-1]', description: 'ST 1.19 读取指定楼层正文并送入管道 {{pipe}}', insertText: '/getmessage -1', category: 'script' },
  { name: 'mes-edit', usage: '/mes-edit [id=-1] 新正文', description: 'ST 1.19 原地修改指定楼层的消息正文内容', insertText: '/mes-edit ', category: 'chat' },
  { name: 'costume', usage: '/costume [换装名 | default]', description: 'ST 1.19 切换当前角色的立绘服装套系 (Costume)', insertText: '/costume ', category: 'chat' },
  { name: 'expression-set', usage: '/expression-set <情绪名>', description: 'ST 1.19 手动切换当前角色展示的表情差分立绘', insertText: '/expression-set blush', category: 'chat' },
  { name: 'show-gallery', usage: '/show-gallery', description: 'ST 1.19 打开当前角色的跨会话相册画廊', insertText: '/show-gallery', category: 'chat' },
  { name: 'translate', usage: '/translate [文本]', description: 'ST 1.19 翻译指定文本或 {{pipe}} 并将译文送入管道', insertText: '/translate ', category: 'script' },
  { name: 'inject', usage: '/inject id=标签 position=chat depth=0 内容', description: 'ST 1.19 动态注入临时提示词（支持 ephemeral=true）', insertText: '/inject id=note position=chat depth=0 ', category: 'prompt' },
  { name: 'flushinject', usage: '/flushinject [id]', description: '清除指定或全部 /inject 临时注入', insertText: '/flushinject ', category: 'prompt' },
  { name: 'listinjects', usage: '/listinjects', description: '查看当前会话生效的 /inject 注入列表', insertText: '/listinjects', category: 'prompt' },
  { name: 'bias', usage: '/bias [开头引导文本]', description: '设置或清空全局回复开头引导 (user_prompt_bias)', insertText: '/bias ', category: 'prompt' },
  { name: 'note', usage: '/note [便签文本]', description: '查看或写入当前角色的剧情便签本 (Notepad)', insertText: '/note ', category: 'prompt' },
  { name: 'an', usage: '/an [作者注释文本]', description: '查看或实时更新当前角色的作者注释 (Author Note)', insertText: '/an ', category: 'prompt' },
  { name: 'note-interval', usage: '/note-interval <间隔轮数 1..20>', description: 'ST 1.19.1 设置作者注释的间隔注入频率（每 N 轮注入一次）', insertText: '/note-interval 3', category: 'prompt' },
  { name: 'wi-get-timed-effect', usage: '/wi-get-timed-effect effect=sticky|cooldown|delay <词条名或ID>', description: 'ST 1.19.1 查询世界书词条当前剩余的粘性/冷却/延迟回合数', insertText: '/wi-get-timed-effect effect=cooldown ', category: 'prompt' },
  { name: 'wi-set-timed-effect', usage: '/wi-set-timed-effect effect=sticky|cooldown turns=N <词条名或ID>', description: 'ST 1.19.1 手动设置或清零世界书词条的粘性/冷却回合数', insertText: '/wi-set-timed-effect effect=cooldown turns=0 ', category: 'prompt' },
  { name: 'wi-list-entries', usage: '/wi-list-entries [book=世界书名] [format=text|json]', description: 'ST 1.17+ 列出指定或当前世界书全部词条并输出到 {{pipe}}', insertText: '/wi-list-entries ', category: 'prompt' },
  { name: 'wi-get-entry', usage: '/wi-get-entry [book=世界书名] <词条名或关键词>', description: 'ST 1.17+ 读取世界书词条正文并送入 {{pipe}}', insertText: '/wi-get-entry ', category: 'prompt' },
  { name: 'wi-set-entry', usage: '/wi-set-entry [book=世界书名] [field=content|enabled|constant|key|order] key=<词条名> <新值>', description: 'ST 1.17+ 动态改写世界书词条内容、开关、常驻、关键词或顺序', insertText: '/wi-set-entry field=content key= ', category: 'prompt' },
  { name: 'wi-create-entry', usage: '/wi-create-entry [book=世界书名] key=<关键词> [name=标题] <正文>', description: 'ST 1.17+ 剧情中途即时向世界书写入新词条', insertText: '/wi-create-entry key= ', category: 'prompt' },
  { name: 'wi-delete-entry', usage: '/wi-delete-entry [book=世界书名] <词条名或ID>', description: 'ST 1.17+ 按名称或 ID 删除世界书中的指定词条', insertText: '/wi-delete-entry ', category: 'prompt' },
  { name: 'persona-list', usage: '/persona-list [format=text|json]', description: 'ST 1.17+ 列出全部玩家马甲人设清单并送入 {{pipe}}', insertText: '/persona-list', category: 'prompt' },
  { name: 'char-find', usage: '/char-find [format=text|json] <名称或标签关键词>', description: 'ST 1.17+ 模糊检索角色库中的角色卡并送入 {{pipe}}', insertText: '/char-find ', category: 'chat' },
  { name: 'bg-list', usage: '/bg-list [format=text|json]', description: 'ST 1.17+ 列出已收藏的场景壁纸与虚拟文件夹清单', insertText: '/bg-list', category: 'chat' },
  { name: 'bg-lock', usage: '/bg-lock', description: 'ST 背景锁：锁定当前角色的专属聊天背景图，防止误换或随机轮换', insertText: '/bg-lock', category: 'chat' },
  { name: 'bg-unlock', usage: '/bg-unlock', description: 'ST 背景锁：解除当前角色的聊天背景锁定', insertText: '/bg-unlock', category: 'chat' },
  { name: 'sd', usage: '/sd [you|face|me|scene|last|raw] [额外画面提示]', description: 'ST extensions/sd 快捷语境生图（自动按主语/场景补全画面提示）', insertText: '/sd scene ', category: 'chat' },
  { name: 'reasoning-collapse', usage: '/reasoning-collapse', description: 'ST 1.17+ 一键折叠当前聊天中全部 AI 思维链块', insertText: '/reasoning-collapse', category: 'chat' },
  { name: 'reasoning-expand', usage: '/reasoning-expand', description: 'ST 1.17+ 一键展开当前聊天中全部 AI 思维链块', insertText: '/reasoning-expand', category: 'chat' },
  { name: 'hide-all', usage: '/hide-all', description: 'ST 聊天控制：一键将当前历史全部消息标记为隐藏（不发送给 AI）', insertText: '/hide-all', category: 'chat' },
  { name: 'unhide-all', usage: '/unhide-all', description: 'ST 聊天控制：一键取消当前历史全部消息的隐藏状态', insertText: '/unhide-all', category: 'chat' },
  { name: 'persona-create', usage: '/persona-create name=<名称> <人设描述>', description: 'ST 1.15+ 创建一条新的玩家马甲人设并立即可用', insertText: '/persona-create name= ', category: 'prompt' },
  { name: 'persona-update', usage: '/persona-update name=<名称> <新描述>', description: 'ST 1.15+ 更新指定玩家马甲人设的描述', insertText: '/persona-update name= ', category: 'prompt' },
  { name: 'persona-delete', usage: '/persona-delete <名称>', description: 'ST 1.15+ 删除指定名称的玩家马甲人设', insertText: '/persona-delete ', category: 'prompt' },
  { name: 'persona-lock', usage: '/persona-lock [on|off|toggle]', description: 'ST 1.15+ 锁定或解除当前会话的专属玩家马甲绑定', insertText: '/persona-lock toggle', category: 'prompt' },
  { name: 'length', usage: '/length [off|short|medium|long]', description: '切换 AI 回复篇幅目标（短句快聊 / 标准中篇 / 细腻长文）', insertText: '/length short', category: 'prompt' },
  { name: 'example-override', usage: '/example-override [mode=append|replace|disable|clear] [示例文本]', description: 'ST 1.14+ 设置或清除当前会话专属示例对话覆写（零污染全局角色卡）', insertText: '/example-override mode=append ', category: 'prompt' },
  { name: 'qr-list', usage: '/qr-list [set=集合名]', description: 'STscript 列出当前可见的快捷回复按钮清单并输出到 {{pipe}}', insertText: '/qr-list', category: 'script' },
  { name: 'qr-update', usage: '/qr-update [set=集合名] label=<按钮名> <新脚本>', description: 'STscript 按名称更新已有快捷回复按钮的脚本正文', insertText: '/qr-update label= ', category: 'script' },
  { name: 'qr-delete', usage: '/qr-delete [set=集合名] <按钮名>', description: 'STscript 删除指定名称的快捷回复按钮', insertText: '/qr-delete ', category: 'script' },
  { name: 'member-disable', usage: '/member-disable <角色名>', description: 'ST 群聊脚本：临时静音指定群成员使其本轮不参与自动发言', insertText: '/member-disable ', category: 'chat' },
  { name: 'member-enable', usage: '/member-enable <角色名>', description: 'ST 群聊脚本：解除指定群成员的静音状态', insertText: '/member-enable ', category: 'chat' },
  { name: 'member-trigger', usage: '/member-trigger <角色名>', description: 'ST 群聊脚本：点名指定群成员立即回复一轮', insertText: '/member-trigger ', category: 'chat' },
  { name: 'note-depth', usage: '/note-depth <0..20>', description: 'ST 作者注释脚本：动态设置作者注释 @D 注入深度', insertText: '/note-depth 4', category: 'prompt' },
  { name: 'note-pos', usage: '/note-pos <in_chat|before_scenario|after_scenario>', description: 'ST 作者注释脚本：切换作者注释注入位置', insertText: '/note-pos in_chat', category: 'prompt' },
  { name: 'getchatname', usage: '/getchatname', description: 'ST 聊天脚本：读取当前活跃存档/分支标题到 {{pipe}}', insertText: '/getchatname', category: 'chat' },
  { name: 'renamechat', usage: '/renamechat <新标题>', description: 'ST 聊天脚本：重命名当前活跃存档或新建命名存档', insertText: '/renamechat ', category: 'chat' },
  { name: 'branch', usage: '/branch [分支名]', description: '从当前进度一键分叉并切换至新故事分支', insertText: '/branch ', category: 'chat' },
  { name: 'chapter', usage: '/chapter [章节标题]', description: '在当前最新消息上标记剧情章节分割线（不填标题则列出章节目录）', insertText: '/chapter 第一章 ', category: 'chat' },
  { name: 'summarize', usage: '/summarize', description: '立即触发 AI 更新当前分支长期记忆摘要', insertText: '/summarize', category: 'prompt' },
  { name: 'preset', usage: '/preset [名称关键词]', description: '查看或按名称切换破甲/编排预设', insertText: '/preset ', category: 'prompt' },
  { name: 'profile', usage: '/profile [名称关键词]', description: '查看或一键切换 API 连接方案（自动联动预设）', insertText: '/profile ', category: 'prompt' },
  { name: 'context', usage: '/context [32k|64k|128k|256k|512k|1m|reset]', description: '查看或单独调整当前角色的上下文上限', insertText: '/context ', category: 'prompt' },
  { name: 'persona', usage: '/persona [名称关键词 | unlock]', description: '查看、锁定或解锁当前对话的玩家人设', insertText: '/persona ', category: 'prompt' },
  { name: 'world', usage: '/world [世界书名称]', description: '查看或快速启停共享世界书', insertText: '/world ', category: 'prompt' },
  { name: 'togroup', usage: '/togroup [角色名1,角色名2]', description: 'ST 1.19 单聊一键升级为多人剧场（完整保留历史）', insertText: '/togroup ', category: 'chat' },
  { name: 'ask', usage: '/ask <角色名> [提示]', description: 'ST 1.19 临时召唤角色库中任意角色客串发言一轮', insertText: '/ask ', category: 'chat' },
  { name: 'sendas', usage: '/sendas name="角色名" 文本', description: 'ST 1.19 以任意指定角色/旁白身份插入一条消息（不触发 AI）', insertText: '/sendas name="" ', category: 'chat' },
  { name: 'comment', usage: '/comment 批注内容', description: 'ST 1.19 插入一条仅本地可见、对 AI 隐藏的戏外批注', insertText: '/comment ', category: 'chat' },
  { name: 'go', usage: '/go <角色名>', description: 'ST 1.19 聊天内一键切换到角色库中的另一位角色', insertText: '/go ', category: 'chat' },
  { name: 'regen', usage: '/regen', description: 'ST 1.19 快捷重生成最后一条 AI 回复', insertText: '/regen', category: 'chat' },
  { name: 'bubble', usage: '/bubble', description: 'ST 1.19 切换聊天为气泡排版模式', insertText: '/bubble', category: 'chat' },
  { name: 'flat', usage: '/flat', description: 'ST 1.19 切换聊天为小说文档阅读模式', insertText: '/flat', category: 'chat' },
  { name: 'temp', usage: '/temp [0..2]', description: '查看或实时调整生成温度 (Temperature)', insertText: '/temp 0.9', category: 'prompt' },
  { name: 'maxtokens', usage: '/maxtokens [128..8192]', description: '查看或实时调整最大输出 Token', insertText: '/maxtokens 3000', category: 'prompt' },
  { name: 'topp', usage: '/topp [0.05..1]', description: '查看或实时调整 Top-P 采样阈值', insertText: '/topp 0.92', category: 'prompt' },
  { name: 'count', usage: '/count [文本]', description: '统计当前对话（或给定文本）的估算 Token 数并输出到管道', insertText: '/count', category: 'script' },
  { name: 'copy', usage: '/copy [文本]', description: '复制指定文本、管道值或最后一条 AI 回复到剪贴板', insertText: '/copy', category: 'chat' },
  { name: 'swipe', usage: '/swipe [序号 | left | right]', description: '切换最后一条 AI 消息的候选回复（支持 1 起序号或左右）', insertText: '/swipe right', category: 'chat' },
  { name: 'trimtokens', usage: '/trimtokens <上限> [文本]', description: '将文本或 {{pipe}} 按 Token 预算截断到指定上限以内', insertText: '/trimtokens 200 ', category: 'script' },
  { name: 'renamebranch', usage: '/renamebranch <新名称>', description: '重命名当前故事分支标题', insertText: '/renamebranch ', category: 'chat' },
  { name: 'listvar', usage: '/listvar', description: '列出当前会话局部变量与跨角色全局变量', insertText: '/listvar', category: 'vars' },
  { name: 'roll', usage: '/roll 1d20+3', description: '桌面 RPG 掷骰判定', insertText: '/roll 1d20', category: 'script' },
  { name: 'gen', usage: '/gen 提示词', description: '静默调用模型生成结果到 {{pipe}}', insertText: '/gen ', category: 'script' },
  { name: 'setvar', usage: '/setvar 键=值', description: '设置当前角色卡局部变量', insertText: '/setvar ', category: 'vars' },
  { name: 'getvar', usage: '/getvar 键', description: '读取当前角色卡局部变量', insertText: '/getvar ', category: 'vars' },
  { name: 'incvar', usage: '/incvar 键 [增量]', description: '局部变量自增', insertText: '/incvar ', category: 'vars' },
  { name: 'decvar', usage: '/decvar 键 [减量]', description: '局部变量自减', insertText: '/decvar ', category: 'vars' },
  { name: 'setglobalvar', usage: '/setglobalvar 键=值', description: '设置跨角色持久化全局变量', insertText: '/setglobalvar ', category: 'vars' },
  { name: 'getglobalvar', usage: '/getglobalvar 键', description: '读取跨角色持久化全局变量', insertText: '/getglobalvar ', category: 'vars' },
  { name: 'echo', usage: '/echo 提示内容', description: '弹出一条提示消息', insertText: '/echo ', category: 'script' },
  { name: 'ems', usage: '/ems [A|B|AB] <强度0-200> [秒数1-60]', description: '联动控制电击通道强度（自动限时归零）', insertText: '/ems AB 20 5', category: 'script' },
  { name: 'wave', usage: '/wave [A|B|AB] <波形名> [秒数1-60]', description: '联动发送电击预设波形（如 breathe / tide / electric_sting）', insertText: '/wave AB breathe 6', category: 'script' },
  { name: 'toy', usage: '/toy a=10 b=6 | pattern=gentle | turbo=5 | edge=3', description: '联动控制玩具马达、波形、暴走或边缘控射', insertText: '/toy pattern=gentle duration=20', category: 'script' },
  { name: 'enema', usage: '/enema fill|drain|pattern [秒数或流程名]', description: '联动控制智能灌肠机注水、排空或预设流程', insertText: '/enema fill 8', category: 'script' },
  { name: 'shock-stop', usage: '/shock-stop', description: '立即清零并停止全部真实硬件输出（安全急停）', insertText: '/shock-stop', category: 'script' },
  { name: 'shock-status', usage: '/shock-status', description: '查询当前硬件蓝牙连接与实时输出状态并写入 {{pipe}}', insertText: '/shock-status', category: 'script' },
  { name: 'imagine', usage: '/imagine [you|face|bg|me|last|自由词]', description: 'ST 1.19 多模式伴聊画图（全身照/特写自拍/背景壁纸/自由扩写）', insertText: '/imagine last', category: 'chat' },
  { name: 'db-list', usage: '/db-list [all|global|character|chat]', description: '列出 Data Bank 知识库文档（可按作用域筛选）并写入 {{pipe}}', insertText: '/db-list', category: 'prompt' },
  { name: 'db-get', usage: '/db-get <标题或ID>', description: '读取指定 Data Bank 文档全文并写入 {{pipe}}', insertText: '/db-get ', category: 'prompt' },
  { name: 'db-add', usage: '/db-add [scope=chat|character|global] [name=标题] <内容>', description: '向 Data Bank 写入/更新一条知识库附件', insertText: '/db-add scope=chat name=剧情笔记 ', category: 'prompt' },
  { name: 'db-update', usage: '/db-update [append=true] name=标题 <新内容>', description: '按标题原地更新或追加已有 Data Bank 文档', insertText: '/db-update name=剧情笔记 ', category: 'prompt' },
  { name: 'db-enable', usage: '/db-enable <标题或ID>', description: '启用指定 Data Bank 文档参与检索', insertText: '/db-enable ', category: 'prompt' },
  { name: 'db-disable', usage: '/db-disable <标题或ID>', description: '暂停指定 Data Bank 文档参与检索', insertText: '/db-disable ', category: 'prompt' },
  { name: 'db-del', usage: '/db-del <标题或ID>', description: '删除指定的 Data Bank 文档', insertText: '/db-del ', category: 'prompt' },
  { name: 'delay', usage: '/delay <毫秒0-15000>', description: 'ST 1.19 脚本节拍延迟（适用于多步剧情或硬件节奏编排）', insertText: '/delay 1000', category: 'script' },
  { name: 'beep', usage: '/beep', description: 'ST 1.19 播放轻量提示音并触发手机轻微触感', insertText: '/beep', category: 'script' },
  { name: 'abort', usage: '/abort [原因]', description: 'ST 1.19 立即中止当前 STscript 后续管道执行', insertText: '/abort ', category: 'script' },
  { name: 'add', usage: '/add <数A> [数B]', description: 'ST 1.19 管道加法（单参数时自动与 {{pipe}} 相加）', insertText: '/add 10', category: 'script' },
  { name: 'sub', usage: '/sub <数A> [数B]', description: 'ST 1.19 管道减法（单参数时为 {{pipe}} - 数A）', insertText: '/sub 5', category: 'script' },
  { name: 'mul', usage: '/mul <数A> [数B]', description: 'ST 1.19 管道乘法（单参数时为 {{pipe}} * 数A）', insertText: '/mul 2', category: 'script' },
  { name: 'div', usage: '/div <数A> [数B]', description: 'ST 1.19 管道除法（除数为 0 时安全返回 0）', insertText: '/div 2', category: 'script' },
  { name: 'char-get', usage: '/char-get [name|description|personality|scenario|first_mes|notes|version]', description: 'ST 1.19 读取当前角色卡指定设定字段写入 {{pipe}}', insertText: '/char-get name', category: 'chat' },
  { name: 'clipboard-set', usage: '/clipboard-set [文本]', description: 'ST 1.19 将参数或 {{pipe}} 写入系统剪贴板', insertText: '/clipboard-set ', category: 'script' },
  { name: 'branch-create', usage: '/branch-create [分支名]', description: 'ST 1.19 在当前楼层创建一个新剧情分支', insertText: '/branch-create ', category: 'chat' },
  { name: 'checkpoint-list', usage: '/checkpoint-list', description: 'ST 1.19 列出当前会话检查点与分支摘要写入 {{pipe}}', insertText: '/checkpoint-list', category: 'chat' },
  { name: 'checkpoint-create', usage: '/checkpoint-create [名称]', description: 'ST 原生静默存档点：留在当前楼层不动，拍下命名里程碑', insertText: '/checkpoint-create ', category: 'chat' },
  { name: 'checkpoint-go', usage: '/checkpoint-go <名称或序号>', description: '按名称或序号跳转到已保存的静默存档点', insertText: '/checkpoint-go 1', category: 'chat' },
  { name: 'guided', usage: '/guided [mode=send|swipe|continue|impersonate] <本轮引导词>', description: '单轮一次性导演引导（仅下一次生成生效，消费后自动清除）', insertText: '/guided ', category: 'prompt' },
  { name: 'swipe-go', usage: '/swipe-go <序号1..N>', description: 'ST 1.17 直接跳转到最新 AI 回复的第 N 条候选（1-based）', insertText: '/swipe-go 1', category: 'chat' },
  { name: 'swipe-del', usage: '/swipe-del', description: 'ST 1.17 删除最新 AI 回复当前选中的候选 Swipe', insertText: '/swipe-del', category: 'chat' },
  { name: 'reasoning-get', usage: '/reasoning-get', description: 'ST 1.17 读取最新 AI 回复的思维链写入 {{pipe}}', insertText: '/reasoning-get', category: 'chat' },
  { name: 'reasoning-set', usage: '/reasoning-set <思维链文本>', description: 'ST 1.17 改写最新 AI 回复的思维链内容', insertText: '/reasoning-set ', category: 'chat' },
  { name: 'char-set', usage: '/char-set <notes|scenario|personality|description|system> <新内容>', description: 'ST 1.17 动态更新当前角色卡指定设定字段（自动留存版本快照）', insertText: '/char-set notes ', category: 'chat' },
  { name: 'bg-folder', usage: '/bg-folder <文件夹名>', description: 'ST 1.17 从指定壁纸虚拟文件夹随机切换一张场景背景', insertText: '/bg-folder ', category: 'chat' },
  { name: 'sysprompt-override', usage: '/sysprompt-override [mode=replace|append] <文本|clear>', description: 'ST 1.14 设置或清空当前会话独立的系统提示词覆盖', insertText: '/sysprompt-override ', category: 'prompt' },
  { name: 'desc-switch', usage: '/desc-switch <阶段快照名或序号>', description: 'ST AlternateDescriptions：1 秒切换同角色多阶段备选人设快照', insertText: '/desc-switch ', category: 'chat' },
  { name: 'bgm', usage: '/bgm <雨夜|雷暴|壁炉|海边|心跳|咖啡馆|夏夜虫鸣|地牢回响|off>', description: 'ST Dynamic Audio：切换内置 8 场景程序化氛围音景或关闭', insertText: '/bgm ', category: 'chat' },
  { name: 'arena', usage: '/arena [测试台词]', description: '打开多模型双通道 A/B 擂台对比，并发测试两家模型文笔', insertText: '/arena ', category: 'chat' },
  { name: 'transfer', usage: '/transfer', description: '打开跨角色无损转档弹窗，将当前剧情复制到另一张角色卡', insertText: '/transfer', category: 'chat' },
  { name: 'sort', usage: '/sort [order=asc|desc] [numeric=true] [列表]', description: 'STscript 数组/列表排序（支持 JSON 数组或逗号列表，输出 JSON 数组到 {{pipe}}）', insertText: '/sort order=asc ', category: 'script' },
  { name: 'unique', usage: '/unique [列表]', description: 'STscript 数组/列表保序去重（输出 JSON 数组到 {{pipe}}）', insertText: '/unique ', category: 'script' },
  { name: 'slice', usage: '/slice [start=0] [end=5] [列表]', description: 'STscript 截取列表子片段（输出 JSON 数组到 {{pipe}}）', insertText: '/slice start=0 end=3 ', category: 'script' },
  { name: 'reverse', usage: '/reverse [列表]', description: 'STscript 倒序排列列表（输出 JSON 数组到 {{pipe}}）', insertText: '/reverse ', category: 'script' },
  { name: 'preset-list', usage: '/preset-list [format=text|json]', description: '列出所有可用破甲预设名称并写入 {{pipe}}', insertText: '/preset-list', category: 'prompt' },
  { name: 'world-list', usage: '/world-list [format=text|json]', description: '列出所有可用世界书名称与启停状态并写入 {{pipe}}', insertText: '/world-list', category: 'prompt' },
  { name: 'profile-list', usage: '/profile-list [format=text|json]', description: '列出所有可用模型连接方案名称并写入 {{pipe}}', insertText: '/profile-list', category: 'prompt' },
  { name: 'persona-set', usage: '/persona-set <人设名>', description: 'ST 1.19 按名称快速切换当前激活玩家人设（/persona 别名）', insertText: '/persona-set ', category: 'prompt' },
  { name: 'api', usage: '/api', description: 'ST 查询当前生效的 API 协议渠道名并写入 {{pipe}}', insertText: '/api', category: 'prompt' },
  { name: 'model', usage: '/model [模型名]', description: 'ST 查询当前模型名或热切当前通道模型名称', insertText: '/model', category: 'prompt' },
  { name: 'reasoning-toggle', usage: '/reasoning-toggle', description: 'ST 一键切换全局思维链默认展开/折叠状态', insertText: '/reasoning-toggle', category: 'chat' },
  { name: 'hotkeys', usage: '/hotkeys', description: '打开键盘快捷键速查表', insertText: '/hotkeys', category: 'chat' },
  { name: 'help', usage: '/help', description: '显示全部斜杠命令与 STscript 用法', insertText: '/help', category: 'script' },
];

export const parseTavernSlashCommand = (rawInput: string): ParsedTavernSlashCommand | null => {
  const trimmed = String(rawInput || '').trim();
  if (!trimmed.startsWith('/')) return null;

  const match = trimmed.match(/^\/([a-zA-Z]+)(?:\s+([\s\S]*))?$/);
  if (!match) return null;
  const cmd = match[1].toLowerCase();
  const arg = (match[2] || '').trim();

  switch (cmd) {
    case 'roll':
      return { type: 'roll', expression: arg || '1d20' };
    case 'setvar': {
      const kv = arg.match(/^([a-zA-Z0-9_.\u4e00-\u9fff-]+)(?:\s*=\s*|\s+)([\s\S]+)$/);
      if (!kv) return null;
      return { type: 'setvar', key: kv[1].trim(), value: kv[2].trim() };
    }
    case 'getvar':
      return arg ? { type: 'getvar', key: arg.split(/\s+/)[0] } : null;
    case 'delvar':
      return arg ? { type: 'delvar', key: arg.split(/\s+/)[0] } : null;
    case 'sys':
    case 'narrate':
      return arg ? { type: 'sys', text: arg } : null;
    case 'send':
      return arg ? { type: 'send', text: arg } : null;
    case 'impersonate':
    case 'imp':
      return { type: 'impersonate', guidance: arg };
    case 'continue':
    case 'cont':
      return { type: 'continue' };
    case 'hide': {
      const n = Number(arg);
      return { type: 'hide', count: Number.isInteger(n) && n >= 1 ? Math.min(50, n) : 1 };
    }
    case 'unhide': {
      const n = Number(arg);
      return { type: 'unhide', count: Number.isInteger(n) && n >= 1 ? Math.min(50, n) : 1 };
    }
    case 'help':
      return { type: 'help' };
    default:
      return null;
  }
};

// ============================================================
// STscript Pipeline Interpreter (Safe & Bounded)
// ============================================================

export const MAX_STSCRIPT_STEPS = 64;
export const MAX_STSCRIPT_DEPTH = 6;

export interface TavernSlashScriptHost {
  sessionKey?: string;
  dataBankCardId?: string;
  charName?: string;
  userName?: string;
  getVariables: () => TavernVariableMap;
  updateVariables: (patch: Record<string, unknown>) => void;
  flushVariables?: () => void;
  notice: (message: string) => void;
  sendMessage: (text: string) => void | Promise<void>;
  insertSystemNote: (text: string) => void | string | Promise<void | string>;
  impersonate: (guidance: string) => void | Promise<void>;
  continueLast: () => void | Promise<void>;
  setHideRecent: (count: number, hide: boolean) => void;
  setHideRange?: (startIndex: number, endIndex: number, hide: boolean) => void;
  cutFromIndex?: (index: number) => void | Promise<void>;
  deleteRecent?: (count: number) => void | Promise<void>;
  generateQuiet?: (
    prompt: string,
    options?: {
      raw?: boolean;
      system?: string;
      prefill?: string;
      stop?: string[];
      length?: number;
      as?: string;
      lock?: boolean;
    },
  ) => Promise<string>;
  setInput?: (text: string) => void;
  speakText?: (text: string) => void;
  popup?: (text: string) => void;
  getBias?: () => string;
  setBias?: (bias: string) => void;
  getNotepad?: () => string;
  setNotepad?: (content: string) => void;
  getAuthorNote?: () => string;
  /** ST 1.16+ `/reroll-pick` 刷新会话级 `{{pick::...}}` 随机种子 */
  rerollPickSeed?: (customSeed?: string) => string;
  setAuthorNote?: (text: string) => void;
  createBranch?: (title?: string) => void | Promise<void>;
  triggerSummarize?: () => void | Promise<void>;
  switchPreset?: (query: string) => string;
  switchConnectionProfile?: (query: string) => string;
  configureCardContext?: (spec: string) => string;
  switchPersona?: (query: string) => string;
  toggleWorldbook?: (query: string) => string;
  convertToGroup?: (query: string) => string;
  askGuestCharacter?: (targetName: string, prompt: string) => Promise<string> | string;
  sendAsCharacter?: (speakerName: string, text: string) => string;
  insertComment?: (text: string) => void | string | Promise<void | string>;
  switchToCharacter?: (query: string) => string;
  regenerateLast?: () => Promise<void> | void;
  setChatDisplayMode?: (mode: 'bubbles' | 'document' | 'single') => string;
  /** ST `Timelines` `/timeline`：打开长对话楼层时间轴快速导航 */
  openTimeline?: () => string;
  /** ST `Tracker` `/tracker`：打开场景状态追踪面板或触发 AI 同步 */
  manageSceneTracker?: (arg: string) => Promise<string> | string;
  deleteMessagesByName?: (name: string) => string | Promise<string>;
  deleteCurrentSwipe?: () => Promise<string> | string;
  createCheckpoint?: (title?: string) => Promise<string> | string;
  backToMainChat?: () => string | Promise<string>;
  setCardBackground?: (urlOrClear: string) => string;
  jumpToFloor?: (target: string) => string;
  /** ST 1.19 `/buttons`：弹出多选按钮交互弹窗，返回所选标签（取消时返回 null） */
  promptButtons?: (prompt: string, labels: string[]) => Promise<string | null> | string | null;
  /** ST 1.19 `/input`：弹出文本输入交互弹窗，返回输入内容（取消时返回 null） */
  promptInput?: (prompt: string, defaultValue?: string) => Promise<string | null> | string | null;
  updateGenerationParam?: (param: 'temperature' | 'maxTokens' | 'topP', value?: number) => string;
  countChatTokens?: () => number;
  copyToClipboard?: (text: string) => void | Promise<void>;
  swipeLastMessage?: (target: 'left' | 'right' | number) => string | void;
  /** Wave 60: STscript `/swipes-get` 读取最后一条 AI 消息的全部候选回复列表 */
  getSwipesList?: () => string[];
  renameActiveBranch?: (title: string) => string | void;
  /** ST 1.15 `/message-role`：修改指定楼层（负数从末尾倒数，默认 -1）的消息角色 */
  setMessageRole?: (index: number, role: 'user' | 'assistant' | 'system') => string;
  /** ST 1.15 `/message-name`：修改指定楼层（负数从末尾倒数，默认 -1）的显示发言人名 */
  setMessageName?: (index: number, name: string) => string;
  /** ST 1.19 `/addswipe`：为最后一条 AI 消息追加一条新的 Swipe 候选回复 */
  addSwipeToLast?: (text: string) => string;
  /** ST 1.19 `/trigger <成员名|序号>`：在群聊中点名指定成员接话 */
  triggerGroupMember?: (target: string) => Promise<string> | string;
  /** ST 1.19 `/getmessage`：读取指定楼层正文（负数倒数，默认 -1） */
  getMessageContent?: (index: number) => string;
  /** ST 1.19 `/mes-edit`：原地改写指定楼层正文 */
  editMessageContent?: (index: number, nextContent: string) => string;
  /** Wave 47 `/mes-edit-reasoning`：原地修改、补写或清空指定楼层思维链（`<think>`） */
  editMessageReasoning?: (index: number, nextThinking: string) => Promise<string> | string;
  /** Wave 47 `/group-scenario [场景文本|clear]`：查看、设置或清除群聊全局场景覆写 */
  setGroupScenarioOverride?: (scenarioText: string) => string;
  /** Wave 48 `/preset-list`：列出全部破甲方案名 */
  listPresets?: (format?: 'text' | 'json') => string;
  /** Wave 48 `/world-list`：列出全部世界书名 */
  listWorldbooks?: (format?: 'text' | 'json') => string;
  /** Wave 48 `/profile-list`：列出全部连接配置名 */
  listConnectionProfiles?: (format?: 'text' | 'json') => string;
  /** Wave 48 `/hotkeys`：打开键盘快捷键速查表 */
  openHotkeysModal?: () => void;
  /** ST 1.19 `/costume`：切换当前角色立绘换装套系 */
  setCostume?: (costumeName: string) => string;
  /** ST 1.19 `/expression-set` / `/sprite`：手动切换当前角色立绘表情 */
  setExpression?: (emotion: string) => string;
  /** ST 1.19 `/show-gallery`：打开当前角色跨会话相册画廊 */
  openCharacterGallery?: () => string;
  /** ST 1.19 `/translate`：翻译文本并返回译文到管道 */
  translateText?: (text: string) => Promise<string> | string;
  /** ST 1.19 `/regex-state`：查询或按名称启停全局正则脚本 */
  manageRegexState?: (scriptName: string, action?: 'on' | 'off' | 'toggle') => string;
  /** ST 1.19 `/expression-fallback`：查询或设置当前角色立绘回退情绪 */
  setExpressionFallback?: (emotion: string) => string;
  /** STscript `/run <目标>` 与 `/:<标签>`：按标签解析另一个 Quick Reply 脚本文本 */
  resolveQuickReplyScript?: (target: string) => string | null;
  /** STscript `/qr-create`：动态创建/更新快捷回复按钮 */
  createQuickReply?: (params: { setName?: string; label: string; message: string }) => string;
  /** ST 1.19 `/findwi` & `/getwi` & Wave 49 `/wi-get-entry`：检索并读取世界书词条正文 */
  queryWorldbookEntry?: (query: string, bookName?: string) => { found: boolean; bookName?: string; entryName?: string; content: string; enabled?: boolean };
  /** Wave 49 `/wi-list-entries`：列出指定或当前世界书的全部条目清单 */
  listWorldbookEntries?: (bookName?: string, format?: 'text' | 'json') => string;
  /** ST 1.19 `/setwi` & Wave 49 `/wi-set-entry`：动态修改世界书词条正文、开关、常驻、关键词或顺序 */
  mutateWorldbookEntry?: (params: {
    query: string;
    bookName?: string;
    content?: string;
    enabled?: boolean;
    constant?: boolean;
    keywords?: string[];
    order?: number;
  }) => string;
  /** ST 1.19 `/createwi` & Wave 49 `/wi-create-entry`：快速写入一条新世界书词条 */
  createWorldbookEntry?: (params: { bookName?: string; name: string; keywords: string[]; content: string }) => string;
  /** Wave 50 `/wi-delete-entry`：按名称或 ID 删除世界书条目 */
  deleteWorldbookEntry?: (query: string, bookName?: string) => string;
  /** Wave 50 `/persona-list`：列出全部玩家人设名称 */
  listPersonas?: (format?: 'text' | 'json') => string;
  /** Wave 50 `/char-find`：模糊检索角色卡 */
  findCharacters?: (query: string, format?: 'text' | 'json') => string;
  /** Wave 50 `/bg-list`：列出已保存壁纸库 */
  listBackgrounds?: (format?: 'text' | 'json') => string;
  /** Wave 50 `/bg-lock` & `/bg-unlock`：锁定或解锁当前角色壁纸 */
  setBackgroundLock?: (locked: boolean) => string | Promise<string>;
  /** Wave 49 `/reasoning-collapse` & `/reasoning-expand`：一键折叠或展开当前聊天全部思考块 */
  setAllReasoningCollapsed?: (collapsed: boolean) => string;
  /** Wave 63: ST 1.20 `/custom-css`：开关或查询酒馆自定义 CSS 生效态 */
  toggleCustomCss?: (mode?: 'on' | 'off' | 'toggle') => string;
  /** Wave 49 `/hide-all` & `/unhide-all`：一键隐藏或恢复全部消息可见性 */
  setHideAllMessages?: (hide: boolean) => string;
  /** STscript `/char-info [field]`：读取当前角色卡字段到管道 */
  getCharacterInfo?: (field?: string) => string;
  /** ST 1.19 `/expression-list [filter] [format=text|json|csv]`：列出当前角色已配置表情列表 */
  listExpressions?: (options: { filter?: string; format: 'text' | 'json' | 'csv' }) => string;
  /** ST 1.19+ `/context-cutoff`（别名 `/cutoff`）：查询当前聊天上下文截断红线与历史预算 */
  getContextCutoffSummary?: () => string;
  /** ST `WorldInfo Recommender` `/wi-recommend`：打开 AI 世界书词条提炼器 */
  openWorldbookRecommender?: () => string;
  /** ST `Persona Management Extended` `/persona-overlay [文本 | clear]`：设置或清空临时场景人设补丁 */
  managePersonaOverlay?: (text?: string) => string;
  /** ST 单条消息私人批注 `/annotate [id=-1] <批注 | clear>`：仅本地可见、绝不发给 AI */
  annotateMessage?: (index: number, note: string) => string | { error: string } | Promise<string | { error: string }>;
  /** ST `Auto-Title` `/autotitle`：AI 自动拟定当前分支文学章节标题 */
  autoGenerateBranchTitle?: () => Promise<string> | string;
  /** ST `Repetition-Inspector` `/inrep`：打开防套话与跨回合复读体检面板 */
  openSlopInspector?: () => string;
  /** ST `Rewrite / ProsePolisher` `/polish [style]`：润色/改写最后一条 AI 回复并追加为新候选 */
  polishLastMessage?: (styleOrInstruction?: string) => Promise<string> | string;
  /** ST `ace-draft-upgrader` `/upgrade-draft <草稿>`：将玩家简短草稿润色为沉浸式角色扮演发言并填回输入框 */
  upgradeDraftInput?: (draftText: string) => Promise<string> | string;
  /** ST `NovelMode` `/novel`：打开纯享沉浸小说阅读器模式 */
  openNovelReader?: () => string;
  /** ST `WorldInfoInfo` `/wi-active`：列出最近一轮实际触发注入的世界书词条 */
  listActiveWorldbookTriggers?: () => string;
  /** ST `Qvink MessageSummarize` `/collapse-range`：打开分段剧情章回折叠面板 */
  openChapterCollapse?: () => string;
  /** Wave 38 `/chapter [标题]`：为最新消息标记剧情章节分割线，或无参打开章节目录 */
  markChapter?: (title?: string) => string;
  /** Wave 39 `/note-interval [N]`：查看或设置作者注释每隔 N 轮注入一次 */
  manageAuthorNoteInterval?: (interval?: number) => string;
  /** Wave 39 `/wi-get-timed-effect`：查询指定世界书词条的粘性/冷却/延迟剩余回合 */
  getWorldbookTimedEffect?: (entryQuery: string, effect: 'sticky' | 'cooldown' | 'delay') => string;
  /** Wave 39 `/wi-set-timed-effect`：手动设置或清零指定世界书词条的粘性/冷却回合 */
  setWorldbookTimedEffect?: (entryQuery: string, effect: 'sticky' | 'cooldown', turns: number) => string;
  /** Wave 42 `/persona-create|update|delete|lock`：ST 1.15+ 玩家人设脚本管理 */
  managePersonaOp?: (op: {
    action: 'create' | 'update' | 'delete' | 'lock';
    name?: string;
    description?: string;
    lockMode?: 'on' | 'off' | 'toggle';
  }) => string;
  /** Wave 42 `/length`：快速切换 AI 回复篇幅/节奏软引导 */
  setReplyLengthTarget?: (target?: 'off' | 'short' | 'medium' | 'long') => string;
  /** Wave 43 `/example-override`：ST 1.14+ 单会话示例对话覆写 */
  setChatExampleOverride?: (mode: 'append' | 'replace' | 'disable' | 'clear', text?: string) => string;
  /** Wave 43 `/qr-list|update|delete`：STscript 快捷回复查询与运维 */
  manageQuickReplyOp?: (op: {
    action: 'list' | 'update' | 'delete';
    setName?: string;
    label?: string;
    message?: string;
  }) => string;
  /** Wave 44 `/member-disable|enable|trigger`：ST 群聊成员动态启停与点名发言 */
  manageGroupMemberOp?: (op: {
    action: 'disable' | 'enable' | 'trigger';
    memberQuery: string;
  }) => Promise<string> | string;
  /** Wave 44 `/note-depth` & `/note-pos`：作者注释深度与位置动态调节 */
  setAuthorNotePlacement?: (patch: {
    depth?: number;
    position?: 'in_chat' | 'before_scenario' | 'after_scenario';
  }) => string;
  /** Wave 44 `/getchatname` & `/renamechat`：查询或重命名当前会话/存档标题 */
  manageChatNameOp?: (op: { action: 'get' | 'rename'; title?: string }) => Promise<string> | string;
  /** Wave 45 `/regex name="..." <text>`：按脚本名对管道文本执行单条 ST 正则变换 */
  runNamedRegex?: (scriptName: string, inputText: string) => string;
  /** Wave 46 `/regex-preset [方案名]`：列出或一键切换命名 ST 正则方案 */
  switchRegexPreset?: (query: string) => string;
  /** Wave 45 `/qr-set-on` / `/qr-set-off`：按名称启停整套 Quick Reply 集合 */
  toggleQuickReplySet?: (setName: string, enabled: boolean) => string;
  /** Wave 46 `/qr-chat-set-on` / `/qr-chat-set-off`：按当前聊天分支独立绑定或解绑 QR 集合 */
  toggleChatQuickReplySet?: (setName: string, enabled: boolean) => string;
  /** Wave 45 `/newchat`：安全归档并开启新对话 */
  startNewChat?: () => Promise<string> | string;
  /** Wave 45 ST `placement: 'slash_command'` 正则管线变换 */
  applySlashCommandRegex?: (text: string) => string;
  /** ST `/bio`：在聊天内打开角色档案速查卡（支持导出 Markdown 说明书） */
  openCharacterBio?: () => string;
  /** ST `/merge-archive [名称]`：打开档案库或按名称拼接合并一份存档到当前对话 */
  mergeArchiveByName?: (query?: string) => string;
  /** ST `Extension-Dice` `/dicetray`：打开可视化 D&D 多面骰盘（支持优势/劣势） */
  openDiceTray?: () => string;
  /** ST `/quote-card [floor]`：为指定楼层或最新回复生成精美台词金句海报 */
  openQuoteCard?: (floor?: number) => string;
  /** ST `/save-as-lore [id=-1] <词条名>`：将某条精彩剧情回复一键转存为世界书词条 */
  saveMessageAsLore?: (index: number, entryName: string) => string;
  /** ST `BetterSimTracker` `/stats [auto | +/-N 属性名]`：打开数值关系面板或增减属性 */
  manageCharacterStats?: (spec?: string) => Promise<string> | string;
  /** ST `ScenePulse` `/perf`：查询当前对话分模型延迟、速度与缓存命中遥测 */
  getPerformanceTelemetry?: () => string;
  /** ST `/extract-branch <起始-结束> [标题]`：将指定楼层区间抽离另存为独立新支线存档 */
  extractBranchRange?: (startFloor: number, endFloor: number, title?: string) => Promise<string> | string;
  /** ST `ST-Calc` `/cost`：估算当前对话 API Token 花费与 Prompt 缓存省钱金额 */
  getChatCostEstimate?: () => Promise<string> | string;
  /** ST 群聊/多角色人物关系网 `/relations`：打开人物关系矩阵面板 */
  openGroupRelations?: () => string;
  /** ST `/snippet [关键词]`：打开 RP 短语收藏夹或直接将匹配短语追加到输入框 */
  applyPhraseSnippet?: (query?: string) => Promise<string> | string;
  /** ST `/palette`（别名 `/cmd` / Ctrl+K）：打开全局快捷工具与指令搜索面板 */
  openCommandPalette?: () => string;
  /** ST `/pin-context [id=-1]`：切换指定楼层在上下文预算内的优先钉选状态 */
  toggleMessageContextPin?: (index: number) => string | { error: string } | Promise<string | { error: string }>;
  /** ST `/extract-npc <NPC名称>`：从当前剧情提炼 NPC 并一键创建独立角色卡 */
  extractNpcToCard?: (npcName: string) => Promise<string> | string;
  /** ST `/choices`：打开互动剧情分支选项生成器 (CYOA) */
  openStoryChoices?: () => string;
  /** ST `/clock [+2h | 21:30 | morning]`：查看/推进世界时钟与定时事件倒计时 */
  manageWorldClock?: (arg?: string) => Promise<string> | string;
  /** ST `/compare-swipes [id=-1]`：打开多候选回复 A/B 差异对比器 */
  openSwipeComparator?: (index: number) => string;
  /** ST `/stage` 或 `/ooc <指令 | clear>`：装载或清除一次性/常驻导演舞台指令 */
  manageDirectorStage?: (arg?: string) => Promise<string> | string;
  /** ST `/oracle [问题]` / `/twist [题材]`：打开 Mythic 命运神谕与反转灵感卡组 */
  runPlotOracle?: (mode: 'oracle' | 'twist', arg?: string) => Promise<string> | string;
  /** ST `/analytics`：打开 RP 创作统计与会话复盘面板 */
  openWritingAnalytics?: () => string;
  /** ST `/inv` 或 `/bag [add/use/gold ...]`：打开结构化背包装备面板或快速增减物品/货币 */
  manageInventory?: (arg?: string) => Promise<string> | string;
  /** ST `/clues` 或 `/foreshadow [add <伏笔>]`：打开伏笔线索与信息差白板 */
  manageClueBoard?: (arg?: string) => Promise<string> | string;
  /** ST `/banword [add/remove <禁词>]`：打开全模型动态禁词护栏或快速增删禁词 */
  manageWordBan?: (arg?: string) => Promise<string> | string;
  /** ST `/pov [1|2|3|off]` / `/style-lock`：锁定叙事视角、字数与文风防越俎代庖 */
  manageNarrativeStyle?: (arg?: string) => Promise<string> | string;
  /** ST `/arc [next]` / `/beats`：打开剧情章节节拍表导演或推进到下一节拍 */
  manageArcBeats?: (arg?: string) => Promise<string> | string;
  /** ST `/map` 或 `/travel <地点名>`：打开空间地点拓扑图或快速移动 */
  manageLocationMap?: (arg?: string) => Promise<string> | string;
  /** ST `/outfit [套装名 | state 状态]` / `/wardrobe`：打开结构化衣橱或快速换装 */
  manageWardrobe?: (arg?: string) => Promise<string> | string;
  /** ST `/voice-style`：打开角色语言指纹与口癖防同质化面板 */
  openSpeechStyle?: () => string;
  /** ST `/factions [+15 势力名]`：打开世界势力声望与紧张度面板或快速增减声望 */
  manageFactions?: (arg?: string) => Promise<string> | string;
  /** ST `/effects` / `/buff [状态名]`：打开限时状态 Buff/Debuff 回合倒计时面板 */
  manageStatusEffects?: (arg?: string) => Promise<string> | string;
  /** ST `/sms` / `/inbox [发件人: 内容]`：打开世界内短信/密信收件箱或投递新来讯 */
  manageInWorldMessages?: (arg?: string) => Promise<string> | string;
  /** ST `/oaths` / `/vow [约定内容]`：打开契约誓约账本或快速缔结新约定 */
  manageContractsLedger?: (arg?: string) => Promise<string> | string;
  /** ST `/psyche`：打开角色核心执念/雷区/软肋心理侧写面板 */
  openPsychProfile?: () => string;
  /** ST `/milestone [标题]`：打开剧情名场面纪念册或定格当前最新楼层 */
  manageMilestones?: (arg?: string) => Promise<string> | string;
  /** ST `/blueprint`：打开每轮回复结构蓝图（纯小说/内心独白/分镜/悬念钩子） */
  openOutputBlueprint?: () => string;
  /** 硬件联动斜杠指令回调（/ems /wave /toy /enema /shock-stop /shock-status） */
  executeHardwareCommand?: (
    tool: string,
    args: Record<string, unknown>,
  ) => Promise<{ ok: boolean; summary: string }> | { ok: boolean; summary: string };
  /** ST 1.19 `/imagine [you|face|bg|me|last|自由词]` 多模式画图回调 */
  imagineScene?: (arg: string) => Promise<string> | string;
  /** ST 1.19 `/db-list` / `/db-get` / `/db-add` / `/db-update` / `/db-enable` / `/db-disable` / `/db-del` Data Bank 编程读写回调 */
  dataBankOp?: (
    action: 'list' | 'get' | 'add' | 'del' | 'update' | 'enable' | 'disable',
    payload: {
      scope?: 'all' | 'global' | 'character' | 'chat';
      name?: string;
      query?: string;
      content?: string;
      append?: boolean;
    },
    origin: { cardId?: string; sessionKey?: string },
  ) => Promise<{ ok: boolean; output: string }> | { ok: boolean; output: string };
  /** ST 1.19 `/char-get` 读取角色设定字段回调 */
  getCharacterField?: (field: string) => string;
  /** ST 1.17 `/char-set` 修改角色设定字段回调 */
  setCharacterField?: (field: string, value: string) => Promise<boolean> | boolean;
  /** ST 1.19 `/checkpoint-list` 列出当前会话检查点/分支列表回调 */
  listCheckpoints?: () => string;
  /** ST `/checkpoint-go` 按名称或序号跳转到静默存档点 */
  jumpCheckpoint?: (query: string) => Promise<string | null> | string | null;
  /** Guided Generations `/guided` 设置单轮临时导演引导 */
  setGuidedPrompt?: (text: string, mode?: 'send' | 'swipe' | 'continue' | 'impersonate') => void;
  /** ST 1.17 `/reasoning-get` 读取最新 AI 消息思维链 */
  getLastReasoning?: () => string;
  /** ST 1.17 `/reasoning-set` 修改最新 AI 消息思维链 */
  setLastReasoning?: (text: string) => Promise<boolean | void> | boolean | void;
  /** ST 1.17 `/bg-folder` 从指定虚拟文件夹随机换壁纸 */
  switchBackgroundFolder?: (folder: string) => string | null;
  /** ST 1.14 `/sysprompt-override` 读写当前会话独立系统提示词覆盖 */
  setChatSystemPromptOverride?: (text: string | null, mode?: 'replace' | 'append') => string;
  /** ST AlternateDescriptions `/desc-switch` 切换同角色备选阶段人设 */
  switchCharacterDescriptionVariant?: (query: string) => Promise<string | null> | string | null;
  /** ST Dynamic Audio `/bgm` 切换内置 8 场景氛围音景或静音 */
  switchSceneBgm?: (query: string) => Promise<string | null> | string | null;
  /** Wave 62 `/api`：查询当前生效 API 协议/来源名称 */
  getCurrentApiSource?: () => string;
  /** Wave 62 `/model [名称]`：查询当前模型或热切模型名 */
  queryOrSetModel?: (nextModel?: string) => string;
  /** Wave 62 `/reasoning-toggle`：一键切换全局思维链展开/折叠 */
  toggleReasoningDisplay?: () => string;
  /** 打开多模型双通道 A/B 擂台弹窗 */
  openModelArena?: (initialPrompt?: string) => void;
  /** 打开跨角色无损转档弹窗 */
  openChatTransfer?: () => void;
  rng?: () => number;
}

export interface TavernSlashScriptResult {
  handled: boolean;
  pipe: string;
  stepsExecuted: number;
  abortedReason?: string;
}

const stripSurroundingQuotes = (value: string): string => {
  const trimmed = value.trim();
  if (trimmed.length < 2) return trimmed;
  const quote = trimmed[0];
  if ((quote !== '"' && quote !== '\'') || trimmed[trimmed.length - 1] !== quote) {
    return trimmed;
  }
  // 仅当首尾引号真正包裹整个字符串时才剥离（避免误剥 `"Wait," she said, "don't go."` 中的对话引号）
  let escaped = false;
  for (let i = 1; i < trimmed.length - 1; i += 1) {
    const ch = trimmed[i];
    if (escaped) {
      escaped = false;
      continue;
    }
    if (ch === '\\') {
      escaped = true;
      continue;
    }
    if (ch === quote) {
      return trimmed;
    }
  }
  return trimmed
    .slice(1, -1)
    .replace(new RegExp(`\\\\(${quote === '"' ? '"' : '\''}|\\\\)`, 'g'), '$1');
};

const parseNamedArgsAndRest = (
  argStr: string,
  allowedKeys?: ReadonlySet<string>,
): { named: Record<string, string>; positional: string } => {
  const named: Record<string, string> = {};
  const positionalParts: string[] = [];
  let idx = 0;
  const str = argStr.trim();

  const readValue = (): string => {
    let val = '';
    if (str[idx] === '"' || str[idx] === '\'') {
      const q = str[idx];
      idx += 1;
      while (idx < str.length && str[idx] !== q) {
        if (str[idx] === '\\' && idx + 1 < str.length) {
          val += str[idx + 1];
          idx += 2;
        } else {
          val += str[idx];
          idx += 1;
        }
      }
      if (str[idx] === q) idx += 1;
    } else if (str[idx] === '[') {
      let depth = 0;
      let inQuote: string | null = null;
      while (idx < str.length) {
        const ch = str[idx];
        val += ch;
        idx += 1;
        if (inQuote) {
          if (ch === '\\' && idx < str.length) {
            val += str[idx];
            idx += 1;
          } else if (ch === inQuote) {
            inQuote = null;
          }
        } else if (ch === '"' || ch === '\'') {
          inQuote = ch;
        } else if (ch === '[') {
          depth += 1;
        } else if (ch === ']') {
          depth -= 1;
          if (depth <= 0) break;
        }
      }
    } else if (str[idx] === '{' && str[idx + 1] === ':') {
      let depth = 0;
      while (idx < str.length) {
        if (str[idx] === '{' && str[idx + 1] === ':') {
          depth += 1;
          val += '{:';
          idx += 2;
          continue;
        }
        if (str[idx] === ':' && str[idx + 1] === '}') {
          depth -= 1;
          val += ':}';
          idx += 2;
          if (depth <= 0) break;
          continue;
        }
        val += str[idx];
        idx += 1;
      }
    } else {
      while (idx < str.length && !/\s/.test(str[idx])) {
        val += str[idx];
        idx += 1;
      }
    }
    return val;
  };

  while (idx < str.length) {
    while (idx < str.length && /\s/.test(str[idx])) idx += 1;
    if (idx >= str.length) break;
    const match = str.slice(idx).match(/^([a-zA-Z_][a-zA-Z0-9_-]*)=/);
    if (match) {
      const key = match[1].toLowerCase();
      if (!allowedKeys || allowedKeys.has(key)) {
        idx += match[0].length;
        named[key] = readValue();
        continue;
      }
    }
    // 非匹配命名参数：完整保留原样 token（含引号、数组、闭包），继续扫描后续任意位置的命名参数
    const tokenStart = idx;
    if (str[idx] === '"' || str[idx] === '\'') {
      const q = str[idx];
      idx += 1;
      while (idx < str.length && str[idx] !== q) {
        if (str[idx] === '\\' && idx + 1 < str.length) idx += 2;
        else idx += 1;
      }
      if (str[idx] === q) idx += 1;
    } else if (str[idx] === '[') {
      let depth = 0;
      let inQuote: string | null = null;
      while (idx < str.length) {
        const ch = str[idx];
        idx += 1;
        if (inQuote) {
          if (ch === '\\' && idx < str.length) idx += 1;
          else if (ch === inQuote) inQuote = null;
        } else if (ch === '"' || ch === '\'') {
          inQuote = ch;
        } else if (ch === '[') {
          depth += 1;
        } else if (ch === ']') {
          depth -= 1;
          if (depth <= 0) break;
        }
      }
    } else if (str[idx] === '{' && str[idx + 1] === ':') {
      let depth = 0;
      while (idx < str.length) {
        if (str[idx] === '{' && str[idx + 1] === ':') {
          depth += 1;
          idx += 2;
          continue;
        }
        if (str[idx] === ':' && str[idx + 1] === '}') {
          depth -= 1;
          idx += 2;
          if (depth <= 0) break;
          continue;
        }
        idx += 1;
      }
    } else {
      while (idx < str.length && !/\s/.test(str[idx])) idx += 1;
    }
    positionalParts.push(str.slice(tokenStart, idx));
  }
  return { named, positional: positionalParts.join(' ').trim() };
};

const parseClosureSourceAndBody = (rawArg: string): { sourceRaw: string; body: string } | null => {
  const openClosure = rawArg.indexOf('{:');
  const closeClosure = openClosure >= 0 ? rawArg.lastIndexOf(':}') : -1;
  if (openClosure >= 0 && closeClosure > openClosure + 1) {
    return {
      sourceRaw: rawArg.slice(0, openClosure).trim(),
      body: rawArg.slice(openClosure + 2, closeClosure).trim(),
    };
  }
  const qMatch = rawArg.match(/^([\s\S]*?)\s*"([\s\S]+)"$/);
  if (qMatch) {
    return {
      sourceRaw: qMatch[1].trim(),
      body: qMatch[2].trim(),
    };
  }
  return null;
};

const parseListEntriesForCollectionCmd = (listRaw: string): Array<[string, string]> => {
  const entries: Array<[string, string]> = [];
  if (!listRaw) return entries;
  try {
    const parsed = JSON.parse(listRaw);
    if (Array.isArray(parsed)) {
      parsed.slice(0, MAX_WHILE_ITERATIONS).forEach((val, idx) => {
        entries.push([String(idx), typeof val === 'string' ? val : JSON.stringify(val)]);
      });
      return entries;
    }
    if (parsed && typeof parsed === 'object') {
      Object.entries(parsed as Record<string, unknown>).slice(0, MAX_WHILE_ITERATIONS).forEach(([k, val]) => {
        entries.push([k, typeof val === 'string' ? val : JSON.stringify(val)]);
      });
      return entries;
    }
  } catch {
    listRaw.split(/[,，\n]+/).map((s) => s.trim()).filter(Boolean).slice(0, MAX_WHILE_ITERATIONS).forEach((val, idx) => {
      entries.push([String(idx), val]);
    });
  }
  return entries;
};

const isStScriptTruthy = (val: string): boolean => {
  const low = val.trim().toLowerCase();
  return Boolean(low) && low !== 'false' && low !== '0' && low !== 'null' && low !== 'undefined' && low !== 'no';
};

const parseClosureHeaderParams = (rawBody: string): { defaults: Record<string, string>; executable: string } => {
  const defaults: Record<string, string> = {};
  let rest = rawBody.trim();
  while (rest) {
    if (rest.startsWith('/') || rest.startsWith('{:')) break;
    const m = rest.match(/^([a-zA-Z_][a-zA-Z0-9_-]*)=/);
    if (!m) break;
    const key = m[1];
    let pos = m[0].length;
    let val = '';
    if (rest[pos] === '"' || rest[pos] === '\'') {
      const q = rest[pos];
      pos += 1;
      while (pos < rest.length && rest[pos] !== q) {
        if (rest[pos] === '\\' && pos + 1 < rest.length) {
          val += rest[pos + 1];
          pos += 2;
        } else {
          val += rest[pos];
          pos += 1;
        }
      }
      if (rest[pos] === q) pos += 1;
    } else {
      while (pos < rest.length && !/\s/.test(rest[pos])) {
        val += rest[pos];
        pos += 1;
      }
    }
    defaults[key] = val;
    rest = rest.slice(pos).trimStart();
  }
  return { defaults, executable: rest };
};

const parseRegexPatternSpec = (rawPattern: string): RegExp | null => {
  const trimmed = rawPattern.trim();
  if (!trimmed || trimmed.length > 500) return null;
  try {
    const slashMatch = trimmed.match(/^\/([\s\S]+)\/([gimsuy]*)$/);
    const source = slashMatch ? slashMatch[1] : trimmed;
    const flags = slashMatch ? slashMatch[2] : 'g';
    if (hasNestedQuantifierRisk(source)) return null;
    return new RegExp(source, flags);
  } catch {
    return null;
  }
};

/**
 * 提取 `/if ... {: thenBlock :} [else {: elseBlock :}]` 中的条件头部与分支闭包。
 */
const parseIfCommandBlocks = (argStr: string): { header: string; thenBlock: string; elseBlock: string } | null => {
  const findBlock = (source: string, fromIdx: number): { start: number; end: number; content: string } | null => {
    const start = source.indexOf('{:', fromIdx);
    if (start === -1) return null;
    let depth = 0;
    for (let i = start; i < source.length; i += 1) {
      if (source[i] === '{' && source[i + 1] === ':') {
        depth += 1;
        i += 1;
      } else if (source[i] === ':' && source[i + 1] === '}') {
        depth -= 1;
        if (depth === 0) {
          return { start, end: i + 2, content: source.slice(start + 2, i).trim() };
        }
        i += 1;
      }
    }
    return null;
  };

  let working = argStr;
  let elseBlock = '';
  const elseNamedMatch = /\belse\s*=\s*\{:/i.exec(working);
  if (elseNamedMatch) {
    const foundElse = findBlock(working, elseNamedMatch.index + elseNamedMatch[0].length - 2);
    if (foundElse) {
      elseBlock = foundElse.content;
      working = `${working.slice(0, elseNamedMatch.index)} ${working.slice(foundElse.end)}`.trim();
    }
  }

  const firstBlock = findBlock(working, 0);
  if (!firstBlock) return null;
  const header = working.slice(0, firstBlock.start).trim();
  const afterFirst = working.slice(firstBlock.end).trim();
  if (!elseBlock && /^else\b/i.test(afterFirst)) {
    const secondBlock = findBlock(afterFirst, 4);
    if (secondBlock) elseBlock = secondBlock.content;
  }
  return { header, thenBlock: firstBlock.content, elseBlock };
};

const evaluateCondition = (leftRaw: string, ruleRaw: string, rightRaw: string): boolean => {
  const left = stripSurroundingQuotes(leftRaw);
  const right = stripSurroundingQuotes(rightRaw);
  const rule = ruleRaw.trim().toLowerCase();
  const leftNum = Number(left);
  const rightNum = Number(right);
  const bothNum = left !== '' && right !== '' && Number.isFinite(leftNum) && Number.isFinite(rightNum);

  switch (rule) {
    case 'eq':
    case '==':
    case '=':
      return bothNum ? leftNum === rightNum : left === right;
    case 'neq':
    case '!=':
      return bothNum ? leftNum !== rightNum : left !== right;
    case 'gt':
    case '>':
      return bothNum ? leftNum > rightNum : left > right;
    case 'gte':
    case '>=':
      return bothNum ? leftNum >= rightNum : left >= right;
    case 'lt':
    case '<':
      return bothNum ? leftNum < rightNum : left < right;
    case 'lte':
    case '<=':
      return bothNum ? leftNum <= rightNum : left <= right;
    case 'in':
      return right.toLowerCase().includes(left.toLowerCase());
    case 'nin':
      return !right.toLowerCase().includes(left.toLowerCase());
    case 'contains':
      return left.toLowerCase().includes(right.toLowerCase());
    case 'not_contains':
      return !left.toLowerCase().includes(right.toLowerCase());
    default:
      return Boolean(left && left !== '0' && left.toLowerCase() !== 'false');
  }
};

const parseKeyValArg = (arg: string, fallbackPipe: string): { key: string; value: string } | null => {
  const { named, positional } = parseNamedArgsAndRest(arg, new Set(['key']));
  if (named.key) {
    return { key: named.key.trim(), value: positional ? stripSurroundingQuotes(positional) : fallbackPipe };
  }
  const eqMatch = arg.match(/^([a-zA-Z0-9_.\u4e00-\u9fff-]+)\s*=\s*([\s\S]*)$/);
  if (eqMatch) {
    return { key: eqMatch[1].trim(), value: stripSurroundingQuotes(eqMatch[2]) };
  }
  const spMatch = arg.match(/^([a-zA-Z0-9_.\u4e00-\u9fff-]+)(?:\s+([\s\S]+))?$/);
  if (spMatch) {
    return { key: spMatch[1].trim(), value: spMatch[2] !== undefined ? stripSurroundingQuotes(spMatch[2]) : fallbackPipe };
  }
  return null;
};

interface ScriptRuntimeState {
  pipe: string;
  lastRollFormatted: string;
  locals: Record<string, string>;
  steps: number;
  abortedReason?: string;
  /** ST 1.18 `/break`：置为 true 时跳出当前最近一层 `/while` 或 `/times` 或 `/foreach` 循环 */
  breakLoop?: boolean;
  /** Wave 45 STscript `/return`：提前终止当前脚本/闭包并返回结果 */
  returned?: boolean;
}

const evaluateConditionHeader = (headerInterpolated: string, state: ScriptRuntimeState): boolean => {
  const { named } = parseNamedArgsAndRest(headerInterpolated);
  if (named.left !== undefined || named.rule !== undefined) {
    return evaluateCondition(named.left ?? state.pipe, named.rule ?? 'eq', named.right ?? '');
  }
  const symInfix = headerInterpolated.match(/^([\s\S]*?)\s*(==|!=|>=|<=|>|<)\s*([\s\S]*)$/);
  if (symInfix) {
    return evaluateCondition(symInfix[1], symInfix[2], symInfix[3]);
  }
  const wordInfix = headerInterpolated.match(/^([\s\S]*?)\s+(contains|not_contains|eq|neq|gt|gte|lt|lte|in|nin)\s+([\s\S]*)$/i);
  if (wordInfix) {
    return evaluateCondition(wordInfix[1], wordInfix[2], wordInfix[3]);
  }
  return evaluateCondition(headerInterpolated, 'truthy', '');
};

const parseWhileCommand = (rawArg: string): { header: string; body: string } | null => {
  const trimmed = rawArg.trim();
  if (!trimmed) return null;
  const openClosure = trimmed.indexOf('{:');
  if (openClosure >= 0) {
    const closeClosure = trimmed.lastIndexOf(':}');
    if (closeClosure > openClosure + 1) {
      const header = trimmed.slice(0, openClosure).trim();
      const body = trimmed.slice(openClosure + 2, closeClosure).trim();
      if (header && body) return { header, body };
    }
  }
  // 兼容 ST 1.18 引号循环体语法：/while left rule right "/decvar hp 1"
  const quoteMatch = trimmed.match(/^([\s\S]+?)\s+"([\s\S]+)"$/);
  if (quoteMatch) {
    return { header: quoteMatch[1].trim(), body: quoteMatch[2].trim() };
  }
  return null;
};

const MAX_WHILE_ITERATIONS = 20;

const readOwnVar = (record: Record<string, string>, key: string): string | undefined => (
  Object.prototype.hasOwnProperty.call(record, key) && typeof record[key] === 'string'
    ? record[key]
    : undefined
);

const interpolateStepText = (
  text: string,
  state: ScriptRuntimeState,
  host: TavernSlashScriptHost,
): string => {
  if (!text.includes('{{')) return text;
  const chatVars = host.getVariables();
  const globalVars = loadGlobalTavernVariables();
  // 单遍屏蔽 {{pipe}} / {{roll_text}} 防止管道文本包含 {{getglobalvar::...}} 时被二次宏展开泄露数据
  const pipeTokens: string[] = [];
  const shielded = text.replace(/\{\{(pipe|roll_text)\}\}/gi, (_full, kind: string) => {
    const val = kind.toLowerCase() === 'pipe' ? state.pipe : (state.lastRollFormatted || state.pipe);
    const idx = pipeTokens.push(val) - 1;
    return `\uE000STPIPE_${idx}\uE001`;
  });
  const mergedVars: TavernVariableMap = { ...chatVars, ...state.locals };
  const expanded = expandTavernMacros(shielded, {
    char: host.charName || '角色',
    user: host.userName || '旅人',
    variables: mergedVars,
    globalVariables: globalVars,
  });
  if (pipeTokens.length === 0) return expanded;
  return expanded.replace(/\uE000STPIPE_(\d+)\uE001/g, (_m, idxStr: string) => pipeTokens[Number(idxStr)] ?? '');
};

const runPipelineSegments = async (
  script: string,
  state: ScriptRuntimeState,
  host: TavernSlashScriptHost,
  depth: number,
  isTopLevelSinglePipeline: boolean,
): Promise<boolean> => {
  if (depth > MAX_STSCRIPT_DEPTH) {
    state.abortedReason = `脚本嵌套超过最大深度 (${MAX_STSCRIPT_DEPTH})`;
    return false;
  }

  const segments = splitStScriptPipelineDetailed(script);
  if (segments.length === 0) return false;
  let anyHandled = false;

  for (let segIdx = 0; segIdx < segments.length; segIdx += 1) {
    if (state.abortedReason || state.breakLoop || state.returned) break;
    if (state.steps >= MAX_STSCRIPT_STEPS) {
      state.abortedReason = `脚本执行步数已达安全上限 (${MAX_STSCRIPT_STEPS})`;
      break;
    }
    const segObj = segments[segIdx];
    if (segObj.breakPipe) {
      state.pipe = '';
    }
    const rawSeg = segObj.text;
    // Wave 60: 支持独立一等闭包块 {: ... :} 直接执行
    if (rawSeg.startsWith('{:') && rawSeg.endsWith(':}')) {
      anyHandled = true;
      state.steps += 1;
      const inner = rawSeg.slice(2, -2).trim();
      if (inner) {
        const { defaults, executable } = parseClosureHeaderParams(inner);
        const savedLocals: Record<string, string | undefined> = {};
        for (const [k, v] of Object.entries(defaults)) {
          savedLocals[k] = state.locals[k];
          state.locals[k] = interpolateStepText(v, state, host);
        }
        if (executable) {
          await runPipelineSegments(executable, state, host, depth + 1, false);
        }
        for (const [k, prev] of Object.entries(savedLocals)) {
          if (prev === undefined) delete state.locals[k];
          else state.locals[k] = prev;
        }
      }
      continue;
    }
    const normalizedSeg = /^\/:\s*\S+/.test(rawSeg)
      ? `/run ${rawSeg.replace(/^\/:\s*/, '')}`
      : rawSeg;
    const cmdMatch = normalizedSeg.match(/^\/([a-zA-Z][a-zA-Z0-9-]*)(?:\s+([\s\S]*))?$/);
    if (!cmdMatch) {
      if (anyHandled) {
        // 管道中的裸文本默认视作 /pass
        state.pipe = interpolateStepText(rawSeg, state, host);
        continue;
      }
      return false;
    }

    const cmd = cmdMatch[1].toLowerCase();
    if (!KNOWN_STSCRIPT_COMMANDS.has(cmd)) {
      if (segIdx === 0 && !anyHandled) return false;
      continue;
    }
    anyHandled = true;
    state.steps += 1;

    const rawArg = (cmdMatch[2] || '').trim();
    const isStandaloneSingle = isTopLevelSinglePipeline && segments.length === 1;

    // `/if` 需要延迟插值分支块，仅对头部求值
    if (cmd === 'if') {
      const blocks = parseIfCommandBlocks(rawArg);
      if (!blocks) {
        host.notice('用法错误：/if 条件 {: 分支脚本 :} else {: 备选脚本 :}');
        continue;
      }
      const headerInterpolated = interpolateStepText(blocks.header, state, host);
      const condResult = evaluateConditionHeader(headerInterpolated, state);
      const chosen = condResult ? blocks.thenBlock : blocks.elseBlock;
      if (chosen) {
        await runPipelineSegments(chosen, state, host, depth + 1, false);
      }
      continue;
    }

    // ST 1.18 `/while`：支持 {: 循环体 :} 或 "..." 引号体，内置 20 次安全迭代上限与 /break 跳出
    if (cmd === 'while') {
      const parsedWhile = parseWhileCommand(rawArg);
      if (!parsedWhile) {
        host.notice('用法错误：/while 条件 {: 循环脚本 :} 或 /while 条件 "循环脚本"');
        continue;
      }
      for (let iter = 0; iter < MAX_WHILE_ITERATIONS; iter += 1) {
        if (state.abortedReason || state.returned || state.steps >= MAX_STSCRIPT_STEPS) break;
        const headerInterpolated = interpolateStepText(parsedWhile.header, state, host);
        if (!evaluateConditionHeader(headerInterpolated, state)) break;
        state.locals.whileIndex = String(iter);
        await runPipelineSegments(parsedWhile.body, state, host, depth + 1, false);
        if (state.breakLoop) {
          state.breakLoop = false;
          break;
        }
      }
      continue;
    }

    if (cmd === 'foreach') {
      const openClosure = rawArg.indexOf('{:');
      const closeClosure = openClosure >= 0 ? rawArg.lastIndexOf(':}') : -1;
      let sourceRaw = '';
      let body = '';
      if (openClosure >= 0 && closeClosure > openClosure + 1) {
        sourceRaw = rawArg.slice(0, openClosure).trim();
        body = rawArg.slice(openClosure + 2, closeClosure).trim();
      } else {
        const qMatch = rawArg.match(/^([\s\S]*?)\s*"([\s\S]+)"$/);
        if (qMatch) {
          sourceRaw = qMatch[1].trim();
          body = qMatch[2].trim();
        }
      }
      if (!body) {
        host.notice('用法错误：/foreach [JSON数组或对象] {: 循环脚本（可用 {{var::item}} 与 {{var::index}}） :}');
        continue;
      }
      const listRaw = sourceRaw ? interpolateStepText(sourceRaw, state, host).trim() : state.pipe.trim();
      const entries: Array<[string, string]> = [];
      if (listRaw) {
        try {
          const parsed = JSON.parse(listRaw);
          if (Array.isArray(parsed)) {
            parsed.slice(0, MAX_WHILE_ITERATIONS).forEach((val, idx) => {
              entries.push([String(idx), typeof val === 'string' ? val : JSON.stringify(val)]);
            });
          } else if (parsed && typeof parsed === 'object') {
            Object.entries(parsed as Record<string, unknown>).slice(0, MAX_WHILE_ITERATIONS).forEach(([k, val]) => {
              entries.push([k, typeof val === 'string' ? val : JSON.stringify(val)]);
            });
          }
        } catch {
          listRaw.split(/[,，\n]+/).map((s) => s.trim()).filter(Boolean).slice(0, MAX_WHILE_ITERATIONS).forEach((val, idx) => {
            entries.push([String(idx), val]);
          });
        }
      }
      const collected: string[] = [];
      for (const [idxKey, itemVal] of entries) {
        if (state.abortedReason || state.returned || state.steps >= MAX_STSCRIPT_STEPS) break;
        state.locals.index = idxKey;
        state.locals.item = itemVal;
        state.pipe = itemVal;
        await runPipelineSegments(body, state, host, depth + 1, false);
        if (state.breakLoop) {
          state.breakLoop = false;
          break;
        }
        collected.push(state.pipe);
      }
      if (!state.returned) {
        state.pipe = JSON.stringify(collected);
      }
      continue;
    }

    // Wave 60: `/let` / `/var` 若赋值对象为 `{: ... :}` 闭包，跳过提前插值原样保存闭包体
    if ((cmd === 'let' || cmd === 'var') && rawArg.includes('{:') && rawArg.includes(':}')) {
      const closureLetMatch = rawArg.match(/^(?:key=)?([a-zA-Z_][a-zA-Z0-9_-]*)\s*(?:=|\s+)\s*(\{:[\s\S]*?:\})\s*$/);
      if (closureLetMatch) {
        state.locals[closureLetMatch[1]] = closureLetMatch[2];
        state.pipe = closureLetMatch[2];
        continue;
      }
    }

    // Wave 60: STscript 集合高阶命令 `/filter`、`/find` 与数组闭包版 `/map`
    if (cmd === 'filter' || cmd === 'find' || (cmd === 'map' && rawArg.includes('{:') && rawArg.includes(':}'))) {
      const parsed = parseClosureSourceAndBody(rawArg);
      if (!parsed || !parsed.body) {
        host.notice(`用法错误：/${cmd} [JSON数组] {: 闭包脚本（可用 {{var::item}} / {{var::index}}） :}`);
        continue;
      }
      const listRaw = parsed.sourceRaw ? interpolateStepText(parsed.sourceRaw, state, host).trim() : state.pipe.trim();
      const entries = parseListEntriesForCollectionCmd(listRaw);
      const outArr: string[] = [];
      let foundVal = '';
      for (const [idxKey, itemVal] of entries) {
        if (state.abortedReason || state.returned || state.steps >= MAX_STSCRIPT_STEPS) break;
        state.locals.index = idxKey;
        state.locals.item = itemVal;
        state.pipe = itemVal;
        await runPipelineSegments(parsed.body, state, host, depth + 1, false);
        if (state.breakLoop) {
          state.breakLoop = false;
          break;
        }
        if (cmd === 'map') {
          outArr.push(state.pipe);
        } else if (cmd === 'filter') {
          if (isStScriptTruthy(state.pipe)) outArr.push(itemVal);
        } else if (cmd === 'find') {
          if (isStScriptTruthy(state.pipe)) {
            foundVal = itemVal;
            break;
          }
        }
      }
      if (!state.returned) {
        state.pipe = cmd === 'find' ? foundVal : JSON.stringify(outArr);
      }
      continue;
    }

    const arg = interpolateStepText(rawArg, state, host);

    switch (cmd) {
      case 'help':
        host.notice(TAVERN_SLASH_COMMANDS_HELP);
        state.pipe = TAVERN_SLASH_COMMANDS_HELP;
        break;

      case 'pass':
        state.pipe = stripSurroundingQuotes(arg);
        break;

      case 'echo': {
        const msg = stripSurroundingQuotes(arg) || state.pipe;
        if (msg) host.notice(msg);
        state.pipe = msg;
        break;
      }

      case 'let':
      case 'var': {
        const kv = parseKeyValArg(arg, state.pipe);
        if (kv) {
          state.locals[kv.key] = kv.value;
          state.pipe = kv.value;
        }
        break;
      }

      case 'setvar': {
        const { named, positional } = parseNamedArgsAndRest(arg, new Set(['key', 'index', 'as']));
        if (named.index !== undefined) {
          const key = (named.key || positional.split(/\s+/)[0] || '').trim();
          const valRaw = named.key
            ? (positional ? stripSurroundingQuotes(positional) : state.pipe)
            : (positional.replace(/^[^\s]+\s*/, '') ? stripSurroundingQuotes(positional.replace(/^[^\s]+\s*/, '')) : state.pipe);
          if (key && !['__proto__', 'constructor', 'prototype'].includes(key)) {
            const curRaw = readOwnVar(host.getVariables(), key) ?? '';
            const idxSpec = stripSurroundingQuotes(named.index).trim();
            try {
              const parsed = curRaw.trim() ? JSON.parse(curRaw) : (/^-?\d+$/.test(idxSpec) ? [] : {});
              if (Array.isArray(parsed) && /^-?\d+$/.test(idxSpec)) {
                const i = Number(idxSpec);
                const targetIdx = i < 0 ? Math.max(0, parsed.length + i) : i;
                parsed[targetIdx] = valRaw;
                host.updateVariables({ [key]: JSON.stringify(parsed) });
                state.pipe = valRaw;
              } else if (parsed && typeof parsed === 'object' && !Array.isArray(parsed) && !['__proto__', 'constructor', 'prototype'].includes(idxSpec)) {
                (parsed as Record<string, unknown>)[idxSpec] = valRaw;
                host.updateVariables({ [key]: JSON.stringify(parsed) });
                state.pipe = valRaw;
              }
            } catch {
              const fallbackObj: unknown[] | Record<string, unknown> = /^-?\d+$/.test(idxSpec) ? [] : {};
              if (Array.isArray(fallbackObj)) fallbackObj[Math.max(0, Number(idxSpec))] = valRaw;
              else if (!['__proto__', 'constructor', 'prototype'].includes(idxSpec)) fallbackObj[idxSpec] = valRaw;
              host.updateVariables({ [key]: JSON.stringify(fallbackObj) });
              state.pipe = valRaw;
            }
          }
          break;
        }
        const kv = parseKeyValArg(arg, state.pipe);
        if (kv) {
          host.updateVariables({ [kv.key]: kv.value });
          state.pipe = kv.value;
          if (isStandaloneSingle) host.notice(`已设置变量 ${kv.key} = ${kv.value}`);
        }
        break;
      }

      case 'getvar': {
        const { named, positional } = parseNamedArgsAndRest(arg, new Set(['key', 'index']));
        const key = (named.key || positional.split(/\s+/)[0] || '').trim();
        if (key) {
          const val = readOwnVar(host.getVariables(), key);
          if (val !== undefined && named.index !== undefined) {
            const idxSpec = stripSurroundingQuotes(named.index).trim();
            let resolved = '';
            try {
              const parsed = JSON.parse(val);
              if (Array.isArray(parsed) && /^-?\d+$/.test(idxSpec)) {
                const i = Number(idxSpec);
                const el = parsed[i < 0 ? parsed.length + i : i];
                resolved = el === undefined || el === null ? '' : (typeof el === 'object' ? JSON.stringify(el) : String(el));
              } else if (parsed && typeof parsed === 'object' && Object.prototype.hasOwnProperty.call(parsed, idxSpec)) {
                const el = (parsed as Record<string, unknown>)[idxSpec];
                resolved = el === undefined || el === null ? '' : (typeof el === 'object' ? JSON.stringify(el) : String(el));
              }
            } catch {}
            state.pipe = resolved;
          } else {
            state.pipe = val !== undefined ? val : '';
          }
          if (isStandaloneSingle) {
            host.notice(val !== undefined ? `${key} = ${state.pipe}` : `变量 ${key} 未定义`);
          }
        }
        break;
      }

      case 'delvar': {
        const { named, positional } = parseNamedArgsAndRest(arg);
        const key = (named.key || positional.split(/\s+/)[0] || '').trim();
        if (key) {
          host.updateVariables({ [key]: null });
          state.pipe = '';
          if (isStandaloneSingle) host.notice(`已删除变量 ${key}`);
        }
        break;
      }

      case 'addvar':
      case 'incvar':
      case 'decvar': {
        const { named, positional } = parseNamedArgsAndRest(arg);
        let key = (named.key || '').trim();
        let restVal = positional;
        if (!key) {
          const splitMatch = positional.match(/^([^\s]+)(?:\s+([\s\S]*))?$/);
          if (splitMatch) {
            key = splitMatch[1].trim();
            restVal = (splitMatch[2] ?? '').trim();
          }
        }
        if (!key || key === '__proto__' || key === 'constructor' || key === 'prototype') break;
        const deltaRaw = restVal !== ''
          ? stripSurroundingQuotes(restVal)
          : (cmd === 'addvar' && state.pipe !== '' ? state.pipe : '1');
        const currentVal = readOwnVar(host.getVariables(), key) ?? '';
        const curTrim = currentVal.trim();
        const deltaTrim = deltaRaw.trim();
        const currentNum = curTrim === '' ? 0 : Number(curTrim);
        const deltaNum = deltaTrim === '' ? NaN : Number(deltaTrim);
        if (cmd === 'addvar' && (!Number.isFinite(deltaNum) || !Number.isFinite(currentNum))) {
          const nextStr = `${currentVal}${deltaRaw}`;
          host.updateVariables({ [key]: nextStr });
          state.pipe = nextStr;
        } else {
          const base = Number.isFinite(currentNum) ? currentNum : 0;
          const step = Number.isFinite(deltaNum) ? deltaNum : 1;
          const nextNum = cmd === 'decvar' ? base - step : base + step;
          const nextStr = String(Math.round(nextNum * 10000) / 10000);
          host.updateVariables({ [key]: nextStr });
          state.pipe = nextStr;
        }
        if (isStandaloneSingle) host.notice(`变量 ${key} 已更新为 ${state.pipe}`);
        break;
      }

      case 'flushvar': {
        const { named, positional } = parseNamedArgsAndRest(arg);
        const targetKey = stripSurroundingQuotes(named.key || positional.split(/\s+/)[0] || '').trim();
        if (targetKey) {
          host.updateVariables({ [targetKey]: null });
          state.pipe = '';
          if (isStandaloneSingle) host.notice(`已清除变量 ${targetKey}`);
          break;
        }
        if (host.flushVariables) {
          host.flushVariables();
        } else {
          const clearPatch: Record<string, null> = {};
          for (const k of Object.keys(host.getVariables())) clearPatch[k] = null;
          host.updateVariables(clearPatch);
        }
        state.pipe = '';
        if (isStandaloneSingle) host.notice('已清空当前分支全部变量');
        break;
      }

      case 'setglobalvar': {
        const kv = parseKeyValArg(arg, state.pipe);
        if (kv) {
          const next = mergeTavernVariables(loadGlobalTavernVariables(), { [kv.key]: kv.value });
          saveGlobalTavernVariables(next);
          state.pipe = kv.value;
          if (isStandaloneSingle) host.notice(`已设置全局变量 ${kv.key} = ${kv.value}`);
        }
        break;
      }

      case 'getglobalvar': {
        const { named, positional } = parseNamedArgsAndRest(arg);
        const key = (named.key || positional.split(/\s+/)[0] || '').trim();
        if (key) {
          const val = readOwnVar(loadGlobalTavernVariables(), key);
          state.pipe = val !== undefined ? val : '';
          if (isStandaloneSingle) host.notice(val !== undefined ? `全局 ${key} = ${val}` : `全局变量 ${key} 未定义`);
        }
        break;
      }

      case 'roll': {
        const rolled = evaluateTavernDiceRoll(arg || '1d20', host.rng);
        if (!rolled) {
          host.notice('骰子格式无效，请使用如 /roll 1d20 或 /roll 2d6+3');
          state.pipe = '';
          break;
        }
        state.lastRollFormatted = rolled.formatted;
        state.pipe = String(rolled.total);
        if (isStandaloneSingle) {
          await host.sendMessage(rolled.formatted);
        }
        break;
      }

      case 'add':
      case 'sub':
      case 'mul':
      case 'div':
      case 'max':
      case 'min': {
        const nums = arg.split(/[\s,]+/).filter(Boolean).map(Number).filter((n) => Number.isFinite(n));
        if (nums.length === 1 && Number.isFinite(Number(state.pipe)) && state.pipe !== '') {
          nums.unshift(Number(state.pipe));
        }
        if (nums.length === 0) break;
        let result = nums[0];
        for (let i = 1; i < nums.length; i += 1) {
          if (cmd === 'add') result += nums[i];
          else if (cmd === 'sub') result -= nums[i];
          else if (cmd === 'mul') result *= nums[i];
          else if (cmd === 'div') result = nums[i] === 0 ? 0 : result / nums[i];
          else if (cmd === 'max') result = Math.max(result, nums[i]);
          else if (cmd === 'min') result = Math.min(result, nums[i]);
        }
        state.pipe = String(Math.round(result * 10000) / 10000);
        if (isStandaloneSingle) host.notice(`计算结果：${state.pipe}`);
        break;
      }

      case 'rand': {
        const rng = host.rng || Math.random;
        const { named, positional } = parseNamedArgsAndRest(arg);
        if (named.from !== undefined || named.to !== undefined) {
          const from = Number.isFinite(Number(named.from)) ? Math.round(Number(named.from)) : 1;
          const to = Number.isFinite(Number(named.to)) ? Math.round(Number(named.to)) : 100;
          const lo = Math.min(from, to);
          const hi = Math.max(from, to);
          state.pipe = String(Math.floor(Math.min(0.9999999, Math.max(0, rng())) * (hi - lo + 1)) + lo);
        } else {
          const items = positional.split(/[,，|]+/).map((s) => s.trim()).filter(Boolean);
          if (items.length > 0) {
            state.pipe = items[Math.floor(Math.min(0.9999999, Math.max(0, rng())) * items.length)];
          }
        }
        if (isStandaloneSingle && state.pipe) host.notice(`随机抽取：${state.pipe}`);
        break;
      }

      case 'sys':
      case 'narrate': {
        const text = stripSurroundingQuotes(arg) || state.pipe;
        if (text) {
          const error = await host.insertSystemNote(text);
          if (typeof error === 'string' && error) {
            state.abortedReason = error;
            state.pipe = '';
          } else {
            state.pipe = text;
          }
        }
        break;
      }

      case 'send': {
        const text = stripSurroundingQuotes(arg) || state.pipe;
        if (text) {
          state.pipe = text;
          state.locals.__sentInPipeline = '1';
          await host.sendMessage(text);
        }
        break;
      }

      case 'trigger': {
        const target = stripSurroundingQuotes(arg).trim();
        if (target && host.triggerGroupMember) {
          const res = await host.triggerGroupMember(target);
          state.pipe = res;
          if (isStandaloneSingle && res) host.notice(res);
          break;
        }
        // SillyTavern / 像素酒馆选项按钮常用 `/send 选项文本|/trigger`：
        // 若本条管道刚刚执行过 `/send`，`host.sendMessage` 已自动触发模型回复，此处静默放行避免重复触发。
        if (state.locals.__sentInPipeline !== '1') {
          await host.continueLast();
        }
        break;
      }

      case 'impersonate':
      case 'imp': {
        await host.impersonate(stripSurroundingQuotes(arg));
        break;
      }

      case 'continue':
      case 'cont': {
        await host.continueLast();
        break;
      }

      case 'gen':
      case 'genraw': {
        const { named, positional } = parseNamedArgsAndRest(arg, new Set(['system', 'prefill', 'stop', 'length', 'as', 'lock', 'instruct', 'quiet']));
        const prompt = stripSurroundingQuotes(positional) || state.pipe;
        if (!prompt || !host.generateQuiet) {
          if (!host.generateQuiet) host.notice('当前场景不支持静默生成 /gen');
          break;
        }
        const parsedLen = named.length !== undefined ? Number(named.length) : NaN;
        const parsedStop = named.stop
          ? (() => {
              const s = stripSurroundingQuotes(named.stop).trim();
              if (!s) return undefined;
              if (s.startsWith('[')) {
                try {
                  const arr = JSON.parse(s);
                  if (Array.isArray(arr)) return arr.map(String).filter(Boolean).slice(0, 8);
                } catch {}
              }
              return [s];
            })()
          : undefined;
        const generated = await host.generateQuiet(prompt, {
          raw: cmd === 'genraw',
          ...(named.system ? { system: stripSurroundingQuotes(named.system) } : {}),
          ...(named.prefill ? { prefill: stripSurroundingQuotes(named.prefill) } : {}),
          ...(parsedStop && parsedStop.length > 0 ? { stop: parsedStop } : {}),
          ...(Number.isFinite(parsedLen) && parsedLen > 0 ? { length: Math.min(8192, Math.max(16, Math.round(parsedLen))) } : {}),
          ...(named.as ? { as: stripSurroundingQuotes(named.as) } : {}),
          ...(named.lock === 'on' || named.lock === 'true' ? { lock: true } : {}),
        });
        state.pipe = generated;
        if (isStandaloneSingle && generated) host.notice(`静默生成完成：${generated.slice(0, 120)}`);
        break;
      }

      case 'hide':
      case 'unhide': {
        const { named, positional } = parseNamedArgsAndRest(arg, new Set(['id', 'index']));
        const targetRaw = (named.id ?? named.index ?? '').trim();
        if (targetRaw !== '' && host.setHideRange) {
          const singleIdx = Number(targetRaw);
          if (Number.isInteger(singleIdx) && singleIdx >= 0) {
            host.setHideRange(singleIdx, singleIdx, cmd === 'hide');
            state.pipe = String(singleIdx);
            break;
          }
        }
        const rangeMatch = positional.trim().match(/^(\d+)\s*(?:-|\.\.)\s*(\d+)$/);
        if (rangeMatch && host.setHideRange) {
          const startIdx = Math.max(0, Number(rangeMatch[1]));
          const endIdx = Math.max(startIdx, Number(rangeMatch[2]));
          host.setHideRange(startIdx, endIdx, cmd === 'hide');
          state.pipe = `${startIdx}-${endIdx}`;
          break;
        }
        const n = Number(positional.trim());
        if (positional.trim() === '0' && host.setHideRange) {
          // ST `/hide 0` 隐藏第 0 楼（开场白），不再误伤最后 1 条消息
          host.setHideRange(0, 0, cmd === 'hide');
          state.pipe = '0';
          break;
        }
        const count = Number.isInteger(n) && n >= 1 ? Math.min(50, n) : 1;
        host.setHideRecent(count, cmd === 'hide');
        break;
      }

      case 'cut': {
        const idx = Number(arg.trim());
        if (!Number.isInteger(idx) || idx < 0) {
          host.notice('用法：/cut <起始楼层号>（从 0 开始，删除该楼及之后的全部消息）');
          break;
        }
        if (host.cutFromIndex) {
          await host.cutFromIndex(idx);
        } else {
          host.notice('当前场景不支持 /cut 裁剪消息');
        }
        break;
      }

      case 'del': {
        const n = Number(arg.trim());
        const count = Number.isInteger(n) && n >= 1 ? Math.min(50, n) : 1;
        if (host.deleteRecent) {
          await host.deleteRecent(count);
        } else {
          host.notice('当前场景不支持 /del 删除消息');
        }
        break;
      }

      case 'inject': {
        const { named, positional } = parseNamedArgsAndRest(
          arg,
          new Set(['id', 'position', 'depth', 'role', 'ephemeral', 'scan']),
        );
        const text = stripSurroundingQuotes(positional) || state.pipe;
        const posRaw = (named.position || 'chat').toLowerCase();
        const position: TavernPromptInjection['position'] = posRaw === 'before'
          ? 'before'
          : posRaw === 'after'
            ? 'after'
            : posRaw === 'none'
              ? 'none'
              : 'in_chat';
        const roleRaw = (named.role || 'system').toLowerCase();
        const role: TavernPromptInjection['role'] = roleRaw === 'user' || roleRaw === 'assistant' ? roleRaw : 'system';
        const depth = Number.isFinite(Number(named.depth)) ? Math.round(Number(named.depth)) : 0;
        const ephemeral = named.ephemeral === 'true' || named.ephemeral === '1';
        const scan = named.scan === 'true' || named.scan === '1';
        const id = named.id || `inj_${Date.now().toString(36)}`;
        const sessionKey = host.sessionKey || host.charName || 'default';
        const saved = setTavernPromptInjection(sessionKey, { id, text, position, depth, role, ephemeral, scan });
        state.pipe = saved.text;
        if (isStandaloneSingle) {
          host.notice(saved.text
            ? `已注入临时规则 [${saved.id}]（${saved.position === 'in_chat' ? `@D${saved.depth}` : saved.position}${saved.ephemeral ? '·单轮' : ''}）`
            : `已清除空注入 [${saved.id}]`);
        }
        break;
      }

      case 'flushinject':
      case 'flushinjects': {
        const sessionKey = host.sessionKey || host.charName || 'default';
        const { named, positional } = parseNamedArgsAndRest(arg);
        const targetId = (named.id || stripSurroundingQuotes(positional)).trim();
        const removed = flushTavernPromptInjections(sessionKey, targetId || undefined);
        state.pipe = String(removed);
        if (isStandaloneSingle) {
          host.notice(targetId ? `已清除注入 [${targetId}]（移除 ${removed} 条）` : `已清空全部 /inject 临时注入（${removed} 条）`);
        }
        break;
      }

      case 'listinjects': {
        const sessionKey = host.sessionKey || host.charName || 'default';
        const list = getTavernPromptInjections(sessionKey);
        const summary = list.length === 0
          ? '当前无生效的 /inject 注入'
          : list.map((it) => `[${it.id}] (${it.position === 'in_chat' ? `@D${it.depth}` : it.position}${it.ephemeral ? '·单轮' : ''}): ${it.text.slice(0, 60)}`).join('\n');
        state.pipe = summary;
        if (isStandaloneSingle) host.notice(summary);
        break;
      }

      case 'addglobalvar':
      case 'incglobalvar':
      case 'decglobalvar': {
        const gvars = loadGlobalTavernVariables();
        const { named, positional } = parseNamedArgsAndRest(arg);
        let key = (named.key || '').trim();
        let restVal = positional;
        if (!key) {
          const splitMatch = positional.match(/^([^\s]+)(?:\s+([\s\S]*))?$/);
          if (splitMatch) {
            key = splitMatch[1].trim();
            restVal = (splitMatch[2] ?? '').trim();
          }
        }
        if (!key || key === '__proto__' || key === 'constructor' || key === 'prototype') break;
        const deltaRaw = restVal !== ''
          ? stripSurroundingQuotes(restVal)
          : (cmd === 'addglobalvar' && state.pipe !== '' ? state.pipe : '1');
        const currentVal = readOwnVar(gvars, key) ?? '';
        const curTrim = currentVal.trim();
        const deltaTrim = deltaRaw.trim();
        const curNum = curTrim === '' ? 0 : Number(curTrim);
        const deltaNum = deltaTrim === '' ? NaN : Number(deltaTrim);
        let nextVal: string;
        if (cmd === 'addglobalvar' && (!Number.isFinite(deltaNum) || !Number.isFinite(curNum))) {
          nextVal = `${currentVal}${deltaRaw}`;
        } else {
          const base = Number.isFinite(curNum) ? curNum : 0;
          const step = Number.isFinite(deltaNum) ? deltaNum : 1;
          const nextNum = cmd === 'decglobalvar' ? base - step : base + step;
          nextVal = String(Math.round(nextNum * 10000) / 10000);
        }
        gvars[key] = nextVal;
        saveGlobalTavernVariables(gvars);
        state.pipe = nextVal;
        if (isStandaloneSingle) host.notice(`全局变量 ${key} = ${nextVal}`);
        break;
      }

      case 'flushglobalvar': {
        const gvars = loadGlobalTavernVariables();
        const { named, positional } = parseNamedArgsAndRest(arg);
        const key = (named.key || positional.split(/\s+/)[0] || '').trim();
        if (key) {
          delete gvars[key];
          saveGlobalTavernVariables(gvars);
          if (isStandaloneSingle) host.notice(`已删除全局变量：${key}`);
        } else {
          saveGlobalTavernVariables({});
          if (isStandaloneSingle) host.notice('已清空全部跨角色全局变量');
        }
        state.pipe = '';
        break;
      }

      case 'setinput': {
        const val = stripSurroundingQuotes(arg) || state.pipe;
        state.pipe = val;
        if (host.setInput) host.setInput(val);
        else host.notice(`输入框已设为：${val.slice(0, 80)}`);
        break;
      }

      case 'speak': {
        const val = stripSurroundingQuotes(arg) || state.pipe;
        state.pipe = val;
        if (val && host.speakText) host.speakText(val);
        break;
      }

      case 'bias': {
        const nextBias = stripSurroundingQuotes(arg).trim();
        if (host.setBias) {
          host.setBias(nextBias);
        }
        state.pipe = nextBias;
        if (isStandaloneSingle) {
          host.notice(nextBias ? `已设置回复开头引导：${nextBias.slice(0, 60)}` : '已清空回复开头引导 (Bias)');
        }
        break;
      }

      case 'note': {
        const nextNote = stripSurroundingQuotes(arg).trim();
        if (!nextNote) {
          const currentNote = host.getNotepad ? host.getNotepad() : '';
          state.pipe = currentNote;
          if (isStandaloneSingle) {
            host.notice(currentNote ? `当前剧情便签：${currentNote.slice(0, 120)}` : '当前剧情便签本为空');
          }
        } else {
          if (host.setNotepad) host.setNotepad(nextNote);
          state.pipe = nextNote;
          if (isStandaloneSingle) {
            host.notice(`已更新剧情便签本（${nextNote.length} 字）`);
          }
        }
        break;
      }

      case 'an':
      case 'authornote': {
        const nextAn = stripSurroundingQuotes(arg).trim();
        if (!nextAn) {
          const currentAn = host.getAuthorNote ? host.getAuthorNote() : '';
          state.pipe = currentAn;
          if (isStandaloneSingle) {
            host.notice(currentAn ? `当前作者注释：${currentAn.slice(0, 120)}` : '当前作者注释为空');
          }
        } else {
          if (host.setAuthorNote) host.setAuthorNote(nextAn);
          state.pipe = nextAn;
          if (isStandaloneSingle) {
            host.notice(`已更新并启用作者注释（${nextAn.length} 字）`);
          }
        }
        break;
      }

      case 'branch': {
        const branchName = stripSurroundingQuotes(arg).trim() || undefined;
        if (host.createBranch) {
          await host.createBranch(branchName);
        } else if (isStandaloneSingle) {
          host.notice('当前场景暂不支持快捷分叉分支');
        }
        state.pipe = branchName || 'branched';
        break;
      }

      case 'summarize': {
        if (host.triggerSummarize) {
          await host.triggerSummarize();
        } else if (isStandaloneSingle) {
          host.notice('当前场景暂不支持快捷触发长期记忆总结');
        }
        state.pipe = 'summarized';
        break;
      }

      case 'preset': {
        const query = stripSurroundingQuotes(arg).trim();
        const res = host.switchPreset ? host.switchPreset(query) : '';
        state.pipe = res;
        if (isStandaloneSingle && res) host.notice(res);
        break;
      }

      case 'temp':
      case 'maxtokens':
      case 'topp': {
        const paramMap: Record<'temp' | 'maxtokens' | 'topp', 'temperature' | 'maxTokens' | 'topP'> = {
          temp: 'temperature',
          maxtokens: 'maxTokens',
          topp: 'topP',
        };
        const rawNum = stripSurroundingQuotes(arg).trim();
        const parsedVal = rawNum ? Number(rawNum) : undefined;
        const val = parsedVal !== undefined && Number.isFinite(parsedVal) ? parsedVal : undefined;
        const res = host.updateGenerationParam ? host.updateGenerationParam(paramMap[cmd], val) : '';
        state.pipe = res;
        if (isStandaloneSingle && res) host.notice(res);
        break;
      }

      case 'listvar': {
        const localEntries = Object.entries(host.getVariables());
        const globalEntries = Object.entries(loadGlobalTavernVariables());
        const lines: string[] = [];
        if (localEntries.length > 0) {
          lines.push(`局部变量(${localEntries.length}): ${localEntries.map(([k, v]) => `${k}=${String(v).slice(0, 30)}`).join(', ')}`);
        }
        if (globalEntries.length > 0) {
          lines.push(`全局变量(${globalEntries.length}): ${globalEntries.map(([k, v]) => `${k}=${String(v).slice(0, 30)}`).join(', ')}`);
        }
        const summary = lines.length > 0 ? lines.join(' | ') : '当前没有已保存的变量';
        state.pipe = summary;
        if (isStandaloneSingle) host.notice(summary);
        break;
      }

      case 'popup': {
        const val = stripSurroundingQuotes(arg) || state.pipe;
        state.pipe = val;
        if (val) {
          if (host.popup) host.popup(val);
          else host.notice(val);
        }
        break;
      }

      case 'len': {
        const src = stripSurroundingQuotes(arg) || state.pipe;
        let lenVal = src.length;
        const trimmedSrc = src.trim();
        if (trimmedSrc.startsWith('[') || trimmedSrc.startsWith('{')) {
          try {
            const parsed = JSON.parse(trimmedSrc);
            if (Array.isArray(parsed)) lenVal = parsed.length;
            else if (parsed && typeof parsed === 'object') lenVal = Object.keys(parsed as Record<string, unknown>).length;
          } catch { /* fall back to string length */ }
        }
        state.pipe = String(lenVal);
        if (isStandaloneSingle) host.notice(`长度：${state.pipe}`);
        break;
      }

      case 'getat': {
        const { named, positional } = parseNamedArgsAndRest(arg, new Set(['index', 'key']));
        const idxKey = named.index ?? named.key ?? positional.split(/\s+/)[0] ?? '';
        const jsonSrc = (named.index !== undefined || named.key !== undefined)
          ? (stripSurroundingQuotes(positional) || state.pipe)
          : (stripSurroundingQuotes(positional.slice(idxKey.length).trim()) || state.pipe);
        try {
          const parsed = JSON.parse(jsonSrc);
          if (Array.isArray(parsed)) {
            const n = Number(idxKey);
            const resolved = Number.isInteger(n) ? (n < 0 ? parsed.length + n : n) : -1;
            const item = resolved >= 0 && resolved < parsed.length ? parsed[resolved] : undefined;
            state.pipe = item === undefined ? '' : (typeof item === 'string' ? item : JSON.stringify(item));
          } else if (parsed && typeof parsed === 'object' && Object.prototype.hasOwnProperty.call(parsed, idxKey)) {
            const item = (parsed as Record<string, unknown>)[idxKey];
            state.pipe = item === undefined ? '' : (typeof item === 'string' ? item : JSON.stringify(item));
          } else {
            state.pipe = '';
          }
        } catch {
          state.pipe = '';
        }
        break;
      }

      case 'setat': {
        const { named, positional } = parseNamedArgsAndRest(arg, new Set(['index', 'key', 'value']));
        const idxKey = named.index ?? named.key ?? '';
        const newValRaw = named.value ?? '';
        const jsonSrc = stripSurroundingQuotes(positional) || state.pipe;
        if (!idxKey) break;
        try {
          const parsed = JSON.parse(jsonSrc);
          let typedVal: unknown = newValRaw;
          if (/^(?:true|false|null|-?\d+(?:\.\d+)?)$/.test(newValRaw.trim()) || newValRaw.trim().startsWith('[') || newValRaw.trim().startsWith('{')) {
            try { typedVal = JSON.parse(newValRaw); } catch { typedVal = newValRaw; }
          }
          if (Array.isArray(parsed)) {
            const n = Number(idxKey);
            if (Number.isInteger(n)) {
              const resolved = n < 0 ? parsed.length + n : n;
              if (resolved >= 0 && resolved <= parsed.length && resolved < 500) {
                parsed[resolved] = typedVal;
              }
            }
            state.pipe = JSON.stringify(parsed);
          } else if (parsed && typeof parsed === 'object' && idxKey !== '__proto__' && idxKey !== 'constructor' && idxKey !== 'prototype') {
            (parsed as Record<string, unknown>)[idxKey] = typedVal;
            state.pipe = JSON.stringify(parsed);
          }
        } catch { /* ignore invalid JSON */ }
        break;
      }

      case 're-test': {
        const { named, positional } = parseNamedArgsAndRest(arg, new Set(['find', 'pattern', 'regex']));
        const patternStr = named.find ?? named.pattern ?? named.regex ?? '';
        const source = stripSurroundingQuotes(positional) || state.pipe;
        const re = parseRegexPatternSpec(patternStr);
        state.pipe = re && re.test(source.slice(0, 50_000)) ? 'true' : 'false';
        break;
      }

      case 're-replace': {
        const { named, positional } = parseNamedArgsAndRest(arg, new Set(['find', 'pattern', 'regex', 'replace', 'with']));
        const patternStr = named.find ?? named.pattern ?? named.regex ?? '';
        const repl = named.replace ?? named.with ?? '';
        const source = stripSurroundingQuotes(positional) || state.pipe;
        const re = parseRegexPatternSpec(patternStr);
        state.pipe = re ? source.slice(0, 50_000).replace(re, repl) : source;
        break;
      }

      case 'trim': {
        state.pipe = (stripSurroundingQuotes(arg) || state.pipe).trim();
        break;
      }

      case 'lower': {
        state.pipe = (stripSurroundingQuotes(arg) || state.pipe).toLowerCase();
        break;
      }

      case 'upper': {
        state.pipe = (stripSurroundingQuotes(arg) || state.pipe).toUpperCase();
        break;
      }

      case 'replace': {
        const { named, positional } = parseNamedArgsAndRest(arg);
        const find = named.find ?? named.pattern ?? '';
        const repl = named.replace ?? named.with ?? '';
        const source = stripSurroundingQuotes(positional) || state.pipe;
        if (find) {
          state.pipe = source.split(find).join(repl);
        } else {
          const parts = positional.split(/\s+/);
          if (parts.length >= 2) {
            state.pipe = state.pipe.split(parts[0]).join(parts.slice(1).join(' '));
          }
        }
        break;
      }

      case 'split': {
        const { named, positional } = parseNamedArgsAndRest(arg);
        const sep = named.find ?? named.sep ?? ',';
        const src = stripSurroundingQuotes(positional) || state.pipe;
        state.pipe = JSON.stringify(src.split(sep).map((s) => s.trim()).filter(Boolean));
        break;
      }

      case 'join': {
        const { named, positional } = parseNamedArgsAndRest(arg);
        const glue = named.glue ?? named.sep ?? ', ';
        const src = stripSurroundingQuotes(positional) || state.pipe;
        try {
          const arr = JSON.parse(src);
          state.pipe = Array.isArray(arr) ? arr.map(String).join(glue) : src;
        } catch {
          state.pipe = src;
        }
        break;
      }

      case 'sort': {
        const { named, positional } = parseNamedArgsAndRest(arg, new Set(['order', 'numeric']));
        const src = stripSurroundingQuotes(positional) || state.pipe;
        const list = parseSlashStringList(src);
        const desc = String(named.order || '').toLowerCase() === 'desc';
        const numeric = String(named.numeric || '').toLowerCase() === 'true' || named.numeric === '1';
        const sorted = [...list].sort((a, b) => {
          const cmp = numeric
            ? (Number(a) || 0) - (Number(b) || 0)
            : a.localeCompare(b, 'zh-CN');
          return desc ? -cmp : cmp;
        });
        state.pipe = JSON.stringify(sorted);
        break;
      }

      case 'unique': {
        const src = stripSurroundingQuotes(arg) || state.pipe;
        const list = parseSlashStringList(src);
        state.pipe = JSON.stringify([...new Set(list)]);
        break;
      }

      case 'reverse': {
        const src = stripSurroundingQuotes(arg) || state.pipe;
        const list = parseSlashStringList(src);
        state.pipe = JSON.stringify([...list].reverse());
        break;
      }

      case 'slice': {
        const { named, positional } = parseNamedArgsAndRest(arg, new Set(['start', 'end']));
        const src = stripSurroundingQuotes(positional) || state.pipe;
        const list = parseSlashStringList(src);
        const start = named.start !== undefined && Number.isFinite(Number(named.start))
          ? Math.trunc(Number(named.start))
          : 0;
        const end = named.end !== undefined && Number.isFinite(Number(named.end))
          ? Math.trunc(Number(named.end))
          : undefined;
        state.pipe = JSON.stringify(list.slice(start, end));
        break;
      }

      case 'preset-list': {
        const { named } = parseNamedArgsAndRest(arg, new Set(['format']));
        const format = String(named.format || '').toLowerCase() === 'json' ? 'json' : 'text';
        if (host.listPresets) {
          const res = host.listPresets(format);
          state.pipe = res;
          if (isStandaloneSingle && res) host.notice(res);
        } else {
          host.notice('当前环境不支持 /preset-list');
        }
        break;
      }

      case 'world-list': {
        const { named } = parseNamedArgsAndRest(arg, new Set(['format']));
        const format = String(named.format || '').toLowerCase() === 'json' ? 'json' : 'text';
        if (host.listWorldbooks) {
          const res = host.listWorldbooks(format);
          state.pipe = res;
          if (isStandaloneSingle && res) host.notice(res);
        } else {
          host.notice('当前环境不支持 /world-list');
        }
        break;
      }

      case 'profile-list': {
        const { named } = parseNamedArgsAndRest(arg, new Set(['format']));
        const format = String(named.format || '').toLowerCase() === 'json' ? 'json' : 'text';
        if (host.listConnectionProfiles) {
          const res = host.listConnectionProfiles(format);
          state.pipe = res;
          if (isStandaloneSingle && res) host.notice(res);
        } else {
          host.notice('当前环境不支持 /profile-list');
        }
        break;
      }

      case 'hotkeys': {
        if (host.openHotkeysModal) {
          host.openHotkeysModal();
        } else {
          host.notice('快捷键：Ctrl+Enter 发送 · Alt+←/→ 切候选 · Ctrl+Shift+R 重摇 · Ctrl+Shift+C 续写 · Ctrl+B/I/U/K 格式');
        }
        break;
      }

      case 'delay': {
        const msRaw = Number(stripSurroundingQuotes(arg || state.pipe).trim());
        const ms = Number.isFinite(msRaw) ? Math.min(15_000, Math.max(0, Math.round(msRaw))) : 0;
        if (ms > 0) await new Promise<void>((resolve) => setTimeout(resolve, ms));
        break;
      }

      case 'times': {
        const m = rawArg.match(/^(\S+)\s+([\s\S]+)$/);
        if (m) {
          const countRaw = interpolateStepText(m[1], state, host).trim();
          const parsedCount = Number(countRaw);
          if (!Number.isInteger(parsedCount) || parsedCount <= 0) break;
          const count = Math.min(10, parsedCount);
          let sub = m[2].trim();
          if (sub.startsWith('{:') && sub.endsWith(':}')) {
            sub = sub.slice(2, -2).trim();
          }
          if (!sub) break;
          const results: string[] = [];
          for (let iter = 0; iter < count; iter += 1) {
            if (state.abortedReason || state.returned) break;
            state.locals.timesIndex = String(iter);
            await runPipelineSegments(sub, state, host, depth + 1, false);
            if (state.returned) break;
            if (state.pipe) results.push(state.pipe);
            if (state.breakLoop) {
              state.breakLoop = false;
              break;
            }
          }
          if (!state.returned && results.length > 0) state.pipe = results.join(', ');
          if (isStandaloneSingle && state.pipe) host.notice(state.pipe);
        }
        break;
      }

      case 'break': {
        const val = stripSurroundingQuotes(arg);
        if (val) state.pipe = val;
        state.breakLoop = true;
        break;
      }

      case 'return': {
        const val = stripSurroundingQuotes(arg);
        if (val) state.pipe = val;
        state.returned = true;
        break;
      }

      case 'count': {
        const explicitText = stripSurroundingQuotes(arg);
        const tokens = explicitText
          ? estimateTavernTokenCount(explicitText)
          : (host.countChatTokens ? host.countChatTokens() : estimateTavernTokenCount(state.pipe));
        state.pipe = String(Math.max(0, Math.round(tokens)));
        if (isStandaloneSingle) {
          host.notice(explicitText ? `文本估算约 ${state.pipe} tokens` : `当前对话估算约 ${state.pipe} tokens`);
        }
        break;
      }

      case 'copy': {
        const text = stripSurroundingQuotes(arg) || state.pipe;
        if (host.copyToClipboard) {
          await host.copyToClipboard(text);
        } else {
          host.notice('当前环境不支持复制命令');
        }
        state.pipe = text;
        break;
      }

      case 'imagine': {
        if (!host.imagineScene) {
          host.notice('当前环境不支持 /imagine 多模式画图');
          break;
        }
        const imgMsg = await host.imagineScene(stripSurroundingQuotes(arg) || state.pipe);
        state.pipe = typeof imgMsg === 'string' ? imgMsg : 'OK';
        if (isStandaloneSingle && state.pipe) host.notice(state.pipe);
        break;
      }

      case 'sd': {
        if (!host.imagineScene) {
          host.notice('当前环境不支持 /sd 语境生图');
          break;
        }
        const trimmed = stripSurroundingQuotes(arg || state.pipe || '').trim();
        const firstToken = trimmed.split(/\s+/)[0]?.toLowerCase() || '';
        const rest = trimmed.slice(firstToken.length).trim();
        const SD_MODE_PREFIX: Record<string, string> = {
          you: 'character portrait of {{char}}',
          face: 'close-up portrait of {{char}} face and expression',
          me: 'portrait of {{user}}',
          scene: 'cinematic environmental scene of current story setting',
          last: 'illustration depicting the latest story moment',
          raw: '',
        };
        const framedPrompt = Object.prototype.hasOwnProperty.call(SD_MODE_PREFIX, firstToken)
          ? [SD_MODE_PREFIX[firstToken], rest].filter(Boolean).join(', ')
          : (trimmed || 'cinematic illustration of the current scene');
        const imgMsg = await host.imagineScene(framedPrompt);
        state.pipe = typeof imgMsg === 'string' ? imgMsg : framedPrompt;
        if (isStandaloneSingle && state.pipe) host.notice(state.pipe);
        break;
      }

      case 'db-list':
      case 'db-get':
      case 'db-add':
      case 'db-update':
      case 'db-enable':
      case 'db-disable':
      case 'db-del': {
        if (!host.dataBankOp) {
          host.notice('当前环境不支持 /db-* 知识库读写命令');
          break;
        }
        const action = cmd.slice(3) as 'list' | 'get' | 'add' | 'del' | 'update' | 'enable' | 'disable';
        const rawInput = arg.trim();
        let scopeOpt: 'all' | 'global' | 'character' | 'chat' | undefined;
        let nameOpt = '';
        let appendOpt = false;
        let bodyText = rawInput;
        if (action === 'list') {
          const lower = rawInput.toLowerCase();
          if (lower === 'global' || lower === 'character' || lower === 'chat' || lower === 'all') {
            scopeOpt = lower;
          } else {
            scopeOpt = 'all';
          }
        } else if (action === 'add' || action === 'update') {
          const scopeMatch = bodyText.match(/(?:^|\s)scope=(global|character|chat)(?=\s|$)/i);
          if (scopeMatch) {
            scopeOpt = scopeMatch[1].toLowerCase() as 'global' | 'character' | 'chat';
            bodyText = bodyText.replace(scopeMatch[0], ' ').trim();
          }
          const appendMatch = bodyText.match(/(?:^|\s)append=(true|false|1|0)(?=\s|$)/i);
          if (appendMatch) {
            appendOpt = appendMatch[1].toLowerCase() === 'true' || appendMatch[1] === '1';
            bodyText = bodyText.replace(appendMatch[0], ' ').trim();
          }
          const nameMatch = bodyText.match(/(?:^|\s)name=(?:"([^"]+)"|'([^']+)'|(\S+))/i);
          if (nameMatch) {
            nameOpt = (nameMatch[1] || nameMatch[2] || nameMatch[3] || '').trim();
            bodyText = bodyText.replace(nameMatch[0], ' ').trim();
          }
          if (!bodyText && state.pipe) bodyText = state.pipe;
        } else {
          bodyText = stripSurroundingQuotes(bodyText || state.pipe);
        }
        const res = await host.dataBankOp(action, {
          scope: scopeOpt,
          name: nameOpt || undefined,
          query: action === 'get' || action === 'del' || action === 'enable' || action === 'disable' ? bodyText : undefined,
          content: action === 'add' || action === 'update' ? bodyText : undefined,
          append: action === 'update' ? appendOpt : undefined,
        }, { cardId: host.dataBankCardId, sessionKey: host.sessionKey });
        state.pipe = res.output;
        if ((isStandaloneSingle || !res.ok) && res.output) host.notice(res.output.slice(0, 140));
        break;
      }

      case 'ems':
      case 'wave':
      case 'toy':
      case 'enema':
      case 'shock-stop':
      case 'shock-status': {
        const parsedHw = parseShockSlashInvocation(cmd, arg);
        if (!parsedHw) {
          host.notice(`/${cmd} 参数格式无效`);
          break;
        }
        if (!host.executeHardwareCommand) {
          host.notice('当前环境不支持硬件联动斜杠指令');
          break;
        }
        const hwRes = await host.executeHardwareCommand(parsedHw.tool, parsedHw.args);
        state.pipe = hwRes.summary || (hwRes.ok ? 'OK' : 'FAILED');
        if (isStandaloneSingle || !hwRes.ok) {
          host.notice(hwRes.summary || (hwRes.ok ? '硬件指令已执行' : '硬件指令被安全拦截'));
        }
        break;
      }

      case 'beep': {
        if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
          try { navigator.vibrate(20); } catch {}
        }
        if (typeof window !== 'undefined') {
          try {
            const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
            if (AudioCtx) {
              const ctx = new AudioCtx();
              const osc = ctx.createOscillator();
              const gain = ctx.createGain();
              osc.type = 'sine';
              osc.frequency.value = 880;
              gain.gain.setValueAtTime(0.04, ctx.currentTime);
              gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + 0.14);
              osc.connect(gain);
              gain.connect(ctx.destination);
              osc.start();
              osc.stop(ctx.currentTime + 0.15);
              setTimeout(() => { void ctx.close().catch(() => {}); }, 240);
            }
          } catch {}
        }
        if (isStandaloneSingle) host.notice('🔔 提示音已触发');
        break;
      }

      case 'reroll-pick': {
        const customSeed = stripSurroundingQuotes(arg).trim().slice(0, 80);
        const nextSeed = host.rerollPickSeed
          ? host.rerollPickSeed(customSeed || undefined)
          : (customSeed || `pick_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`);
        state.locals.pickSeed = nextSeed;
        state.pipe = nextSeed;
        if (isStandaloneSingle) host.notice(`🎲 已刷新 {{pick}} 随机种子：${nextSeed}`);
        break;
      }

      case 'abort': {
        const reason = stripSurroundingQuotes(arg).trim() || '由 /abort 主动中止';
        state.abortedReason = reason;
        break;
      }

      case 'char-get': {
        const field = (stripSurroundingQuotes(arg).trim() || 'name').toLowerCase();
        const val = host.getCharacterField
          ? host.getCharacterField(field)
          : (field === 'name' ? (host.charName || '') : '');
        state.pipe = val;
        if (isStandaloneSingle) host.notice(val ? `${field}: ${val.slice(0, 100)}` : `未找到角色字段：${field}`);
        break;
      }

      case 'clipboard-set': {
        const textToCopy = stripSurroundingQuotes(arg || state.pipe);
        if (host.copyToClipboard) {
          await host.copyToClipboard(textToCopy);
        } else if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
          try { await navigator.clipboard.writeText(textToCopy); } catch {}
        }
        state.pipe = textToCopy;
        if (isStandaloneSingle) host.notice(textToCopy ? `📋 已复制 ${textToCopy.length} 字到剪贴板` : '剪贴板内容为空');
        break;
      }

      case 'branch-create': {
        const label = stripSurroundingQuotes(arg || state.pipe).trim();
        if (host.createBranch) {
          await host.createBranch(label || undefined);
          state.pipe = label || '新分支';
          if (isStandaloneSingle) host.notice(`已创建新剧情分支：${label || '自动命名'}`);
        } else {
          host.notice('当前环境不支持 /branch-create');
        }
        break;
      }

      case 'checkpoint-list': {
        if (host.listCheckpoints) {
          const listStr = host.listCheckpoints();
          state.pipe = listStr;
          if (isStandaloneSingle) host.notice(listStr || '当前暂无检查点/分支');
        } else {
          state.pipe = '';
          if (isStandaloneSingle) host.notice('当前环境不支持 /checkpoint-list');
        }
        break;
      }

      case 'checkpoint-create': {
        const title = stripSurroundingQuotes(arg || state.pipe).trim();
        if (host.createCheckpoint) {
          const created = await host.createCheckpoint(title || undefined);
          state.pipe = created || title || '存档点';
          if (isStandaloneSingle) host.notice(created ? `🚩 已静默创建存档点：${created}` : '存档点创建失败');
        } else {
          host.notice('当前环境不支持 /checkpoint-create');
        }
        break;
      }

      case 'checkpoint-go': {
        const query = stripSurroundingQuotes(arg || state.pipe).trim();
        if (!query) {
          host.notice('用法：/checkpoint-go <存档点名称或序号>');
          break;
        }
        if (host.jumpCheckpoint) {
          const jumped = await host.jumpCheckpoint(query);
          state.pipe = jumped || '';
          if (isStandaloneSingle) host.notice(jumped ? `🚩 已跳转至存档点：${jumped}` : `未找到匹配的存档点：${query}`);
        } else {
          host.notice('当前环境不支持 /checkpoint-go');
        }
        break;
      }

      case 'guided': {
        const { named, positional } = parseNamedArgsAndRest(arg);
        const guideText = stripSurroundingQuotes(positional || state.pipe).trim();
        const rawMode = String(named.mode || 'send').trim().toLowerCase();
        const mode: 'send' | 'swipe' | 'continue' | 'impersonate' =
          rawMode === 'swipe' || rawMode === 'continue' || rawMode === 'impersonate' ? rawMode : 'send';
        if (host.setGuidedPrompt) {
          if (!guideText || guideText.toLowerCase() === 'clear' || guideText === '清空') {
            host.setGuidedPrompt('', mode);
            state.pipe = '';
            if (isStandaloneSingle) host.notice('已清空单轮导演引导');
          } else {
            host.setGuidedPrompt(guideText, mode);
            state.pipe = guideText;
            if (isStandaloneSingle) host.notice(`🎯 已挂载单轮引导（${mode}）：${guideText.slice(0, 60)}`);
          }
        } else {
          host.notice('当前环境不支持 /guided');
        }
        break;
      }

      case 'swipe-go':
      case 'swipes-go': {
        const idxNum = Math.round(Number(stripSurroundingQuotes(arg || state.pipe).trim()));
        if (!Number.isInteger(idxNum) || idxNum < 1) {
          host.notice('用法：/swipes-go <序号1..N>');
          break;
        }
        if (host.swipeLastMessage) {
          const msg = host.swipeLastMessage(idxNum);
          if (typeof msg === 'string') {
            state.pipe = msg;
            if (isStandaloneSingle) host.notice(msg);
          }
        } else {
          host.notice('当前环境不支持 /swipes-go');
        }
        break;
      }

      case 'swipes-get': {
        if (host.getSwipesList) {
          const list = host.getSwipesList();
          state.pipe = JSON.stringify(list);
          if (isStandaloneSingle) host.notice(`共 ${list.length} 条候选回复`);
        } else {
          state.pipe = '[]';
          if (isStandaloneSingle) host.notice('当前环境不支持 /swipes-get');
        }
        break;
      }

      case 'swipe-del': {
        if (host.deleteCurrentSwipe) {
          const msg = await host.deleteCurrentSwipe();
          if (typeof msg === 'string') {
            state.pipe = msg;
            if (isStandaloneSingle) host.notice(msg);
          }
        } else {
          host.notice('当前环境不支持 /swipe-del');
        }
        break;
      }

      case 'reasoning-get': {
        if (host.getLastReasoning) {
          const txt = host.getLastReasoning();
          state.pipe = txt;
          if (isStandaloneSingle) host.notice(txt ? `思维链（${txt.length} 字）：${txt.slice(0, 80)}` : '最新回复暂无思维链');
        } else {
          state.pipe = '';
          if (isStandaloneSingle) host.notice('当前环境不支持 /reasoning-get');
        }
        break;
      }

      case 'reasoning-set': {
        const nextText = stripSurroundingQuotes(arg || state.pipe);
        if (host.setLastReasoning) {
          const ok = await host.setLastReasoning(nextText);
          state.pipe = ok === false ? '' : nextText;
          if (isStandaloneSingle) host.notice(ok === false ? '未能保存最新回复思维链' : '已更新最新回复思维链');
        } else {
          host.notice('当前环境不支持 /reasoning-set');
        }
        break;
      }

      case 'char-set': {
        const m = arg.trim().match(/^(\S+)(?:\s+([\s\S]+))?$/);
        const field = (m?.[1] || '').trim().toLowerCase();
        const val = m && m[2] !== undefined ? stripSurroundingQuotes(m[2]) : state.pipe;
        if (!field) {
          host.notice('用法：/char-set <notes|scenario|personality|description|system> <内容>');
          break;
        }
        if (host.setCharacterField) {
          const ok = await host.setCharacterField(field, val);
          state.pipe = ok ? val : '';
          if (isStandaloneSingle) host.notice(ok ? `已更新角色字段 ${field}` : `不支持或无法更新字段：${field}`);
        } else {
          host.notice('当前环境不支持 /char-set');
        }
        break;
      }

      case 'bg-folder': {
        const folder = stripSurroundingQuotes(arg || state.pipe).trim();
        if (!folder) {
          host.notice('用法：/bg-folder <文件夹名>');
          break;
        }
        if (host.switchBackgroundFolder) {
          const pickedName = host.switchBackgroundFolder(folder);
          state.pipe = pickedName || '';
          if (isStandaloneSingle) host.notice(pickedName ? `🖼️ 已从「${folder}」切换壁纸：${pickedName}` : `文件夹「${folder}」内暂无壁纸`);
        } else {
          host.notice('当前环境不支持 /bg-folder');
        }
        break;
      }

      case 'sysprompt-override': {
        const { named, positional } = parseNamedArgsAndRest(arg);
        const rawMode = String(named.mode || 'append').trim().toLowerCase();
        const mode: 'replace' | 'append' = rawMode === 'replace' ? 'replace' : 'append';
        const body = stripSurroundingQuotes(positional || '').trim();
        if (host.setChatSystemPromptOverride) {
          if (!body || body.toLowerCase() === 'clear' || body === '清空') {
            const summary = host.setChatSystemPromptOverride(null, mode);
            state.pipe = '';
            if (isStandaloneSingle) host.notice(summary || '已清除本会话独立系统提示词覆盖');
          } else {
            const summary = host.setChatSystemPromptOverride(body, mode);
            state.pipe = body;
            if (isStandaloneSingle) host.notice(summary || `已设置本会话系统提示词覆盖（${mode}）`);
          }
        } else {
          host.notice('当前环境不支持 /sysprompt-override');
        }
        break;
      }

      case 'desc-switch': {
        const query = stripSurroundingQuotes(arg || state.pipe).trim();
        if (!query) {
          host.notice('用法：/desc-switch <阶段快照名或序号>');
          break;
        }
        if (host.switchCharacterDescriptionVariant) {
          const switched = await host.switchCharacterDescriptionVariant(query);
          state.pipe = switched || '';
          if (isStandaloneSingle) host.notice(switched ? `🎭 已切换至阶段人设「${switched}」` : `未找到匹配的备选人设：${query}`);
        } else {
          host.notice('当前环境不支持 /desc-switch');
        }
        break;
      }

      case 'bgm': {
        const query = stripSurroundingQuotes(arg || state.pipe).trim();
        if (!query) {
          host.notice('用法：/bgm <雨夜|雷暴|壁炉|海边|心跳|咖啡馆|夏夜虫鸣|地牢回响|off>');
          break;
        }
        if (host.switchSceneBgm) {
          const result = await host.switchSceneBgm(query);
          state.pipe = result || '';
          if (isStandaloneSingle) host.notice(result || `未识别的氛围音景：${query}`);
        } else {
          host.notice('当前环境不支持 /bgm');
        }
        break;
      }

      case 'arena': {
        const seedPrompt = stripSurroundingQuotes(arg || state.pipe).trim();
        if (host.openModelArena) {
          host.openModelArena(seedPrompt || undefined);
          state.pipe = seedPrompt;
        } else {
          host.notice('当前环境不支持 /arena');
        }
        break;
      }

      case 'transfer': {
        if (host.openChatTransfer) {
          host.openChatTransfer();
        } else {
          host.notice('当前环境不支持 /transfer');
        }
        break;
      }

      case 'swipe': {
        const rawDir = arg.trim().toLowerCase();
        let target: 'left' | 'right' | number = 'right';
        if (rawDir === 'left' || rawDir === 'prev' || rawDir === '-1' || rawDir === '上一条') {
          target = 'left';
        } else if (rawDir === 'right' || rawDir === 'next' || rawDir === '+1' || rawDir === '下一条' || !rawDir) {
          target = 'right';
        } else {
          const num = Number(rawDir);
          if (Number.isInteger(num) && num >= 1) target = num;
        }
        if (host.swipeLastMessage) {
          const msg = host.swipeLastMessage(target);
          if (typeof msg === 'string') {
            state.pipe = msg;
            if (isStandaloneSingle) host.notice(msg);
          }
        } else {
          host.notice('当前环境不支持 /swipe 切换候选');
        }
        break;
      }

      case 'trimtokens': {
        const m = arg.trim().match(/^(\d{1,5})(?:\s+([\s\S]+))?$/);
        const limit = m ? Math.min(32_000, Math.max(1, Number(m[1]))) : 200;
        const source = m && m[2] !== undefined ? stripSurroundingQuotes(m[2]) : state.pipe;
        if (!source || estimateTavernTokenCount(source) <= limit) {
          state.pipe = source;
        } else {
          let low = 0;
          let high = source.length;
          while (low < high) {
            const mid = Math.ceil((low + high) / 2);
            if (estimateTavernTokenCount(source.slice(0, mid)) <= limit) {
              low = mid;
            } else {
              high = mid - 1;
            }
          }
          state.pipe = source.slice(0, low).trimEnd();
        }
        break;
      }

      case 'renamebranch': {
        const title = stripSurroundingQuotes(arg).trim();
        if (!title) {
          host.notice('用法：/renamebranch <新分支名称>');
        } else if (host.renameActiveBranch) {
          const res = host.renameActiveBranch(title);
          state.pipe = typeof res === 'string' ? res : title;
          if (isStandaloneSingle) host.notice(`已将当前分支重命名为「${state.pipe}」`);
        } else {
          host.notice('当前环境不支持分支重命名');
        }
        break;
      }

      case 'profile': {
        const query = stripSurroundingQuotes(arg).trim();
        const normalizedQuery = query.toLowerCase() === 'none' ? '__none__' : query;
        const res = host.switchConnectionProfile ? host.switchConnectionProfile(normalizedQuery) : '当前环境不支持切换连接方案';
        state.pipe = res;
        if (isStandaloneSingle && res) host.notice(res);
        break;
      }

      case 'api': {
        const apiName = host.getCurrentApiSource ? host.getCurrentApiSource() : 'openai';
        state.pipe = apiName;
        if (isStandaloneSingle) host.notice(`当前 API 协议来源：${apiName}`);
        break;
      }

      case 'model': {
        const query = stripSurroundingQuotes(arg).trim();
        const res = host.queryOrSetModel ? host.queryOrSetModel(query || undefined) : '当前环境不支持 /model 查询或切换';
        state.pipe = res;
        if (isStandaloneSingle && res) host.notice(res);
        break;
      }

      case 'context': {
        const spec = stripSurroundingQuotes(arg).trim();
        const res = host.configureCardContext ? host.configureCardContext(spec) : '当前环境不支持角色上下文配置';
        state.pipe = res;
        if (isStandaloneSingle && res) host.notice(res);
        break;
      }

      case 'persona':
      case 'persona-set': {
        const query = stripSurroundingQuotes(arg).trim();
        const res = host.switchPersona ? host.switchPersona(query) : '当前环境不支持切换玩家人设';
        state.pipe = res;
        if (isStandaloneSingle && res) host.notice(res);
        break;
      }

      case 'world': {
        const query = stripSurroundingQuotes(arg).trim();
        const res = host.toggleWorldbook ? host.toggleWorldbook(query) : '当前环境不支持世界书切换';
        state.pipe = res;
        if (isStandaloneSingle && res) host.notice(res);
        break;
      }

      case 'togroup': {
        const query = stripSurroundingQuotes(arg).trim();
        const res = host.convertToGroup ? host.convertToGroup(query) : '当前环境不支持升级为多人剧场';
        state.pipe = res;
        if (isStandaloneSingle && res) host.notice(res);
        break;
      }

      case 'ask': {
        const { named, positional } = parseNamedArgsAndRest(arg);
        const namedTarget = stripSurroundingQuotes((named.name || named.char || '').trim());
        let targetName = namedTarget;
        let promptText = positional.trim();
        if (!targetName) {
          const splitMatch = promptText.match(/^([^\s]+)(?:\s+([\s\S]*))?$/);
          if (splitMatch) {
            targetName = stripSurroundingQuotes(splitMatch[1]).trim();
            promptText = (splitMatch[2] || '').trim();
          }
        }
        if (!targetName) {
          host.notice('用法：/ask <角色名> [客串发言提示]');
        } else if (host.askGuestCharacter) {
          const res = await host.askGuestCharacter(targetName, promptText);
          state.pipe = res || '';
          if (isStandaloneSingle && res) host.notice(res);
        } else {
          host.notice('当前环境不支持客串发言');
        }
        break;
      }

      case 'sendas': {
        const { named, positional } = parseNamedArgsAndRest(arg, new Set(['name', 'char', 'raw']));
        const keepRawQuotes = named.raw === 'true' || named.raw === 'on' || named.raw === '1';
        let speakerName = stripSurroundingQuotes((named.name || named.char || '').trim());
        let body = positional.trim();
        if (!speakerName) {
          const splitMatch = body.match(/^([^\s]+)\s+([\s\S]+)$/);
          if (splitMatch) {
            speakerName = stripSurroundingQuotes(splitMatch[1]).trim();
            body = splitMatch[2].trim();
          }
        }
        body = (keepRawQuotes ? body : stripSurroundingQuotes(body)) || state.pipe;
        if (!speakerName || !body) {
          host.notice('用法：/sendas name="角色名" 消息内容');
        } else if (host.sendAsCharacter) {
          const res = host.sendAsCharacter(speakerName, body);
          state.pipe = body;
          if (isStandaloneSingle && res) host.notice(res);
        } else {
          host.notice('当前环境不支持 /sendas');
        }
        break;
      }

      case 'comment': {
        const noteText = (stripSurroundingQuotes(arg) || state.pipe).trim();
        state.pipe = ''; // Private text must not become the input of a following command.
        if (!noteText) {
          host.notice('用法：/comment 戏外批注内容（仅本地显示，对 AI 隐藏）');
        } else if (!host.insertComment) {
          state.abortedReason = '当前环境不支持私人批注；内容未写入对话';
        } else {
          const error = await host.insertComment(noteText);
          if (typeof error === 'string' && error) state.abortedReason = error;
          else if (isStandaloneSingle) host.notice('已插入本地戏外批注（对 AI 隐藏）');
        }
        break;
      }

      case 'go': {
        const query = stripSurroundingQuotes(arg).trim();
        const res = host.switchToCharacter ? host.switchToCharacter(query) : '当前环境不支持快捷切角色';
        state.pipe = res;
        if (isStandaloneSingle && res) host.notice(res);
        break;
      }

      case 'regen':
      case 'regenerate': {
        if (host.regenerateLast) {
          await host.regenerateLast();
        } else {
          host.notice('当前环境不支持快捷重生成');
        }
        break;
      }

      case 'bubble':
      case 'flat':
      case 'single': {
        const mode = cmd === 'flat' ? 'document' : cmd === 'single' ? 'single' : 'bubbles';
        const modeLabel = mode === 'document' ? '小说文档' : mode === 'single' ? '纯享单页聚焦' : '气泡';
        const res = host.setChatDisplayMode ? host.setChatDisplayMode(mode) : `已切换为${modeLabel}排版`;
        state.pipe = res;
        if (isStandaloneSingle && res) host.notice(res);
        break;
      }

      case 'timeline': {
        if (host.openTimeline) {
          const res = host.openTimeline();
          state.pipe = res;
          if (isStandaloneSingle && res) host.notice(res);
        } else {
          host.notice('当前环境不支持 /timeline 打开剧情时间轴');
        }
        break;
      }

      case 'tracker': {
        const cleanArg = stripSurroundingQuotes(arg).trim();
        if (host.manageSceneTracker) {
          const res = await host.manageSceneTracker(cleanArg);
          state.pipe = res;
          if (isStandaloneSingle && res) host.notice(res);
        } else {
          host.notice('当前环境不支持 /tracker 场景状态追踪');
        }
        break;
      }

      case 'delname': {
        const target = stripSurroundingQuotes(arg).trim();
        if (!target) {
          host.notice('用法：/delname <角色名 或 user>');
        } else if (host.deleteMessagesByName) {
          const res = await host.deleteMessagesByName(target);
          state.pipe = res;
          if (isStandaloneSingle && res) host.notice(res);
        } else {
          host.notice('当前环境不支持按名称删除消息');
        }
        break;
      }

      case 'delswipe': {
        if (host.deleteCurrentSwipe) {
          const res = await host.deleteCurrentSwipe();
          state.pipe = res;
          if (isStandaloneSingle && res) host.notice(res);
        } else {
          host.notice('当前环境不支持删除单条候选回复');
        }
        break;
      }

      case 'checkpoint': {
        const title = stripSurroundingQuotes(arg).trim() || undefined;
        if (host.createCheckpoint) {
          const res = await host.createCheckpoint(title);
          state.pipe = res;
          if (isStandaloneSingle && res) host.notice(res);
        } else {
          host.notice('当前环境不支持创建检查点快照');
        }
        break;
      }

      case 'backtomain': {
        if (host.backToMainChat) {
          const res = await host.backToMainChat();
          state.pipe = res;
          if (isStandaloneSingle && res) host.notice(res);
        } else {
          host.notice('当前环境不支持返回主线对话');
        }
        break;
      }

      case 'bg': {
        const rawTarget = stripSurroundingQuotes(arg).trim();
        if (host.setCardBackground) {
          const res = host.setCardBackground(rawTarget);
          state.pipe = res;
          if (isStandaloneSingle && res) host.notice(res);
        } else {
          host.notice('当前环境不支持切换背景图');
        }
        break;
      }

      case 'jump': {
        const rawTarget = stripSurroundingQuotes(arg).trim();
        if (!rawTarget) {
          host.notice('用法：/jump <楼层号 | top | bottom>');
        } else if (host.jumpToFloor) {
          const res = host.jumpToFloor(rawTarget);
          state.pipe = res;
          if (isStandaloneSingle && res) host.notice(res);
        } else {
          host.notice('当前环境不支持楼层跳转');
        }
        break;
      }

      case 'buttons': {
        const { named, positional } = parseNamedArgsAndRest(arg);
        const rawLabels = named.labels || named.list || '';
        const labels = parseSlashStringList(rawLabels);
        const promptText = stripSurroundingQuotes(positional || state.pipe || '请选择一项').trim();
        if (labels.length === 0) {
          host.notice('用法：/buttons labels=["选项1","选项2"] 提示文案');
          state.pipe = '';
        } else if (host.promptButtons) {
          const picked = await host.promptButtons(promptText, labels);
          if (picked === null) {
            state.abortedReason = '用户取消了脚本交互';
            state.pipe = '';
            break;
          }
          state.pipe = picked;
        } else {
          state.pipe = labels[0] || '';
        }
        break;
      }

      case 'input': {
        const { named, positional } = parseNamedArgsAndRest(arg);
        const defaultValue = stripSurroundingQuotes(named.default || '').trim() || undefined;
        const promptText = stripSurroundingQuotes(positional || state.pipe || '请输入内容').trim();
        if (host.promptInput) {
          const entered = await host.promptInput(promptText, defaultValue);
          if (entered === null) {
            state.abortedReason = '用户取消了脚本交互';
            state.pipe = '';
            break;
          }
          state.pipe = entered;
        } else {
          state.pipe = defaultValue || '';
        }
        break;
      }

      case 'fuzzy': {
        const { named, positional } = parseNamedArgsAndRest(arg);
        const candidates = parseSlashStringList(named.list || named.labels || '');
        const query = stripSurroundingQuotes(positional || state.pipe || '').trim();
        const best = fuzzyMatchSlashCandidates(query, candidates);
        state.pipe = best;
        if (isStandaloneSingle) host.notice(best ? `匹配结果：${best}` : '未找到匹配项');
        break;
      }

      case 'message-role': {
        const { named, positional } = parseNamedArgsAndRest(arg);
        const rawIdx = named.id !== undefined ? Number(named.id) : -1;
        const idx = Number.isInteger(rawIdx) ? rawIdx : -1;
        const rawRole = (named.role || stripSurroundingQuotes(positional) || state.pipe || '').trim().toLowerCase();
        const role: 'user' | 'assistant' | 'system' | null = rawRole === 'user' || rawRole === 'assistant' || rawRole === 'system'
          ? rawRole
          : null;
        if (!role) {
          host.notice('用法：/message-role [id=-1] user|assistant|system');
        } else if (host.setMessageRole) {
          const res = host.setMessageRole(idx, role);
          state.pipe = res;
          if (isStandaloneSingle && res) host.notice(res);
        } else {
          host.notice('当前环境不支持 /message-role 修改消息角色');
        }
        break;
      }

      case 'message-name': {
        const { named, positional } = parseNamedArgsAndRest(arg);
        const rawIdx = named.id !== undefined ? Number(named.id) : -1;
        const idx = Number.isInteger(rawIdx) ? rawIdx : -1;
        const nextName = stripSurroundingQuotes(named.name || positional || state.pipe || '').trim().slice(0, 60);
        if (!nextName) {
          host.notice('用法：/message-name [id=-1] 新发言人名');
        } else if (host.setMessageName) {
          const res = host.setMessageName(idx, nextName);
          state.pipe = res;
          if (isStandaloneSingle && res) host.notice(res);
        } else {
          host.notice('当前环境不支持 /message-name 修改消息发言人');
        }
        break;
      }

      case 'addswipe': {
        const text = stripSurroundingQuotes(arg) || state.pipe;
        if (!text.trim()) {
          host.notice('用法：/addswipe <新候选回复内容>');
        } else if (host.addSwipeToLast) {
          const res = host.addSwipeToLast(text);
          state.pipe = res;
          if (isStandaloneSingle && res) host.notice(res);
        } else {
          host.notice('当前环境不支持 /addswipe 追加候选');
        }
        break;
      }

      case 'getmessage': {
        const { named, positional } = parseNamedArgsAndRest(arg);
        const rawIdx = named.id !== undefined ? Number(named.id) : (positional.trim() ? Number(positional.trim()) : -1);
        const idx = Number.isInteger(rawIdx) ? rawIdx : -1;
        if (host.getMessageContent) {
          const content = host.getMessageContent(idx);
          state.pipe = content;
          if (isStandaloneSingle) host.notice(content ? content.slice(0, 140) : `第 #${idx} 楼没有内容`);
        } else {
          host.notice('当前环境不支持 /getmessage 读取楼层');
        }
        break;
      }

      case 'mes-edit': {
        const { named, positional } = parseNamedArgsAndRest(arg, new Set(['id']));
        const rawIdx = named.id !== undefined ? Number(named.id) : -1;
        const idx = Number.isInteger(rawIdx) ? rawIdx : -1;
        const nextContent = stripSurroundingQuotes(positional || state.pipe || '');
        if (!nextContent.trim()) {
          host.notice('用法：/mes-edit [id=-1] <新消息正文>');
        } else if (host.editMessageContent) {
          const res = host.editMessageContent(idx, nextContent);
          state.pipe = res;
          if (isStandaloneSingle && res) host.notice(res);
        } else {
          host.notice('当前环境不支持 /mes-edit 修改楼层正文');
        }
        break;
      }

      case 'mes-edit-reasoning': {
        const { named, positional } = parseNamedArgsAndRest(arg, new Set(['id']));
        const rawIdx = named.id !== undefined ? Number(named.id) : -1;
        const idx = Number.isInteger(rawIdx) ? rawIdx : -1;
        const rawNext = stripSurroundingQuotes(positional || state.pipe || '');
        const nextThinking = rawNext.trim().toLowerCase() === 'clear' ? '' : rawNext;
        if (host.editMessageReasoning) {
          const res = await host.editMessageReasoning(idx, nextThinking);
          state.pipe = res;
          if (isStandaloneSingle && res) host.notice(res);
        } else {
          host.notice('当前环境不支持 /mes-edit-reasoning 修改思维链');
        }
        break;
      }

      case 'group-scenario': {
        const text = stripSurroundingQuotes(arg || state.pipe || '').trim();
        if (host.setGroupScenarioOverride) {
          const res = host.setGroupScenarioOverride(text);
          state.pipe = res;
          if (isStandaloneSingle && res) host.notice(res);
        } else {
          host.notice('当前环境不支持 /group-scenario');
        }
        break;
      }

      case 'costume': {
        const target = stripSurroundingQuotes(arg).trim();
        if (host.setCostume) {
          const res = host.setCostume(target);
          state.pipe = res;
          if (isStandaloneSingle && res) host.notice(res);
        } else {
          host.notice('当前环境不支持 /costume 切换服装');
        }
        break;
      }

      case 'expression-set':
      case 'sprite': {
        const emotion = stripSurroundingQuotes(arg).trim();
        if (!emotion) {
          host.notice('用法：/expression-set <情绪名，如 smile / blush / angry / neutral>');
        } else if (host.setExpression) {
          const res = host.setExpression(emotion);
          state.pipe = res;
          if (isStandaloneSingle && res) host.notice(res);
        } else {
          host.notice('当前环境不支持手动切换表情立绘');
        }
        break;
      }

      case 'show-gallery': {
        if (host.openCharacterGallery) {
          const res = host.openCharacterGallery();
          state.pipe = res;
          if (isStandaloneSingle && res) host.notice(res);
        } else {
          host.notice('当前环境不支持 /show-gallery 打开画廊');
        }
        break;
      }

      case 'translate': {
        const text = stripSurroundingQuotes(arg) || state.pipe;
        if (!text.trim()) {
          host.notice('用法：/translate <待翻译文本>');
        } else if (host.translateText) {
          const translated = await host.translateText(text);
          state.pipe = translated;
          if (isStandaloneSingle && translated) host.notice(`译文：${translated.slice(0, 140)}`);
        } else {
          host.notice('当前环境不支持 /translate 翻译命令');
        }
        break;
      }

      case 'regex-state': {
        const { named, positional } = parseNamedArgsAndRest(arg);
        const rawText = stripSurroundingQuotes(positional || state.pipe || '').trim();
        let scriptName = rawText;
        let action: 'on' | 'off' | 'toggle' | undefined;
        const explicitState = (named.state || named.enabled || '').trim().toLowerCase();
        if (explicitState === 'on' || explicitState === 'true' || explicitState === '1') action = 'on';
        else if (explicitState === 'off' || explicitState === 'false' || explicitState === '0') action = 'off';
        else if (explicitState === 'toggle') action = 'toggle';
        else {
          const tailMatch = rawText.match(/^(.*?)\s+(on|off|toggle)$/i);
          if (tailMatch) {
            scriptName = tailMatch[1].trim();
            action = tailMatch[2].toLowerCase() as 'on' | 'off' | 'toggle';
          }
        }
        if (host.manageRegexState) {
          const res = host.manageRegexState(scriptName, action);
          state.pipe = res;
          if (isStandaloneSingle && res) host.notice(res);
        } else {
          host.notice('当前环境不支持 /regex-state 查询或切换正则脚本');
        }
        break;
      }

      case 'expression-fallback': {
        const emotion = stripSurroundingQuotes(arg || state.pipe || '').trim();
        if (host.setExpressionFallback) {
          const res = host.setExpressionFallback(emotion);
          state.pipe = res;
          if (isStandaloneSingle && res) host.notice(res);
        } else {
          host.notice('当前环境不支持 /expression-fallback 设置回退表情');
        }
        break;
      }

      case 'wordcount': {
        const sample = stripSurroundingQuotes(arg || state.pipe || '').trim();
        const cjkCount = (sample.match(/[\u4e00-\u9fff\u3040-\u30ff\uac00-\ud7af]/g) || []).length;
        const latinWords = (sample.replace(/[\u4e00-\u9fff\u3040-\u30ff\uac00-\ud7af]/g, ' ').match(/[A-Za-z0-9_'-]+/g) || []).length;
        const total = cjkCount + latinWords;
        state.pipe = String(total);
        if (isStandaloneSingle) host.notice(`字词统计：共 ${total} 字/词（汉字 ${cjkCount}，英文词 ${latinWords}）`);
        break;
      }

      case 'macros': {
        const filterQ = stripSurroundingQuotes(arg).trim().toLowerCase();
        const matched = MACRO_AUTOCOMPLETE_CATALOG.filter((m) => (
          !filterQ || m.token.toLowerCase().includes(filterQ) || m.description.toLowerCase().includes(filterQ)
        ));
        const summary = matched.length > 0
          ? matched.map((m) => `${m.token}（${m.description}）`).join(' · ')
          : `未找到匹配「${filterQ}」的内置宏`;
        state.pipe = summary;
        if (isStandaloneSingle) host.notice(`内置宏速查（${matched.length} 项）：${summary.slice(0, 260)}`);
        break;
      }

      case 'run': {
        const { named: callNamed, positional: callPos } = parseNamedArgsAndRest(arg);
        const target = stripSurroundingQuotes(callPos || state.pipe || '').trim();
        if (!target) {
          host.notice('用法：/run <快捷回复标签 | 闭包变量名>（或简写 /:标签）');
        } else if (
          Object.prototype.hasOwnProperty.call(state.locals, target)
          && state.locals[target].trim().startsWith('{:')
          && state.locals[target].trim().endsWith(':}')
        ) {
          // Wave 60+63: 支持调用 /let 存入的一等闭包变量（含参数默认值、{{arg::k}} 替换与 try/finally 局部作用域恢复）
          const rawClosureBody = state.locals[target].trim().slice(2, -2).trim();
          const { defaults, executable: rawExec } = parseClosureHeaderParams(rawClosureBody);
          const mergedArgs: Record<string, string> = { ...defaults, ...callNamed };
          const executable = Object.keys(mergedArgs).length > 0 && rawExec.includes('{{')
            ? rawExec.replace(/\{\{arg::([^{}]{1,100})\}\}/gi, (_m, rawKey: string) => {
                const key = rawKey.trim();
                if (!key) return '';
                if (Object.prototype.hasOwnProperty.call(mergedArgs, key)) return mergedArgs[key] ?? '';
                const ci = Object.entries(mergedArgs).find(([k]) => k.toLowerCase() === key.toLowerCase());
                return ci ? (ci[1] ?? '') : '';
              })
            : rawExec;
          const savedLocals: Record<string, string | undefined> = {};
          for (const [k, v] of Object.entries(mergedArgs)) {
            savedLocals[k] = state.locals[k];
            state.locals[k] = v;
          }
          try {
            if (executable) {
              await runPipelineSegments(executable, state, host, depth + 1, false);
              if (state.returned) state.returned = false;
            }
          } finally {
            for (const [k, prev] of Object.entries(savedLocals)) {
              if (prev === undefined) delete state.locals[k];
              else state.locals[k] = prev;
            }
          }
        } else if (host.resolveQuickReplyScript) {
          const rawScriptText = host.resolveQuickReplyScript(target);
          if (!rawScriptText) {
            host.notice(`未找到匹配「${target}」的快捷回复脚本`);
          } else {
            // Wave 62: 支持 ST `/run SetName.Label a=1 b=2` 命名传参并展开 {{arg::key}} 与局部变量作用域
            const hasNamedArgs = Object.keys(callNamed).length > 0;
            const scriptText = hasNamedArgs && rawScriptText.includes('{{')
              ? rawScriptText.replace(/\{\{arg::([^{}]{1,100})\}\}/gi, (_m, rawKey: string) => {
                  const key = rawKey.trim();
                  if (!key) return '';
                  if (Object.prototype.hasOwnProperty.call(callNamed, key)) return callNamed[key] ?? '';
                  const ci = Object.entries(callNamed).find(([k]) => k.toLowerCase() === key.toLowerCase());
                  return ci ? (ci[1] ?? '') : '';
                })
              : rawScriptText;
            const savedQrLocals: Record<string, string | undefined> = {};
            for (const [k, v] of Object.entries(callNamed)) {
              savedQrLocals[k] = state.locals[k];
              state.locals[k] = v;
            }
            try {
              if (isTavernSlashScript(scriptText)) {
                await runPipelineSegments(scriptText, state, host, depth + 1, false);
                if (state.returned) {
                  state.returned = false;
                }
              } else {
                state.pipe = scriptText;
                if (isStandaloneSingle) host.notice(scriptText.slice(0, 140));
              }
            } finally {
              for (const [k, prev] of Object.entries(savedQrLocals)) {
                if (prev === undefined) delete state.locals[k];
                else state.locals[k] = prev;
              }
            }
          }
        } else {
          host.notice('当前环境不支持 /run 跨按钮脚本调用');
        }
        break;
      }

      case 'qr-create': {
        const { named, positional } = parseNamedArgsAndRest(arg);
        const label = stripSurroundingQuotes(named.label || '').trim();
        const setName = stripSurroundingQuotes(named.set || '').trim() || undefined;
        const message = stripSurroundingQuotes(positional || state.pipe || '').trim();
        if (!label || !message) {
          host.notice('用法：/qr-create [set=集合名] label=按钮名 <脚本或文本>');
        } else if (host.createQuickReply) {
          const res = host.createQuickReply({ setName, label, message });
          state.pipe = res;
          if (isStandaloneSingle && res) host.notice(res);
        } else {
          host.notice('当前环境不支持 /qr-create 动态创建按钮');
        }
        break;
      }

      case 'qr-list': {
        const { named, positional } = parseNamedArgsAndRest(arg, new Set(['set']));
        const setName = stripSurroundingQuotes(named.set || positional || '').trim() || undefined;
        if (host.manageQuickReplyOp) {
          const res = host.manageQuickReplyOp({ action: 'list', setName });
          state.pipe = res;
          if (isStandaloneSingle && res) host.notice(res);
        } else {
          host.notice('当前环境不支持 /qr-list');
        }
        break;
      }

      case 'qr-update': {
        const { named, positional } = parseNamedArgsAndRest(arg, new Set(['set', 'label']));
        const setName = stripSurroundingQuotes(named.set || '').trim() || undefined;
        const label = stripSurroundingQuotes(named.label || '').trim();
        const message = stripSurroundingQuotes(positional || state.pipe || '').trim();
        if (!label || !message) {
          host.notice('用法：/qr-update [set=集合名] label=按钮名 <新脚本或文本>');
        } else if (host.manageQuickReplyOp) {
          const res = host.manageQuickReplyOp({ action: 'update', setName, label, message });
          state.pipe = res;
          if (isStandaloneSingle && res) host.notice(res);
        } else {
          host.notice('当前环境不支持 /qr-update');
        }
        break;
      }

      case 'qr-delete': {
        const { named, positional } = parseNamedArgsAndRest(arg, new Set(['set', 'label']));
        const setName = stripSurroundingQuotes(named.set || '').trim() || undefined;
        const label = stripSurroundingQuotes(named.label || positional || state.pipe || '').trim();
        if (!label) {
          host.notice('用法：/qr-delete [set=集合名] <按钮名>');
        } else if (host.manageQuickReplyOp) {
          const res = host.manageQuickReplyOp({ action: 'delete', setName, label });
          state.pipe = res;
          if (isStandaloneSingle && res) host.notice(res);
        } else {
          host.notice('当前环境不支持 /qr-delete');
        }
        break;
      }

      case 'example-override': {
        const { named, positional } = parseNamedArgsAndRest(arg, new Set(['mode']));
        const rawMode = stripSurroundingQuotes(named.mode || '').trim().toLowerCase();
        const text = stripSurroundingQuotes(positional || '').trim();
        const mode: 'append' | 'replace' | 'disable' | 'clear' =
          rawMode === 'replace' || rawMode === 'disable' || rawMode === 'clear' || rawMode === 'append'
            ? rawMode
            : (/^(?:clear|reset|off|清除)$/i.test(text)
              ? 'clear'
              : (/^(?:disable|none|禁用)$/i.test(text) ? 'disable' : (text ? 'append' : 'clear')));
        if (host.setChatExampleOverride) {
          const res = host.setChatExampleOverride(mode, mode === 'clear' || mode === 'disable' ? '' : text);
          state.pipe = res;
          if (isStandaloneSingle && res) host.notice(res);
        } else {
          host.notice('当前环境不支持 /example-override');
        }
        break;
      }

      case 'member-disable':
      case 'member-enable':
      case 'member-trigger': {
        const action = cmd === 'member-disable' ? 'disable' : cmd === 'member-enable' ? 'enable' : 'trigger';
        const memberQuery = stripSurroundingQuotes(arg || state.pipe || '').trim();
        if (!memberQuery) {
          host.notice(`用法：/${cmd} <群成员名称>`);
        } else if (host.manageGroupMemberOp) {
          const res = await host.manageGroupMemberOp({ action, memberQuery });
          state.pipe = res;
          if (isStandaloneSingle && res) host.notice(res);
        } else {
          host.notice(`当前环境不支持 /${cmd}`);
        }
        break;
      }

      case 'note-depth': {
        const rawNum = Number(stripSurroundingQuotes(arg || state.pipe || '').trim());
        if (!Number.isFinite(rawNum) || rawNum < 0 || rawNum > 20) {
          host.notice('用法：/note-depth <0..20 的整数>');
        } else if (host.setAuthorNotePlacement) {
          const res = host.setAuthorNotePlacement({ depth: Math.round(rawNum) });
          state.pipe = res;
          if (isStandaloneSingle && res) host.notice(res);
        } else {
          host.notice('当前环境不支持 /note-depth');
        }
        break;
      }

      case 'note-pos': {
        const rawPos = stripSurroundingQuotes(arg || state.pipe || '').trim().toLowerCase();
        const mapped: 'in_chat' | 'before_scenario' | 'after_scenario' | null =
          rawPos === 'in_chat' || rawPos === 'chat' || rawPos === 'depth'
            ? 'in_chat'
            : rawPos === 'before_scenario' || rawPos === 'before'
              ? 'before_scenario'
              : rawPos === 'after_scenario' || rawPos === 'after'
                ? 'after_scenario'
                : null;
        if (!mapped) {
          host.notice('用法：/note-pos <in_chat|before_scenario|after_scenario>');
        } else if (host.setAuthorNotePlacement) {
          const res = host.setAuthorNotePlacement({ position: mapped });
          state.pipe = res;
          if (isStandaloneSingle && res) host.notice(res);
        } else {
          host.notice('当前环境不支持 /note-pos');
        }
        break;
      }

      case 'getchatname': {
        if (host.manageChatNameOp) {
          const res = await host.manageChatNameOp({ action: 'get' });
          state.pipe = res;
          if (isStandaloneSingle && res) host.notice(`当前会话名称：${res}`);
        } else {
          host.notice('当前环境不支持 /getchatname');
        }
        break;
      }

      case 'renamechat': {
        const title = stripSurroundingQuotes(arg || state.pipe || '').trim();
        if (!title) {
          host.notice('用法：/renamechat <新标题>');
        } else if (host.manageChatNameOp) {
          const res = await host.manageChatNameOp({ action: 'rename', title });
          state.pipe = res;
          if (isStandaloneSingle && res) host.notice(res);
        } else {
          host.notice('当前环境不支持 /renamechat');
        }
        break;
      }

      case 'regex': {
        const { named, positional } = parseNamedArgsAndRest(arg, new Set(['name']));
        const scriptName = stripSurroundingQuotes((named.name || '').trim());
        const inputText = stripSurroundingQuotes(positional) || state.pipe;
        if (!scriptName) {
          host.notice('用法：/regex name="脚本名" [待处理文本或上游管道]');
        } else if (host.runNamedRegex) {
          const transformed = host.runNamedRegex(scriptName, inputText);
          state.pipe = transformed;
          if (isStandaloneSingle && transformed) host.notice(transformed.slice(0, 140));
        } else {
          host.notice('当前环境不支持 /regex');
        }
        break;
      }

      case 'regex-preset': {
        const query = stripSurroundingQuotes(arg || state.pipe || '').trim();
        if (host.switchRegexPreset) {
          const res = host.switchRegexPreset(query);
          state.pipe = res;
          if (isStandaloneSingle && res) host.notice(res);
        } else {
          host.notice('当前环境不支持 /regex-preset');
        }
        break;
      }

      case 'qr-set-on':
      case 'qr-set-off': {
        const setName = stripSurroundingQuotes(arg || state.pipe || '').trim();
        if (!setName) {
          host.notice(`用法：/${cmd} <快捷回复集合名>`);
        } else if (host.toggleQuickReplySet) {
          const res = host.toggleQuickReplySet(setName, cmd === 'qr-set-on');
          state.pipe = res;
          if (isStandaloneSingle && res) host.notice(res);
        } else {
          host.notice(`当前环境不支持 /${cmd}`);
        }
        break;
      }

      case 'qr-chat-set-on':
      case 'qr-chat-set-off': {
        const setName = stripSurroundingQuotes(arg || state.pipe || '').trim();
        if (!setName) {
          host.notice(`用法：/${cmd} <快捷回复集合名>`);
        } else if (host.toggleChatQuickReplySet) {
          const res = host.toggleChatQuickReplySet(setName, cmd === 'qr-chat-set-on');
          state.pipe = res;
          if (isStandaloneSingle && res) host.notice(res);
        } else {
          host.notice(`当前环境不支持 /${cmd}`);
        }
        break;
      }

      case 'newchat': {
        if (host.startNewChat) {
          const res = await host.startNewChat();
          state.pipe = res;
          if (isStandaloneSingle && res) host.notice(res);
        } else {
          host.notice('当前环境不支持 /newchat');
        }
        break;
      }

      case 'findwi':
      case 'getwi': {
        const { named, positional } = parseNamedArgsAndRest(arg);
        const bookName = stripSurroundingQuotes(named.file || named.book || '').trim() || undefined;
        const query = stripSurroundingQuotes(positional || named.key || state.pipe || '').trim();
        if (!query) {
          host.notice(`用法：/${cmd} [file=世界书名] <条目名或关键词>`);
        } else if (host.queryWorldbookEntry) {
          const res = host.queryWorldbookEntry(query, bookName);
          if (!res.found) {
            state.pipe = '';
            if (isStandaloneSingle) host.notice(`未在世界书中找到「${query}」`);
          } else {
            state.pipe = cmd === 'findwi' ? `${res.bookName} :: ${res.entryName}` : res.content;
            if (isStandaloneSingle) {
              host.notice(cmd === 'findwi'
                ? `命中世界书「${res.bookName}」条目「${res.entryName}」（${res.enabled === false ? '已禁用' : '已启用'}）`
                : `【${res.entryName}】${res.content.slice(0, 140)}`);
            }
          }
        } else {
          host.notice(`当前环境不支持 /${cmd} 查询世界书`);
        }
        break;
      }

      case 'setwi': {
        const { named, positional } = parseNamedArgsAndRest(arg);
        const bookName = stripSurroundingQuotes(named.file || named.book || '').trim() || undefined;
        const query = stripSurroundingQuotes(named.key || named.entry || '').trim();
        const rawEnabled = (named.enabled || named.state || '').trim().toLowerCase();
        const enabled = rawEnabled === 'on' || rawEnabled === 'true' || rawEnabled === '1'
          ? true
          : (rawEnabled === 'off' || rawEnabled === 'false' || rawEnabled === '0' ? false : undefined);
        const content = stripSurroundingQuotes(positional || '').trim() || undefined;
        if (!query || (content === undefined && enabled === undefined)) {
          host.notice('用法：/setwi key=<条目名或词> [file=世界书名] [enabled=on|off] [新正文]');
        } else if (host.mutateWorldbookEntry) {
          const res = host.mutateWorldbookEntry({ query, bookName, content, enabled });
          state.pipe = res;
          if (isStandaloneSingle && res) host.notice(res);
        } else {
          host.notice('当前环境不支持 /setwi 修改世界书');
        }
        break;
      }

      case 'createwi': {
        const { named, positional } = parseNamedArgsAndRest(arg);
        const bookName = stripSurroundingQuotes(named.file || named.book || '').trim() || undefined;
        const name = stripSurroundingQuotes(named.comment || named.name || named.key || '').trim();
        const keywords = parseSlashStringList(named.key || named.keys || name);
        const content = stripSurroundingQuotes(positional || state.pipe || '').trim();
        if (!content || (!name && keywords.length === 0)) {
          host.notice('用法：/createwi key=<关键词> [comment=标题] [file=世界书名] <设定正文>');
        } else if (host.createWorldbookEntry) {
          const res = host.createWorldbookEntry({
            bookName,
            name: name || keywords[0] || '动态设定',
            keywords,
            content,
          });
          state.pipe = res;
          if (isStandaloneSingle && res) host.notice(res);
        } else {
          host.notice('当前环境不支持 /createwi 创建世界书词条');
        }
        break;
      }

      case 'random': {
        const candidates = parseSlashStringList(arg || state.pipe || '');
        if (candidates.length === 0) {
          host.notice('用法：/random 选项A, 选项B, 选项C');
          state.pipe = '';
        } else {
          const rng = host.rng || Math.random;
          const idx = Math.floor(Math.min(0.9999999, Math.max(0, rng())) * candidates.length);
          const picked = candidates[idx];
          state.pipe = picked;
          if (isStandaloneSingle) host.notice(`🎲 随机抽中：${picked}`);
        }
        break;
      }

      case 'calc': {
        const expr = stripSurroundingQuotes(arg || state.pipe || '').trim();
        const result = evaluateSafeArithmeticExpression(expr);
        if (result === null) {
          host.notice('用法：/calc <安全四则算式，如 (12 + 8) * 1.5>');
          state.pipe = '';
        } else {
          const formatted = Number.isInteger(result) ? String(result) : String(Math.round(result * 10_000) / 10_000);
          state.pipe = formatted;
          if (isStandaloneSingle) host.notice(`🧮 ${expr} = ${formatted}`);
        }
        break;
      }

      case 'char-info': {
        const field = stripSurroundingQuotes(arg).trim().toLowerCase() || undefined;
        if (host.getCharacterInfo) {
          const val = host.getCharacterInfo(field);
          state.pipe = val;
          if (isStandaloneSingle) host.notice(val ? val.slice(0, 160) : '该角色卡字段为空');
        } else {
          host.notice('当前环境不支持 /char-info 读取角色卡信息');
        }
        break;
      }

      case 'expression-list': {
        const { named, positional } = parseNamedArgsAndRest(arg);
        const rawFmt = (named.format || named.return || 'text').trim().toLowerCase();
        const format: 'text' | 'json' | 'csv' = rawFmt === 'json' ? 'json' : (rawFmt === 'csv' ? 'csv' : 'text');
        const filter = stripSurroundingQuotes(named.filter || positional || '').trim() || undefined;
        if (host.listExpressions) {
          const out = host.listExpressions({ filter, format });
          state.pipe = out;
          if (isStandaloneSingle) host.notice(out ? `😊 可用表情：${out.slice(0, 200)}` : '当前角色暂无匹配立绘表情');
        } else {
          host.notice('当前环境不支持 /expression-list 列出表情');
        }
        break;
      }

      case 'context-cutoff':
      case 'cutoff': {
        if (host.getContextCutoffSummary) {
          const summary = host.getContextCutoffSummary();
          state.pipe = summary;
          if (isStandaloneSingle && summary) host.notice(summary);
        } else {
          host.notice('当前环境不支持 /context-cutoff 上下文截断查询');
        }
        break;
      }

      case 'wi-recommend': {
        if (host.openWorldbookRecommender) {
          const res = host.openWorldbookRecommender();
          state.pipe = res;
          if (isStandaloneSingle && res) host.notice(res);
        } else {
          host.notice('当前环境不支持 /wi-recommend AI 世界书提炼');
        }
        break;
      }

      case 'persona-overlay': {
        const text = stripSurroundingQuotes(arg || '').trim() || undefined;
        if (host.managePersonaOverlay) {
          const res = host.managePersonaOverlay(text);
          state.pipe = res;
          if (isStandaloneSingle && res) host.notice(res);
        } else {
          host.notice('当前环境不支持 /persona-overlay 临时人设补丁');
        }
        break;
      }

      case 'annotate': {
        const { named, positional } = parseNamedArgsAndRest(arg);
        const idxRaw = named.id !== undefined ? Number(named.id) : -1;
        if ((named.id !== undefined && !/^[+-]?\d+$/.test(named.id)) || !Number.isSafeInteger(idxRaw)) {
          state.pipe = '';
          state.abortedReason = '私人批注的楼层 id 必须为整数，未修改消息';
          break;
        }
        const targetIndex = idxRaw;
        const noteText = stripSurroundingQuotes(positional || state.pipe || '').trim();
        if (!noteText) {
          host.notice('用法：/annotate [id=-1] <私人批注内容 | clear>（仅本地可见，不发给 AI）');
        } else if (host.annotateMessage) {
          const res = await host.annotateMessage(targetIndex, noteText);
          if (typeof res !== 'string') {
            state.pipe = '';
            state.abortedReason = res.error;
            break;
          }
          state.pipe = res;
          if (isStandaloneSingle && res) host.notice(res);
        } else {
          host.notice('当前环境不支持 /annotate 消息私人批注');
        }
        break;
      }

      case 'autotitle': {
        if (host.autoGenerateBranchTitle) {
          const title = await host.autoGenerateBranchTitle();
          state.pipe = title || '';
          if (isStandaloneSingle && title) host.notice(title);
        } else {
          host.notice('当前环境不支持 /autotitle 自动拟定章节标题');
        }
        break;
      }

      case 'inrep': {
        if (host.openSlopInspector) {
          const res = host.openSlopInspector();
          state.pipe = res;
          if (isStandaloneSingle && res) host.notice(res);
        } else {
          host.notice('当前环境不支持 /inrep 复读与套话体检');
        }
        break;
      }

      case 'polish': {
        const spec = stripSurroundingQuotes(arg || '').trim() || undefined;
        if (host.polishLastMessage) {
          const res = await host.polishLastMessage(spec);
          state.pipe = res || '';
          if (isStandaloneSingle && res) host.notice(res);
        } else {
          host.notice('当前环境不支持 /polish 无损润色改写');
        }
        break;
      }

      case 'upgrade-draft': {
        const draftText = stripSurroundingQuotes(arg || state.pipe || '').trim();
        if (!draftText) {
          host.notice('用法：/upgrade-draft <简短动作草稿>');
        } else if (host.upgradeDraftInput) {
          const upgraded = await host.upgradeDraftInput(draftText);
          state.pipe = upgraded || '';
          if (isStandaloneSingle && upgraded) host.notice('✨ 草稿已润色并填入输入框，确认后即可发送');
        } else {
          host.notice('当前环境不支持 /upgrade-draft 草稿润色');
        }
        break;
      }

      case 'novel': {
        if (host.openNovelReader) {
          const res = host.openNovelReader();
          state.pipe = res;
          if (isStandaloneSingle && res) host.notice(res);
        } else {
          host.notice('当前环境不支持 /novel 纯享小说阅读器');
        }
        break;
      }

      case 'wi-active': {
        if (host.listActiveWorldbookTriggers) {
          const res = host.listActiveWorldbookTriggers();
          state.pipe = res;
          if (isStandaloneSingle && res) host.notice(res);
        } else {
          host.notice('当前环境不支持 /wi-active 查看本轮命中世界书');
        }
        break;
      }

      case 'collapse-range': {
        if (host.openChapterCollapse) {
          const res = host.openChapterCollapse();
          state.pipe = res;
          if (isStandaloneSingle && res) host.notice(res);
        } else {
          host.notice('当前环境不支持 /collapse-range 分段章回折叠');
        }
        break;
      }

      case 'chapter': {
        const title = stripSurroundingQuotes(arg || '').trim() || undefined;
        if (host.markChapter) {
          const res = host.markChapter(title);
          state.pipe = res;
          if (isStandaloneSingle && res) host.notice(res);
        } else {
          host.notice('当前环境不支持 /chapter 剧情章节标记');
        }
        break;
      }

      case 'note-interval': {
        const raw = stripSurroundingQuotes(arg || '').trim();
        const parsed = raw ? Number(raw) : undefined;
        if (raw && (!Number.isFinite(parsed) || (parsed as number) < 1 || (parsed as number) > 20)) {
          host.notice('用法：/note-interval <1..20>（例如 /note-interval 3 表示每 3 轮注入一次）');
          break;
        }
        if (host.manageAuthorNoteInterval) {
          const res = host.manageAuthorNoteInterval(parsed !== undefined ? Math.round(parsed) : undefined);
          state.pipe = res;
          if (isStandaloneSingle && res) host.notice(res);
        } else {
          host.notice('当前环境不支持 /note-interval');
        }
        break;
      }

      case 'wi-get-timed-effect': {
        const { named, positional } = parseNamedArgsAndRest(arg, new Set(['effect', 'uid', 'entry', 'file', 'book', 'format']));
        const effRaw = String(named.effect || 'cooldown').toLowerCase();
        const effect: 'sticky' | 'cooldown' | 'delay' = effRaw === 'sticky' ? 'sticky' : (effRaw === 'delay' ? 'delay' : 'cooldown');
        const entryQuery = stripSurroundingQuotes(named.uid || named.entry || positional || '').trim();
        const format = String(named.format || '').toLowerCase();
        if (!entryQuery) {
          host.notice('用法：/wi-get-timed-effect [file=世界书] [format=number|boolean] effect=sticky|cooldown|delay <词条名或ID>');
          break;
        }
        if (host.getWorldbookTimedEffect) {
          const res = host.getWorldbookTimedEffect(entryQuery, effect);
          const numMatch = res.match(/-?\d+/);
          const numVal = numMatch ? Number(numMatch[0]) : 0;
          if (format === 'number') state.pipe = String(numVal);
          else if (format === 'boolean' || format === 'bool') state.pipe = numVal > 0 ? 'true' : 'false';
          else state.pipe = res;
          if (isStandaloneSingle && state.pipe) host.notice(state.pipe);
        } else {
          host.notice('当前环境不支持 /wi-get-timed-effect');
        }
        break;
      }

      case 'wi-set-timed-effect': {
        const { named, positional } = parseNamedArgsAndRest(arg, new Set(['effect', 'turns', 'value', 'uid', 'entry', 'file', 'book']));
        const effRaw = String(named.effect || 'cooldown').toLowerCase();
        const effect: 'sticky' | 'cooldown' = effRaw === 'sticky' ? 'sticky' : 'cooldown';
        const rawVal = String(named.turns ?? named.value ?? '0').trim().toLowerCase();
        const entryQuery = stripSurroundingQuotes(named.uid || named.entry || positional || '').trim();
        let turns: number;
        if (rawVal === 'off' || rawVal === 'false') {
          turns = 0;
        } else if (rawVal === 'on' || rawVal === 'true') {
          turns = 1;
        } else if (rawVal === 'toggle') {
          const curStr = host.getWorldbookTimedEffect ? host.getWorldbookTimedEffect(entryQuery, effect) : '0';
          const curNum = Number((curStr.match(/-?\d+/) || ['0'])[0]);
          turns = curNum > 0 ? 0 : 1;
        } else {
          turns = Number(rawVal);
        }
        if (!entryQuery || !Number.isFinite(turns)) {
          host.notice('用法：/wi-set-timed-effect [file=世界书] effect=sticky|cooldown turns=0|on|off|toggle <词条名或ID>');
          break;
        }
        if (host.setWorldbookTimedEffect) {
          const res = host.setWorldbookTimedEffect(entryQuery, effect, Math.max(0, Math.round(turns)));
          state.pipe = res;
          if (isStandaloneSingle && res) host.notice(res);
        } else {
          host.notice('当前环境不支持 /wi-set-timed-effect');
        }
        break;
      }

      case 'wi-list-entries': {
        const { named, positional } = parseNamedArgsAndRest(arg, new Set(['book', 'file', 'format']));
        const bookName = stripSurroundingQuotes(named.book || named.file || positional || '').trim() || undefined;
        const format: 'text' | 'json' = String(named.format || '').toLowerCase() === 'json' ? 'json' : 'text';
        if (host.listWorldbookEntries) {
          const res = host.listWorldbookEntries(bookName, format);
          state.pipe = res;
          if (isStandaloneSingle && res) host.notice(res);
        } else {
          host.notice('当前环境不支持 /wi-list-entries');
        }
        break;
      }

      case 'wi-get-entry': {
        const { named, positional } = parseNamedArgsAndRest(arg, new Set(['book', 'file', 'uid', 'entry', 'key']));
        const bookName = stripSurroundingQuotes(named.book || named.file || '').trim() || undefined;
        const query = stripSurroundingQuotes(named.uid || named.entry || named.key || positional || state.pipe || '').trim();
        if (!query) {
          host.notice('用法：/wi-get-entry [book=世界书名] <词条名或关键词>');
          break;
        }
        if (host.queryWorldbookEntry) {
          const hit = host.queryWorldbookEntry(query, bookName);
          state.pipe = hit.found ? hit.content : '';
          if (isStandaloneSingle) {
            host.notice(hit.found ? `📖 ${hit.bookName || '世界书'} · ${hit.entryName || query}：${hit.content.slice(0, 120)}` : `未找到世界书词条「${query}」`);
          }
        } else {
          host.notice('当前环境不支持 /wi-get-entry');
        }
        break;
      }

      case 'wi-set-entry': {
        const { named, positional } = parseNamedArgsAndRest(arg, new Set(['book', 'file', 'field', 'key', 'uid', 'entry', 'enabled', 'constant', 'order']));
        const bookName = stripSurroundingQuotes(named.book || named.file || '').trim() || undefined;
        const query = stripSurroundingQuotes(named.uid || named.entry || named.key || '').trim();
        const field = String(named.field || 'content').toLowerCase();
        const rawVal = stripSurroundingQuotes(positional || state.pipe || '').trim();
        if (!query) {
          host.notice('用法：/wi-set-entry [book=世界书名] [field=content|enabled|constant|key|order] key=<词条名> <新值>');
          break;
        }
        if (host.mutateWorldbookEntry) {
          const params: Parameters<NonNullable<TavernSlashScriptHost['mutateWorldbookEntry']>>[0] = { query, bookName };
          if (named.enabled !== undefined) {
            params.enabled = !['off', 'false', '0'].includes(String(named.enabled).toLowerCase());
          }
          if (named.constant !== undefined) {
            params.constant = ['on', 'true', '1'].includes(String(named.constant).toLowerCase());
          }
          if (named.order !== undefined && Number.isFinite(Number(named.order))) {
            params.order = Math.round(Number(named.order));
          }
          if (rawVal) {
            if (field === 'enabled') {
              params.enabled = !['off', 'false', '0'].includes(rawVal.toLowerCase());
            } else if (field === 'constant') {
              params.constant = ['on', 'true', '1'].includes(rawVal.toLowerCase());
            } else if (field === 'key' || field === 'keys' || field === 'keywords') {
              params.keywords = parseSlashStringList(rawVal);
            } else if (field === 'order' && Number.isFinite(Number(rawVal))) {
              params.order = Math.round(Number(rawVal));
            } else {
              params.content = rawVal;
            }
          }
          const res = host.mutateWorldbookEntry(params);
          state.pipe = res;
          if (isStandaloneSingle && res) host.notice(res);
        } else {
          host.notice('当前环境不支持 /wi-set-entry');
        }
        break;
      }

      case 'wi-create-entry': {
        const { named, positional } = parseNamedArgsAndRest(arg, new Set(['book', 'file', 'key', 'keys', 'name', 'comment']));
        const bookName = stripSurroundingQuotes(named.book || named.file || '').trim() || undefined;
        const name = stripSurroundingQuotes(named.name || named.comment || named.key || '').trim();
        const keywords = parseSlashStringList(named.key || named.keys || name);
        const content = stripSurroundingQuotes(positional || state.pipe || '').trim();
        if (!content || (!name && keywords.length === 0)) {
          host.notice('用法：/wi-create-entry [book=世界书名] key=<关键词> [name=标题] <正文>');
          break;
        }
        if (host.createWorldbookEntry) {
          const res = host.createWorldbookEntry({
            bookName,
            name: name || keywords[0] || '动态设定',
            keywords,
            content,
          });
          state.pipe = res;
          if (isStandaloneSingle && res) host.notice(res);
        } else {
          host.notice('当前环境不支持 /wi-create-entry');
        }
        break;
      }

      case 'wi-delete-entry': {
        const { named, positional } = parseNamedArgsAndRest(arg, new Set(['book', 'file', 'uid', 'entry', 'key']));
        const bookName = stripSurroundingQuotes(named.book || named.file || '').trim() || undefined;
        const query = stripSurroundingQuotes(named.uid || named.entry || named.key || positional || state.pipe || '').trim();
        if (!query) {
          host.notice('用法：/wi-delete-entry [book=世界书名] <词条名或ID>');
          break;
        }
        if (host.deleteWorldbookEntry) {
          const res = host.deleteWorldbookEntry(query, bookName);
          state.pipe = res;
          if (isStandaloneSingle && res) host.notice(res);
        } else {
          host.notice('当前环境不支持 /wi-delete-entry');
        }
        break;
      }

      case 'persona-list': {
        const { named } = parseNamedArgsAndRest(arg, new Set(['format']));
        const format: 'text' | 'json' = String(named.format || '').toLowerCase() === 'json' ? 'json' : 'text';
        if (host.listPersonas) {
          const res = host.listPersonas(format);
          state.pipe = res;
          if (isStandaloneSingle && res) host.notice(res);
        } else {
          host.notice('当前环境不支持 /persona-list');
        }
        break;
      }

      case 'char-find': {
        const { named, positional } = parseNamedArgsAndRest(arg, new Set(['format']));
        const format: 'text' | 'json' = String(named.format || '').toLowerCase() === 'json' ? 'json' : 'text';
        const query = stripSurroundingQuotes(positional || state.pipe || '').trim();
        if (host.findCharacters) {
          const res = host.findCharacters(query, format);
          state.pipe = res;
          if (isStandaloneSingle && res) host.notice(res);
        } else {
          host.notice('当前环境不支持 /char-find');
        }
        break;
      }

      case 'bg-list': {
        const { named } = parseNamedArgsAndRest(arg, new Set(['format']));
        const format: 'text' | 'json' = String(named.format || '').toLowerCase() === 'json' ? 'json' : 'text';
        if (host.listBackgrounds) {
          const res = host.listBackgrounds(format);
          state.pipe = res;
          if (isStandaloneSingle && res) host.notice(res);
        } else {
          host.notice('当前环境不支持 /bg-list');
        }
        break;
      }

      case 'bg-lock':
      case 'bg-unlock': {
        const locked = cmd === 'bg-lock';
        if (host.setBackgroundLock) {
          const res = await host.setBackgroundLock(locked);
          state.pipe = res;
          if (isStandaloneSingle && res) host.notice(res);
        } else {
          host.notice(`当前环境不支持 /${cmd}`);
        }
        break;
      }

      case 'reasoning-collapse':
      case 'reasoning-expand': {
        const collapsed = cmd === 'reasoning-collapse';
        if (host.setAllReasoningCollapsed) {
          const res = host.setAllReasoningCollapsed(collapsed);
          state.pipe = res;
          if (isStandaloneSingle && res) host.notice(res);
        } else {
          host.notice(`当前环境不支持 /${cmd}`);
        }
        break;
      }

      case 'reasoning-toggle': {
        if (host.toggleReasoningDisplay) {
          const res = host.toggleReasoningDisplay();
          state.pipe = res;
          if (isStandaloneSingle && res) host.notice(res);
        } else {
          host.notice('当前环境不支持 /reasoning-toggle');
        }
        break;
      }

      case 'trimstart': {
        // ST 1.20.0 `/trimstart`：裁去开头不完整半句，识别 `.` / `!` / `?` / `。` / `！` / `？` / 换行符作为句尾边界
        const source = stripSurroundingQuotes(arg || state.pipe || '');
        const match = source.match(/^[\s\S]*?(?:[.!?。！？]+|\r?\n)\s*/);
        const trimmed = match ? source.slice(match[0].length) : source;
        state.pipe = trimmed;
        if (isStandaloneSingle && trimmed) host.notice(trimmed.slice(0, 140));
        break;
      }

      case 'custom-css': {
        const lower = stripSurroundingQuotes(arg).trim().toLowerCase();
        const mode: 'on' | 'off' | 'toggle' = (lower === 'on' || lower === 'true' || lower === '1' || lower === '开')
          ? 'on'
          : (lower === 'off' || lower === 'false' || lower === '0' || lower === '关')
            ? 'off'
            : 'toggle';
        if (host.toggleCustomCss) {
          const res = host.toggleCustomCss(mode);
          state.pipe = res;
          if (isStandaloneSingle && res) host.notice(res);
        } else {
          host.notice('当前环境不支持 /custom-css');
        }
        break;
      }

      case 'hide-all':
      case 'unhide-all': {
        const hide = cmd === 'hide-all';
        if (host.setHideAllMessages) {
          const res = host.setHideAllMessages(hide);
          state.pipe = res;
          if (isStandaloneSingle && res) host.notice(res);
        } else if (host.setHideRange) {
          host.setHideRange(0, 999999, hide);
          state.pipe = hide ? 'hidden' : 'visible';
        } else {
          host.notice(`当前环境不支持 /${cmd}`);
        }
        break;
      }

      case 'persona-create':
      case 'persona-update': {
        const action = cmd === 'persona-create' ? 'create' : 'update';
        const { named, positional } = parseNamedArgsAndRest(arg, new Set(['name', 'title']));
        const name = stripSurroundingQuotes(named.name || named.title || '').trim();
        const description = stripSurroundingQuotes(positional || '').trim();
        if (!name) {
          host.notice(`用法：/${cmd} name=<人设名称> <人设描述>`);
          break;
        }
        if (host.managePersonaOp) {
          const res = host.managePersonaOp({ action, name, description });
          state.pipe = res;
          if (isStandaloneSingle && res) host.notice(res);
        } else {
          host.notice(`当前环境不支持 /${cmd}`);
        }
        break;
      }

      case 'persona-delete': {
        const name = stripSurroundingQuotes(arg || '').trim();
        if (!name) {
          host.notice('用法：/persona-delete <人设名称>');
          break;
        }
        if (host.managePersonaOp) {
          const res = host.managePersonaOp({ action: 'delete', name });
          state.pipe = res;
          if (isStandaloneSingle && res) host.notice(res);
        } else {
          host.notice('当前环境不支持 /persona-delete');
        }
        break;
      }

      case 'persona-lock': {
        const raw = stripSurroundingQuotes(arg || 'toggle').trim().toLowerCase();
        const lockMode: 'on' | 'off' | 'toggle' = raw === 'on' || raw === 'true' || raw === '1'
          ? 'on'
          : (raw === 'off' || raw === 'false' || raw === '0' ? 'off' : 'toggle');
        if (host.managePersonaOp) {
          const res = host.managePersonaOp({ action: 'lock', lockMode });
          state.pipe = res;
          if (isStandaloneSingle && res) host.notice(res);
        } else {
          host.notice('当前环境不支持 /persona-lock');
        }
        break;
      }

      case 'length': {
        const raw = stripSurroundingQuotes(arg || '').trim().toLowerCase();
        const mapped = raw === 'short' || raw === '短' || raw === '短句'
          ? 'short'
          : raw === 'medium' || raw === '中' || raw === '中篇'
            ? 'medium'
            : raw === 'long' || raw === '长' || raw === '长文'
              ? 'long'
              : raw === 'off' || raw === 'default' || raw === '默认' || raw === '关'
                ? 'off'
                : undefined;
        if (raw && !mapped) {
          host.notice('用法：/length [off|short|medium|long]（留空查看当前篇幅目标）');
          break;
        }
        if (host.setReplyLengthTarget) {
          const res = host.setReplyLengthTarget(mapped);
          state.pipe = res;
          if (isStandaloneSingle && res) host.notice(res);
        } else {
          host.notice('当前环境不支持 /length');
        }
        break;
      }

      case 'bio': {
        if (host.openCharacterBio) {
          const res = host.openCharacterBio();
          state.pipe = res;
          if (isStandaloneSingle && res) host.notice(res);
        } else {
          host.notice('当前环境不支持 /bio 角色设定速查');
        }
        break;
      }

      case 'merge-archive': {
        const query = stripSurroundingQuotes(arg || '').trim() || undefined;
        if (host.mergeArchiveByName) {
          const res = host.mergeArchiveByName(query);
          state.pipe = res;
          if (isStandaloneSingle && res) host.notice(res);
        } else {
          host.notice('当前环境不支持 /merge-archive 合并剧情存档');
        }
        break;
      }

      case 'dicetray': {
        if (host.openDiceTray) {
          const res = host.openDiceTray();
          state.pipe = res;
          if (isStandaloneSingle && res) host.notice(res);
        } else {
          host.notice('当前环境不支持 /dicetray 可视化骰盘');
        }
        break;
      }

      case 'quote-card': {
        const floorNum = Number(stripSurroundingQuotes(arg).trim());
        const validFloor = Number.isInteger(floorNum) && floorNum > 0 ? floorNum : undefined;
        if (host.openQuoteCard) {
          const res = host.openQuoteCard(validFloor);
          state.pipe = res;
          if (isStandaloneSingle && res) host.notice(res);
        } else {
          host.notice('当前环境不支持 /quote-card 金句海报生成器');
        }
        break;
      }

      case 'save-as-lore': {
        const { named, positional } = parseNamedArgsAndRest(arg);
        const idxRaw = named.id !== undefined ? Number(named.id) : -1;
        const targetIndex = Number.isInteger(idxRaw) ? idxRaw : -1;
        const entryName = stripSurroundingQuotes(positional || named.name || '').trim();
        if (!entryName) {
          host.notice('用法：/save-as-lore [id=-1] <词条名>');
        } else if (host.saveMessageAsLore) {
          const res = host.saveMessageAsLore(targetIndex, entryName);
          state.pipe = res;
          if (isStandaloneSingle && res) host.notice(res);
        } else {
          host.notice('当前环境不支持 /save-as-lore 沉淀世界书词条');
        }
        break;
      }

      case 'stats': {
        const spec = stripSurroundingQuotes(arg || '').trim() || undefined;
        if (host.manageCharacterStats) {
          const res = await host.manageCharacterStats(spec);
          state.pipe = res || '';
          if (isStandaloneSingle && res) host.notice(res);
        } else {
          host.notice('当前环境不支持 /stats 角色数值面板');
        }
        break;
      }

      case 'perf': {
        if (host.getPerformanceTelemetry) {
          const res = host.getPerformanceTelemetry();
          state.pipe = res;
          if (isStandaloneSingle && res) host.notice(res);
        } else {
          host.notice('当前环境不支持 /perf 性能遥测');
        }
        break;
      }

      case 'extract-branch': {
        const match = arg.trim().match(/^(\d+)\s*[-~到至]\s*(\d+)(?:\s+([\s\S]+))?$/);
        if (!match) {
          host.notice('用法：/extract-branch <起始楼-结束楼> [支线标题]（例如 /extract-branch 10-25 雨夜支线）');
        } else if (host.extractBranchRange) {
          const startFloor = Number(match[1]);
          const endFloor = Number(match[2]);
          const title = stripSurroundingQuotes(match[3] || '').trim() || undefined;
          const res = await host.extractBranchRange(startFloor, endFloor, title);
          state.pipe = res || '';
          if (isStandaloneSingle && res) host.notice(res);
        } else {
          host.notice('当前环境不支持 /extract-branch 区间抽离支线');
        }
        break;
      }

      case 'cost': {
        if (host.getChatCostEstimate) {
          const res = await host.getChatCostEstimate();
          state.pipe = res;
          if (isStandaloneSingle && res) host.notice(res);
        } else {
          host.notice('当前环境不支持 /cost 费用估算');
        }
        break;
      }

      case 'relations': {
        if (host.openGroupRelations) {
          const res = host.openGroupRelations();
          state.pipe = res;
          if (isStandaloneSingle && res) host.notice(res);
        } else {
          host.notice('当前环境不支持 /relations 人物关系网');
        }
        break;
      }

      case 'snippet': {
        const query = stripSurroundingQuotes(arg || '').trim() || undefined;
        if (host.applyPhraseSnippet) {
          const res = await host.applyPhraseSnippet(query);
          state.pipe = res;
          if (isStandaloneSingle && res) host.notice(res);
        } else {
          host.notice('当前环境不支持 /snippet 短语收藏夹');
        }
        break;
      }

      case 'palette':
      case 'cmd': {
        if (host.openCommandPalette) {
          const res = host.openCommandPalette();
          state.pipe = res;
          if (isStandaloneSingle && res) host.notice(res);
        } else {
          host.notice('当前环境不支持 /palette 全局命令面板');
        }
        break;
      }

      case 'pin-context': {
        const { named, positional } = parseNamedArgsAndRest(arg);
        const rawIdx = named.id ?? (positional || '-1');
        const targetIndex = Number(rawIdx);
        if (!/^[+-]?\d+$/.test(rawIdx) || !Number.isSafeInteger(targetIndex)) {
          state.pipe = '';
          state.abortedReason = '上下文钉选的楼层 id 必须为整数，未修改消息';
          break;
        }
        if (host.toggleMessageContextPin) {
          const res = await host.toggleMessageContextPin(targetIndex);
          if (typeof res !== 'string') {
            state.pipe = '';
            state.abortedReason = res.error;
            break;
          }
          state.pipe = res;
          if (isStandaloneSingle && res) host.notice(res);
        } else {
          host.notice('当前环境不支持 /pin-context 上下文钉选');
        }
        break;
      }

      case 'extract-npc': {
        const npcName = stripSurroundingQuotes(arg || state.pipe || '').trim();
        if (!npcName) {
          host.notice('用法：/extract-npc <NPC 名称>（从当前对话自动提炼为独立角色卡）');
        } else if (host.extractNpcToCard) {
          const res = await host.extractNpcToCard(npcName);
          state.pipe = res || '';
          if (isStandaloneSingle && res) host.notice(res);
        } else {
          host.notice('当前环境不支持 /extract-npc 提炼 NPC 角色卡');
        }
        break;
      }

      case 'choices': {
        if (host.openStoryChoices) {
          const res = host.openStoryChoices();
          state.pipe = res;
          if (isStandaloneSingle && res) host.notice(res);
        } else {
          host.notice('当前环境不支持 /choices 剧情分支选项');
        }
        break;
      }

      case 'clock': {
        const spec = stripSurroundingQuotes(arg || '').trim();
        if (host.manageWorldClock) {
          const res = await host.manageWorldClock(spec || undefined);
          state.pipe = res;
          if (isStandaloneSingle && res) host.notice(res);
        } else {
          host.notice('当前环境不支持 /clock 世界时钟');
        }
        break;
      }

      case 'compare-swipes': {
        const { named, positional } = parseNamedArgsAndRest(arg);
        const rawIdx = named.id !== undefined ? Number(named.id) : (positional ? Number(positional) : -1);
        const targetIndex = Number.isInteger(rawIdx) ? rawIdx : -1;
        if (host.openSwipeComparator) {
          const res = host.openSwipeComparator(targetIndex);
          state.pipe = res;
          if (isStandaloneSingle && res) host.notice(res);
        } else {
          host.notice('当前环境不支持 /compare-swipes 候选差异对比');
        }
        break;
      }

      case 'stage':
      case 'ooc': {
        const spec = stripSurroundingQuotes(arg || '').trim();
        if (host.manageDirectorStage) {
          const res = await host.manageDirectorStage(spec || undefined);
          state.pipe = res;
          if (isStandaloneSingle && res) host.notice(res);
        } else {
          host.notice('当前环境不支持 /stage 导演舞台指令');
        }
        break;
      }

      case 'oracle':
      case 'twist': {
        const spec = stripSurroundingQuotes(arg || '').trim();
        if (host.runPlotOracle) {
          const res = await host.runPlotOracle(cmd === 'twist' ? 'twist' : 'oracle', spec || undefined);
          state.pipe = res;
          if (isStandaloneSingle && res) host.notice(res);
        } else {
          host.notice('当前环境不支持 /oracle 命运神谕');
        }
        break;
      }

      case 'analytics': {
        if (host.openWritingAnalytics) {
          const res = host.openWritingAnalytics();
          state.pipe = res;
          if (isStandaloneSingle && res) host.notice(res);
        } else {
          host.notice('当前环境不支持 /analytics 创作复盘统计');
        }
        break;
      }

      case 'inv':
      case 'bag': {
        const spec = stripSurroundingQuotes(arg || '').trim();
        if (host.manageInventory) {
          const res = await host.manageInventory(spec || undefined);
          state.pipe = res;
          if (isStandaloneSingle && res) host.notice(res);
        } else {
          host.notice('当前环境不支持 /inv 背包管理');
        }
        break;
      }

      case 'clues':
      case 'foreshadow': {
        const spec = stripSurroundingQuotes(arg || '').trim();
        if (host.manageClueBoard) {
          const res = await host.manageClueBoard(spec || undefined);
          state.pipe = res;
          if (isStandaloneSingle && res) host.notice(res);
        } else {
          host.notice('当前环境不支持 /clues 伏笔线索板');
        }
        break;
      }

      case 'banword': {
        const spec = stripSurroundingQuotes(arg || '').trim();
        if (host.manageWordBan) {
          const res = await host.manageWordBan(spec || undefined);
          state.pipe = res;
          if (isStandaloneSingle && res) host.notice(res);
        } else {
          host.notice('当前环境不支持 /banword 禁词护栏');
        }
        break;
      }

      case 'pov':
      case 'style-lock': {
        const spec = stripSurroundingQuotes(arg || '').trim();
        if (host.manageNarrativeStyle) {
          const res = await host.manageNarrativeStyle(spec || undefined);
          state.pipe = res;
          if (isStandaloneSingle && res) host.notice(res);
        } else {
          host.notice('当前环境不支持 /pov 叙事视角与文风锁');
        }
        break;
      }

      case 'arc':
      case 'beats': {
        const spec = stripSurroundingQuotes(arg || '').trim();
        if (host.manageArcBeats) {
          const res = await host.manageArcBeats(spec || undefined);
          state.pipe = res;
          if (isStandaloneSingle && res) host.notice(res);
        } else {
          host.notice('当前环境不支持 /arc 章节节拍表');
        }
        break;
      }

      case 'map':
      case 'travel': {
        const spec = stripSurroundingQuotes(arg || '').trim();
        if (host.manageLocationMap) {
          const res = await host.manageLocationMap(spec || undefined);
          state.pipe = res;
          if (isStandaloneSingle && res) host.notice(res);
        } else {
          host.notice('当前环境不支持 /map 空间地图');
        }
        break;
      }

      case 'outfit':
      case 'wardrobe': {
        const spec = stripSurroundingQuotes(arg || '').trim();
        if (host.manageWardrobe) {
          const res = await host.manageWardrobe(spec || undefined);
          state.pipe = res;
          if (isStandaloneSingle && res) host.notice(res);
        } else {
          host.notice('当前环境不支持 /outfit 结构化衣橱');
        }
        break;
      }

      case 'voice-style': {
        if (host.openSpeechStyle) {
          const res = host.openSpeechStyle();
          state.pipe = res;
          if (isStandaloneSingle && res) host.notice(res);
        } else {
          host.notice('当前环境不支持 /voice-style 角色语言指纹');
        }
        break;
      }

      case 'factions': {
        const spec = stripSurroundingQuotes(arg || '').trim();
        if (host.manageFactions) {
          const res = await host.manageFactions(spec || undefined);
          state.pipe = res;
          if (isStandaloneSingle && res) host.notice(res);
        } else {
          host.notice('当前环境不支持 /factions 势力声望');
        }
        break;
      }

      case 'effects':
      case 'buff': {
        const spec = stripSurroundingQuotes(arg || '').trim();
        if (host.manageStatusEffects) {
          const res = await host.manageStatusEffects(spec || undefined);
          state.pipe = res;
          if (isStandaloneSingle && res) host.notice(res);
        } else {
          host.notice('当前环境不支持 /effects 临时状态栏');
        }
        break;
      }

      case 'sms':
      case 'inbox': {
        const spec = stripSurroundingQuotes(arg || '').trim();
        if (host.manageInWorldMessages) {
          const res = await host.manageInWorldMessages(spec || undefined);
          state.pipe = res;
          if (isStandaloneSingle && res) host.notice(res);
        } else {
          host.notice('当前环境不支持 /sms 世界内收件箱');
        }
        break;
      }

      case 'oaths':
      case 'vow': {
        const spec = stripSurroundingQuotes(arg || '').trim();
        if (host.manageContractsLedger) {
          const res = await host.manageContractsLedger(spec || undefined);
          state.pipe = res;
          if (isStandaloneSingle && res) host.notice(res);
        } else {
          host.notice('当前环境不支持 /oaths 契约誓约账本');
        }
        break;
      }

      case 'psyche': {
        if (host.openPsychProfile) {
          const res = host.openPsychProfile();
          state.pipe = res;
          if (isStandaloneSingle && res) host.notice(res);
        } else {
          host.notice('当前环境不支持 /psyche 心理侧写面板');
        }
        break;
      }

      case 'milestone': {
        const spec = stripSurroundingQuotes(arg || '').trim();
        if (host.manageMilestones) {
          const res = await host.manageMilestones(spec || undefined);
          state.pipe = res;
          if (isStandaloneSingle && res) host.notice(res);
        } else {
          host.notice('当前环境不支持 /milestone 名场面纪念册');
        }
        break;
      }

      case 'blueprint': {
        if (host.openOutputBlueprint) {
          const res = host.openOutputBlueprint();
          state.pipe = res;
          if (isStandaloneSingle && res) host.notice(res);
        } else {
          host.notice('当前环境不支持 /blueprint 回复结构蓝图');
        }
        break;
      }
    }
  }

  return anyHandled;
};

// ============================================================
// ST 1.19 `autocomplete/` 斜杠命令与高频宏实时补全目录
// ============================================================

export interface TavernAutocompleteSuggestion {
  kind: 'command' | 'macro';
  token: string;
  insertText: string;
  description: string;
}

const SLASH_AUTOCOMPLETE_CATALOG: TavernAutocompleteSuggestion[] = [
  { kind: 'command', token: '/roll', insertText: '/roll 1d20', description: '掷 RPG 骰子（如 1d20+3、2d6）' },
  { kind: 'command', token: '/setvar', insertText: '/setvar ', description: '设置当前会话变量（/setvar key value）' },
  { kind: 'command', token: '/getvar', insertText: '/getvar ', description: '读取当前会话变量' },
  { kind: 'command', token: '/addvar', insertText: '/addvar ', description: '对变量做数值增减（/addvar hp -10）' },
  { kind: 'command', token: '/setglobalvar', insertText: '/setglobalvar ', description: '设置跨角色全局变量' },
  { kind: 'command', token: '/inject', insertText: '/inject id=rule depth=1 ', description: '临时注入系统指令（支持 ephemeral=true）' },
  { kind: 'command', token: '/flushinject', insertText: '/flushinject', description: '清除所有 /inject 临时注入' },
  { kind: 'command', token: '/sys', insertText: '/sys ', description: '插入系统旁白注记（不触发回复）' },
  { kind: 'command', token: '/send', insertText: '/send ', description: '以玩家身份发送文本' },
  { kind: 'command', token: '/setinput', insertText: '/setinput ', description: '将文本填入输入框（不自动发送）' },
  { kind: 'command', token: '/continue', insertText: '/continue', description: '让角色紧接末尾继续续写' },
  { kind: 'command', token: '/impersonate', insertText: '/impersonate ', description: '让 AI 代替玩家起草下一句台词' },
  { kind: 'command', token: '/gen', insertText: '/gen ', description: '静默调用模型生成中间文本（输出到管道）' },
  { kind: 'command', token: '/hide', insertText: '/hide 0-10', description: '对 AI 隐藏最近 N 条或楼层区间（如 0-20）' },
  { kind: 'command', token: '/unhide', insertText: '/unhide 0-10', description: '恢复最近 N 条或楼层区间对 AI 可见' },
  { kind: 'command', token: '/del', insertText: '/del 1', description: '删除末尾 N 条消息（自动备份）' },
  { kind: 'command', token: '/delname', insertText: '/delname ', description: '按角色名或玩家名批量删除对应消息（自动备份）' },
  { kind: 'command', token: '/delswipe', insertText: '/delswipe', description: '删除最后一条 AI 回复当前选中的烂候选（保留至少 1 条）' },
  { kind: 'command', token: '/while', insertText: '/while {{getvar::hp}} > 0 {: /decvar hp 1 :}', description: 'ST 1.18 条件循环执行子脚本（上限 20 次）' },
  { kind: 'command', token: '/break', insertText: '/break ', description: 'ST 1.18 提前跳出当前 /while 或 /times 循环' },
  { kind: 'command', token: '/message-role', insertText: '/message-role assistant', description: 'ST 1.15 修改指定楼层（默认最新楼）的角色归属' },
  { kind: 'command', token: '/message-name', insertText: '/message-name ', description: 'ST 1.15 修改指定楼层（默认最新楼）的发言人名称' },
  { kind: 'command', token: '/addswipe', insertText: '/addswipe ', description: 'ST 1.19 为最后一条 AI 回复追加一条新候选 (Swipe)' },
  { kind: 'command', token: '/getmessage', insertText: '/getmessage -1', description: 'ST 1.19 读取指定楼层正文到 {{pipe}}' },
  { kind: 'command', token: '/mes-edit', insertText: '/mes-edit ', description: 'ST 1.19 原地修改指定楼层消息正文' },
  { kind: 'command', token: '/costume', insertText: '/costume ', description: 'ST 1.19 切换当前角色的立绘服装套系 (Costume)' },
  { kind: 'command', token: '/expression-set', insertText: '/expression-set blush', description: 'ST 1.19 手动切换当前角色展示的表情差分立绘' },
  { kind: 'command', token: '/show-gallery', insertText: '/show-gallery', description: 'ST 1.19 打开当前角色的跨会话相册画廊' },
  { kind: 'command', token: '/translate', insertText: '/translate ', description: 'ST 1.19 翻译文本并将译文输出到 {{pipe}}' },
  { kind: 'command', token: '/regex-state', insertText: '/regex-state ', description: 'ST 1.19 查询或按名称启停全局正则脚本（名称 on/off/toggle）' },
  { kind: 'command', token: '/expression-fallback', insertText: '/expression-fallback neutral', description: 'ST 1.19 查询或设置角色立绘默认回退表情' },
  { kind: 'command', token: '/wordcount', insertText: '/wordcount ', description: '统计文本或 {{pipe}} 的中英字词数并写入 {{pipe}}' },
  { kind: 'command', token: '/macros', insertText: '/macros ', description: 'ST 1.19 速查全部可用内置宏（支持按关键词过滤）' },
  { kind: 'command', token: '/run', insertText: '/run ', description: 'STscript 调用另一条快捷回复按钮/隐藏子脚本（可简写为 /:标签）' },
  { kind: 'command', token: '/qr-create', insertText: '/qr-create label= ', description: 'STscript 动态创建或更新快捷回复按钮' },
  { kind: 'command', token: '/qr-list', insertText: '/qr-list', description: 'STscript 列出快捷回复按钮清单到 {{pipe}}' },
  { kind: 'command', token: '/qr-update', insertText: '/qr-update label= ', description: 'STscript 按名称更新已有快捷回复按钮内容' },
  { kind: 'command', token: '/qr-delete', insertText: '/qr-delete ', description: 'STscript 按名称删除快捷回复按钮' },
  { kind: 'command', token: '/example-override', insertText: '/example-override mode=append ', description: 'ST 1.14+ 设置或清除本会话专属示例对话覆写' },
  { kind: 'command', token: '/member-disable', insertText: '/member-disable ', description: 'ST 群聊脚本：临时静音指定群成员' },
  { kind: 'command', token: '/member-enable', insertText: '/member-enable ', description: 'ST 群聊脚本：解除指定群成员静音' },
  { kind: 'command', token: '/member-trigger', insertText: '/member-trigger ', description: 'ST 群聊脚本：点名指定群成员立即发言' },
  { kind: 'command', token: '/note-depth', insertText: '/note-depth 4', description: 'ST 作者注释：动态调整 @D 注入深度' },
  { kind: 'command', token: '/note-pos', insertText: '/note-pos in_chat', description: 'ST 作者注释：切换注入位置（in_chat/before_scenario/after_scenario）' },
  { kind: 'command', token: '/getchatname', insertText: '/getchatname', description: '读取当前活跃会话/存档名称到 {{pipe}}' },
  { kind: 'command', token: '/renamechat', insertText: '/renamechat ', description: '重命名当前活跃会话存档标题' },
  { kind: 'command', token: '/findwi', insertText: '/findwi ', description: 'ST 1.19 按名称或关键词检索世界书词条' },
  { kind: 'command', token: '/getwi', insertText: '/getwi ', description: 'ST 1.19 读取指定世界书词条正文到 {{pipe}}' },
  { kind: 'command', token: '/setwi', insertText: '/setwi key= ', description: 'ST 1.19 动态修改世界书词条正文或启停状态' },
  { kind: 'command', token: '/createwi', insertText: '/createwi key= ', description: 'ST 1.19 在当前角色世界书中快速新建词条' },
  { kind: 'command', token: '/random', insertText: '/random 晴天, 雨夜, 雾晨', description: 'STscript 从列表中随机抽取一项输出到 {{pipe}}' },
  { kind: 'command', token: '/calc', insertText: '/calc (10 + 5) * 2', description: '安全计算四则数学表达式并输出结果到 {{pipe}}' },
  { kind: 'command', token: '/char-info', insertText: '/char-info description', description: '读取当前角色卡指定字段（name/description/scenario 等）到 {{pipe}}' },
  { kind: 'command', token: '/checkpoint', insertText: '/checkpoint ', description: '在当前楼层打下检查点快照（不跳出当前对话）' },
  { kind: 'command', token: '/backtomain', insertText: '/backtomain', description: '从分支/检查点一键返回父级主线对话' },
  { kind: 'command', token: '/bg', insertText: '/bg ', description: '锁定当前角色专属背景图（URL / clear 清除）' },
  { kind: 'command', token: '/jump', insertText: '/jump ', description: '长对话一键跳转到指定楼层（楼层号 / top / bottom）' },
  { kind: 'command', token: '/buttons', insertText: '/buttons labels=["选项A","选项B"] ', description: '弹出多选按钮交互框并将点击项送入 {{pipe}}' },
  { kind: 'command', token: '/input', insertText: '/input ', description: '弹出文本输入框并将用户输入送入 {{pipe}}' },
  { kind: 'command', token: '/fuzzy', insertText: '/fuzzy list=["选项A","选项B"] ', description: '在候选列表中模糊匹配最接近项并输出到 {{pipe}}' },
  { kind: 'command', token: '/cut', insertText: '/cut 0', description: '从指定楼层起截断之后全部对话' },
  { kind: 'command', token: '/count', insertText: '/count', description: '统计当前对话或指定文本的估算 Token 数' },
  { kind: 'command', token: '/copy', insertText: '/copy', description: '复制指定文本、管道值或最后一条回复' },
  { kind: 'command', token: '/swipe', insertText: '/swipe right', description: '切换最后一条 AI 消息的候选回复（left/right/序号）' },
  { kind: 'command', token: '/trimtokens', insertText: '/trimtokens 200 ', description: '按 Token 上限安全截断文本或管道值' },
  { kind: 'command', token: '/preset', insertText: '/preset ', description: '查看或切换当前破甲/编排预设' },
  { kind: 'command', token: '/profile', insertText: '/profile ', description: '查看或一键切换 API 连接方案（自动联动预设）' },
  { kind: 'command', token: '/context', insertText: '/context ', description: '查看或单独调整当前角色上下文上限（如 128k / reset）' },
  { kind: 'command', token: '/persona', insertText: '/persona ', description: '查看、锁定或解锁当前对话玩家人设' },
  { kind: 'command', token: '/world', insertText: '/world ', description: '查看或快速启停共享世界书' },
  { kind: 'command', token: '/togroup', insertText: '/togroup ', description: '单聊一键升级为多人剧场（完整保留历史对话）' },
  { kind: 'command', token: '/ask', insertText: '/ask ', description: '临时召唤任意角色客串发言一轮（无需拉群）' },
  { kind: 'command', token: '/sendas', insertText: '/sendas name="" ', description: '以任意角色/旁白身份插入消息（不触发 AI）' },
  { kind: 'command', token: '/comment', insertText: '/comment ', description: '插入仅本地可见、对 AI 隐藏的戏外批注' },
  { kind: 'command', token: '/go', insertText: '/go ', description: '聊天框内一键切换到另一位角色' },
  { kind: 'command', token: '/regen', insertText: '/regen', description: '快捷重生成最后一条 AI 回复' },
  { kind: 'command', token: '/bubble', insertText: '/bubble', description: '切换为气泡对话排版' },
  { kind: 'command', token: '/flat', insertText: '/flat', description: '切换为小说文档阅读排版' },
  { kind: 'command', token: '/single', insertText: '/single', description: 'ST 1.19 切换为纯享单页小说聚焦模式（隐去头像专注正文）' },
  { kind: 'command', token: '/timeline', insertText: '/timeline', description: 'ST Timelines 打开长对话楼层时间轴快速导航' },
  { kind: 'command', token: '/tracker', insertText: '/tracker ', description: 'ST Tracker 打开场景状态追踪面板（或 /tracker auto 让 AI 同步）' },
  { kind: 'command', token: '/expression-list', insertText: '/expression-list ', description: 'ST 1.19 列出当前角色可用立绘表情（支持 filter 与 format=json|csv）' },
  { kind: 'command', token: '/context-cutoff', insertText: '/context-cutoff', description: '查看当前上下文截断红线位置与历史 Token 剩余预算' },
  { kind: 'command', token: '/wi-recommend', insertText: '/wi-recommend', description: 'ST WorldInfo Recommender 打开 AI 世界书词条提炼器' },
  { kind: 'command', token: '/persona-overlay', insertText: '/persona-overlay ', description: 'ST Persona Extended 查看/设置/清空当前剧情临时人设补丁' },
  { kind: 'command', token: '/annotate', insertText: '/annotate ', description: '为指定楼层添加本地私人批注（绝不发给 AI，支持 clear 清空）' },
  { kind: 'command', token: '/autotitle', insertText: '/autotitle', description: 'ST Auto-Title 让 AI 根据剧情自动拟定当前分支章节标题' },
  { kind: 'command', token: '/inrep', insertText: '/inrep', description: 'ST Repetition-Inspector 打开 AI 防套话与跨回合复读体检雷达' },
  { kind: 'command', token: '/polish', insertText: '/polish polish', description: 'ST Rewrite/ProsePolisher 无损润色/扩写/精简最后一条 AI 回复（存为新候选）' },
  { kind: 'command', token: '/upgrade-draft', insertText: '/upgrade-draft ', description: 'ST ace-draft-upgrader 将玩家简短草稿升级为沉浸式发言并填回输入框' },
  { kind: 'command', token: '/novel', insertText: '/novel', description: 'ST NovelMode 打开全屏纯享小说阅读器视图' },
  { kind: 'command', token: '/wi-active', insertText: '/wi-active', description: 'ST WorldInfoInfo 查看最近一轮实际触发注入的世界书词条' },
  { kind: 'command', token: '/collapse-range', insertText: '/collapse-range', description: 'ST Qvink 分段剧情章回折叠压缩（范围总结并可选对 AI 隐藏原文）' },
  { kind: 'command', token: '/chapter', insertText: '/chapter ', description: '在当前最新消息上添加剧情章节分割线，或打开章节目录跳读' },
  { kind: 'command', token: '/note-interval', insertText: '/note-interval 3', description: 'ST 1.19.1 设置作者注释间隔注入频率（每 N 轮注入一次）' },
  { kind: 'command', token: '/wi-get-timed-effect', insertText: '/wi-get-timed-effect effect=cooldown ', description: 'ST 1.19.1 查询世界书词条的粘性/冷却/延迟剩余回合' },
  { kind: 'command', token: '/wi-set-timed-effect', insertText: '/wi-set-timed-effect effect=cooldown turns=0 ', description: 'ST 1.19.1 设置或清零世界书词条的粘性/冷却回合数' },
  { kind: 'command', token: '/persona-create', insertText: '/persona-create name= ', description: 'ST 1.15+ 创建新玩家马甲人设' },
  { kind: 'command', token: '/persona-update', insertText: '/persona-update name= ', description: 'ST 1.15+ 更新指定玩家马甲人设描述' },
  { kind: 'command', token: '/persona-delete', insertText: '/persona-delete ', description: 'ST 1.15+ 删除指定玩家马甲人设' },
  { kind: 'command', token: '/persona-lock', insertText: '/persona-lock toggle', description: 'ST 1.15+ 锁定或解除本会话玩家马甲绑定' },
  { kind: 'command', token: '/length', insertText: '/length short', description: '切换 AI 回复篇幅目标（off/short/medium/long）' },
  { kind: 'command', token: '/bio', insertText: '/bio', description: '在聊天内打开当前角色完整档案速查卡与 Markdown 说明书导出' },
  { kind: 'command', token: '/merge-archive', insertText: '/merge-archive ', description: '将指定剧情存档拼接合并到当前对话（自动先备份）' },
  { kind: 'command', token: '/dicetray', insertText: '/dicetray', description: 'ST Extension-Dice 打开可视化 D&D 多面骰盘（支持优势/劣势与检定发送）' },
  { kind: 'command', token: '/quote-card', insertText: '/quote-card ', description: '为当前回复或指定楼层生成精美台词金句分享海报' },
  { kind: 'command', token: '/save-as-lore', insertText: '/save-as-lore ', description: '将指定楼层的精彩设定/回复一键沉淀为世界书词条' },
  { kind: 'command', token: '/stats', insertText: '/stats ', description: 'ST BetterSimTracker 打开角色数值关系面板（支持 /stats +5 信任度 或 /stats auto）' },
  { kind: 'command', token: '/perf', insertText: '/perf', description: 'ST ScenePulse 查看当前对话分模型响应速度与 Prompt 缓存命中率遥测' },
  { kind: 'command', token: '/extract-branch', insertText: '/extract-branch 1-20 ', description: '将指定楼层区间无损抽离另存为独立剧情支线存档' },
  { kind: 'command', token: '/cost', insertText: '/cost', description: 'ST-Calc 估算当前对话 API 花费与 Prompt 缓存节省金额' },
  { kind: 'command', token: '/relations', insertText: '/relations', description: '打开多角色/群聊人物关系网约束面板' },
  { kind: 'command', token: '/snippet', insertText: '/snippet ', description: '打开高频 RP 动作短语收藏夹或按关键词插入输入框' },
  { kind: 'command', token: '/palette', insertText: '/palette', description: '打开 Ctrl+K 全局快捷工具与指令模糊搜索面板' },
  { kind: 'command', token: '/pin-context', insertText: '/pin-context -1', description: '将指定楼层优先纳入上下文（仍受容量和历史钉选数量限制）' },
  { kind: 'command', token: '/extract-npc', insertText: '/extract-npc ', description: '从当前剧情将新出场 NPC 一键提炼为独立可游玩角色卡' },
  { kind: 'command', token: '/choices', insertText: '/choices', description: '生成 4 条风格迥异的互动小说分支行动选项 (CYOA)' },
  { kind: 'command', token: '/clock', insertText: '/clock +1h', description: '打开世界时钟日历或快速推进时间（支持 +30m / +2h / +1d / 21:30 / morning）' },
  { kind: 'command', token: '/compare-swipes', insertText: '/compare-swipes -1', description: '并排与逐句 Diff 对比同一楼层的多个候选回复 (Swipe A/B)' },
  { kind: 'command', token: '/stage', insertText: '/stage ', description: '装载一次性/常驻 @D0 导演舞台指令引导下一轮生成（支持 --sticky / clear）' },
  { kind: 'command', token: '/ooc', insertText: '/ooc ', description: '/stage 别名：设置下一轮 OOC 导演幕后提示' },
  { kind: 'command', token: '/oracle', insertText: '/oracle ', description: 'Mythic GME 命运是非神谕判定（混乱度 1–9 + 突发事件检测）' },
  { kind: 'command', token: '/twist', insertText: '/twist', description: '零 Token 抽取「动作×主题」剧情反转灵感火花' },
  { kind: 'command', token: '/analytics', insertText: '/analytics', description: '查看 RP 创作统计复盘（对白率/篇幅比/高频意象/Markdown 导出）' },
  { kind: 'command', token: '/inv', insertText: '/inv ', description: '打开结构化背包装备与货币面板（支持 /inv add / use / gold +50）' },
  { kind: 'command', token: '/clues', insertText: '/clues ', description: '打开伏笔线索与信息差防读心白板（支持 /clues add 伏笔）' },
  { kind: 'command', token: '/banword', insertText: '/banword ', description: '打开全模型动态套话禁词护栏（支持 /banword add 词 / remove 词）' },
  { kind: 'command', token: '/pov', insertText: '/pov ', description: '锁定叙事视角与文风契约（支持 /pov 1 | 2 | 3 | off）' },
  { kind: 'command', token: '/arc', insertText: '/arc ', description: '打开剧情章节节拍表导演或 /arc next 推进到下一节拍' },
  { kind: 'command', token: '/map', insertText: '/map', description: '打开世界空间地点拓扑图（或 /travel 地点名 快速移动）' },
  { kind: 'command', token: '/travel', insertText: '/travel ', description: '在已建地图中快速移动至指定地点并同步 @D2 地理上下文' },
  { kind: 'command', token: '/outfit', insertText: '/outfit ', description: '打开结构化着装衣橱或快速切换套装（支持 /outfit state 淋湿）' },
  { kind: 'command', token: '/voice-style', insertText: '/voice-style', description: '锚定角色自称、称呼、口癖与语气禁区，杜绝长对话 AI 腔同质化' },
  { kind: 'command', token: '/factions', insertText: '/factions ', description: '管理世界势力声望与全局紧张度（支持 /factions +15 骑士团）' },
  { kind: 'command', token: '/effects', insertText: '/effects ', description: '管理带回合自动倒计时的生理/心理/奇幻临时状态（Buff/Debuff）' },
  { kind: 'command', token: '/sms', insertText: '/sms ', description: '打开世界内短信/密信收件箱（或 /sms 发件人: 内容 即时投递来讯）' },
  { kind: 'command', token: '/oaths', insertText: '/oaths ', description: '打开契约与誓约账本（或 /vow 约定内容 快速立誓）' },
  { kind: 'command', token: '/psyche', insertText: '/psyche', description: '配置角色核心执念、恐惧、情绪雷区与软肋心理侧写' },
  { kind: 'command', token: '/milestone', insertText: '/milestone ', description: '打开核心记忆名场面纪念册或定格当前最新楼层永不遗忘' },
  { kind: 'command', token: '/blueprint', insertText: '/blueprint', description: '切换每轮回复结构蓝图（纯小说 / 附隐藏心声 / 分镜体 / 悬念钩子 / 私密手记）' },
  { kind: 'command', token: '/temp', insertText: '/temp 0.9', description: '查看或实时调整生成温度 (0..2)' },
  { kind: 'command', token: '/maxtokens', insertText: '/maxtokens 3000', description: '查看或实时调整最大输出 Token' },
  { kind: 'command', token: '/topp', insertText: '/topp 0.92', description: '查看或实时调整 Top-P 采样阈值' },
  { kind: 'command', token: '/bias', insertText: '/bias ', description: '设置或清空全局回复开头引导' },
  { kind: 'command', token: '/an', insertText: '/an ', description: '查看或写入作者注释 (Author Note)' },
  { kind: 'command', token: '/note', insertText: '/note ', description: '查看或写入当前角色剧情便签本' },
  { kind: 'command', token: '/branch', insertText: '/branch ', description: '一键分叉并切换到新故事分支' },
  { kind: 'command', token: '/renamebranch', insertText: '/renamebranch ', description: '重命名当前故事分支标题' },
  { kind: 'command', token: '/summarize', insertText: '/summarize', description: '触发 AI 更新当前分支长期记忆摘要' },
  { kind: 'command', token: '/listvar', insertText: '/listvar', description: '列出所有会话变量与全局变量' },
  { kind: 'command', token: '/times', insertText: '/times 3 /roll 1d6', description: '循环执行子命令（1..10 次）' },
  { kind: 'command', token: '/speak', insertText: '/speak ', description: '调用当前角色语音朗读文本' },
  { kind: 'command', token: '/popup', insertText: '/popup ', description: '弹出文本提示' },
  { kind: 'command', token: '/help', insertText: '/help', description: '查看全部斜杠命令说明' },
];

const MACRO_AUTOCOMPLETE_CATALOG: TavernAutocompleteSuggestion[] = [
  { kind: 'macro', token: '{{char}}', insertText: '{{char}}', description: '当前角色名' },
  { kind: 'macro', token: '{{user}}', insertText: '{{user}}', description: '玩家昵称' },
  { kind: 'macro', token: '{{getvar::}}', insertText: '{{getvar::hp}}', description: '读取会话变量' },
  { kind: 'macro', token: '{{setvar::}}', insertText: '{{setvar::hp::100}}', description: '写入会话变量' },
  { kind: 'macro', token: '{{.var}}', insertText: '{{.hp}}', description: 'ST 1.19 局部变量简写宏' },
  { kind: 'macro', token: '{{$global}}', insertText: '{{$flag}}', description: 'ST 1.19 跨角色全局变量简写宏' },
  { kind: 'macro', token: '{{if }}', insertText: '{{if .flag}}内容{{else}}备用{{/if}}', description: 'ST 1.19 条件判断块（支持 ! 取反与 {{else}}）' },
  { kind: 'macro', token: '{{roll::}}', insertText: '{{roll::1d20}}', description: '内联掷骰宏' },
  { kind: 'macro', token: '{{random::}}', insertText: '{{random::晴天,雨夜,雾晨}}', description: '随机抽选其一' },
  { kind: 'macro', token: '{{pick::}}', insertText: '{{pick::选项A,选项B}}', description: '稳定随机抽选（不破坏缓存）' },
  { kind: 'macro', token: '{{time}}', insertText: '{{time}}', description: '当前时间（支持 {{time::UTC+8}} 时区偏移）' },
  { kind: 'macro', token: '{{date}}', insertText: '{{date}}', description: '当前日期' },
  { kind: 'macro', token: '{{lastMessage}}', insertText: '{{lastMessage}}', description: '最近一条消息正文' },
  { kind: 'macro', token: '{{persona}}', insertText: '{{persona}}', description: '当前玩家人设描述' },
  { kind: 'macro', token: '{{outlet::}}', insertText: '{{outlet::状态栏}}', description: '渲染世界书 Outlet 槽位' },
  { kind: 'macro', token: '{{banned}}', insertText: '{{banned}}', description: '当前禁词列表' },
  { kind: 'macro', token: '{{defaultExpression}}', insertText: '{{defaultExpression}}', description: '当前角色默认立绘情绪' },
  { kind: 'macro', token: '{{lastExpression}}', insertText: '{{lastExpression}}', description: '当前角色最新立绘情绪' },
  { kind: 'macro', token: '{{availableExpressions}}', insertText: '{{availableExpressions}}', description: '当前角色已上传的全部可用情绪列表' },
];

export interface TavernAutocompleteContextOptions {
  cursorPos?: number;
  chatVariableKeys?: string[];
  globalVariableKeys?: string[];
  outletNames?: string[];
}

export const getTavernInputAutocompleteSuggestions = (
  input: string,
  options?: TavernAutocompleteContextOptions,
): { replaceStart: number; replaceEnd: number; items: TavernAutocompleteSuggestion[] } | null => {
  if (typeof input !== 'string' || !input) return null;
  const cursor = typeof options?.cursorPos === 'number' && Number.isFinite(options.cursorPos)
    ? Math.max(0, Math.min(input.length, Math.round(options.cursorPos)))
    : input.length;
  const head = input.slice(0, cursor);
  if (!head) return null;

  // 1. 检测光标前 `{{prefix` 宏补全（融合实时会话变量 / 全局变量 / 世界书 Outlet）
  const macroMatch = head.match(/\{\{([.$a-zA-Z0-9_:\u4e00-\u9fff-]*)$/);
  if (macroMatch) {
    const prefix = macroMatch[1].toLowerCase();
    const dynamicItems: TavernAutocompleteSuggestion[] = [];
    for (const key of (options?.chatVariableKeys || []).slice(0, 16)) {
      if (!key) continue;
      dynamicItems.push({
        kind: 'macro',
        token: `{{.${key}}}`,
        insertText: `{{.${key}}}`,
        description: `当前会话变量 ${key}`,
      });
    }
    for (const key of (options?.globalVariableKeys || []).slice(0, 12)) {
      if (!key) continue;
      dynamicItems.push({
        kind: 'macro',
        token: `{{$${key}}}`,
        insertText: `{{$${key}}}`,
        description: `跨角色全局变量 ${key}`,
      });
    }
    for (const outlet of (options?.outletNames || []).slice(0, 12)) {
      if (!outlet) continue;
      dynamicItems.push({
        kind: 'macro',
        token: `{{outlet::${outlet}}}`,
        insertText: `{{outlet::${outlet}}}`,
        description: `世界书 Outlet 槽位：${outlet}`,
      });
    }
    const merged = [...dynamicItems, ...MACRO_AUTOCOMPLETE_CATALOG];
    const seen = new Set<string>();
    const items = merged.filter((it) => {
      if (seen.has(it.token)) return false;
      seen.add(it.token);
      return !prefix || it.token.toLowerCase().includes(prefix) || it.description.toLowerCase().includes(prefix);
    }).slice(0, 10);
    if (items.length > 0) {
      return {
        replaceStart: cursor - macroMatch[0].length,
        replaceEnd: cursor,
        items,
      };
    }
  }
  // 2. 检测行首或管道后 `/prefix` 命令补全
  const slashMatch = head.match(/(?:^|\|\s*)\/([a-zA-Z0-9-]*)$/);
  if (slashMatch) {
    const prefix = slashMatch[1].toLowerCase();
    const slashLen = slashMatch[1].length + 1;
    const items = SLASH_AUTOCOMPLETE_CATALOG.filter((it) =>
      !prefix || it.token.slice(1).toLowerCase().startsWith(prefix) || it.description.toLowerCase().includes(prefix),
    ).slice(0, 10);
    if (items.length > 0) {
      return {
        replaceStart: cursor - slashLen,
        replaceEnd: cursor,
        items,
      };
    }
  }
  return null;
};

/** Strict validation for the command browser; never treat invalid input as chat. */
export const validateTavernSlashBrowserScript = (script: string, depth = 0): string | undefined => {
  if (depth > MAX_STSCRIPT_DEPTH) return '脚本嵌套太深';
  const segments = splitStScriptPipeline(script.trim());
  if (!segments.length || !isTavernSlashScript(script)) return '请输入有效的斜杠命令';
  for (let index = 0; index < segments.length; index += 1) {
    const segment = segments[index];
    if (/^\/:\s*\S+/.test(segment)) continue;
    if (index > 0 && !segment.startsWith('/')) continue; // STscript 管道字面值
    const command = /^\/([a-z][a-z0-9-]*)(?:\s+([\s\S]*))?$/i.exec(segment);
    const name = command?.[1].toLowerCase();
    if (!name || !KNOWN_STSCRIPT_COMMANDS.has(name)) return '无法识别的斜杠命令：' + segment.split(/\s/, 1)[0];
    if (name === 'if') {
      const blocks = parseIfCommandBlocks(command?.[2] ?? '');
      if (!blocks) return '用法错误：/if 条件 {: 脚本 :}';
      for (const block of [blocks.thenBlock, blocks.elseBlock]) {
        if (block.trim().startsWith('/')) {
          const error = validateTavernSlashBrowserScript(block, depth + 1);
          if (error) return error;
        }
      }
    }
  }
};

export const executeTavernSlashScript = async (
  rawScript: string,
  host: TavernSlashScriptHost,
): Promise<TavernSlashScriptResult> => {
  const trimmed = String(rawScript || '').trim();
  if (!isTavernSlashScript(trimmed)) {
    return { handled: false, pipe: '', stepsExecuted: 0 };
  }
  const state: ScriptRuntimeState = {
    pipe: '',
    lastRollFormatted: '',
    locals: Object.create(null),
    steps: 0,
  };
  const handled = await runPipelineSegments(trimmed, state, host, 0, true);
  if (handled && state.pipe && host.applySlashCommandRegex) {
    state.pipe = host.applySlashCommandRegex(state.pipe);
  }
  if (state.abortedReason) {
    host.notice(`脚本已安全中止：${state.abortedReason}`);
  }
  return {
    handled,
    pipe: state.pipe,
    stepsExecuted: state.steps,
    ...(state.abortedReason ? { abortedReason: state.abortedReason } : {}),
  };
};

/** 解析 `/buttons labels=[...]` 与 `/fuzzy list=[...]` 的 JSON 数组或逗号分隔字符串列表 */
export const parseSlashStringList = (raw: string): string[] => {
  const cleaned = String(raw || '').trim();
  if (!cleaned) return [];
  const unquoted = (
    (cleaned.startsWith('"') && cleaned.endsWith('"'))
    || (cleaned.startsWith("'") && cleaned.endsWith("'"))
  ) ? cleaned.slice(1, -1).trim() : cleaned;
  if (unquoted.startsWith('[') && unquoted.endsWith(']')) {
    try {
      const parsed = JSON.parse(unquoted);
      if (Array.isArray(parsed)) {
        return parsed.map((x) => String(x ?? '').trim()).filter(Boolean).slice(0, 24);
      }
    } catch {
      // 回退逗号拆分
    }
  }
  return unquoted
    .replace(/^\[|\]$/g, '')
    .split(/[,，|]+/)
    .map((s) => s.trim().replace(/^["']|["']$/g, '').trim())
    .filter(Boolean)
    .slice(0, 24);
};

/** ST 1.19 `/fuzzy` 模糊匹配：精确 > 前缀 > 子串 > 子序列/字符重合度 */
export const fuzzyMatchSlashCandidates = (query: string, candidates: readonly string[]): string => {
  const q = String(query || '').trim().toLowerCase();
  if (!q || candidates.length === 0) return '';
  let best = '';
  let bestScore = 0;
  for (const cand of candidates) {
    const c = String(cand || '').trim();
    if (!c) continue;
    const cl = c.toLowerCase();
    let score = 0;
    if (cl === q) score = 1000;
    else if (cl.startsWith(q)) score = 700 - (cl.length - q.length);
    else if (cl.includes(q)) score = 500 - cl.indexOf(q);
    else {
      let qi = 0;
      let matched = 0;
      for (let i = 0; i < cl.length && qi < q.length; i += 1) {
        if (cl[i] === q[qi]) {
          qi += 1;
          matched += 1;
        }
      }
      if (matched === q.length) {
        score = 300 - (cl.length - q.length);
      } else {
        const qChars = new Set(q.split(''));
        let overlap = 0;
        for (const ch of cl) {
          if (qChars.has(ch)) overlap += 1;
        }
        if (overlap > 0) score = Math.round((overlap / Math.max(q.length, cl.length)) * 150);
      }
    }
    if (score > bestScore) {
      bestScore = score;
      best = c;
    }
  }
  return bestScore >= 40 ? best : '';
};

/**
 * 零 eval 的安全递归下降四则算术求值器（支持 + - * / % 括号与小数），供 `/calc` 使用。
 */
export const evaluateSafeArithmeticExpression = (rawExpr: string): number | null => {
  const src = String(rawExpr || '').trim();
  if (!src || src.length > 200 || !/^[0-9.+\-*/%()\s]+$/.test(src)) return null;
  let pos = 0;
  const skipWs = () => {
    while (pos < src.length && /\s/.test(src[pos])) pos += 1;
  };
  const parseExpr = (): number | null => {
    let left = parseTerm();
    if (left === null) return null;
    while (true) {
      skipWs();
      const op = src[pos];
      if (op !== '+' && op !== '-') break;
      pos += 1;
      const right = parseTerm();
      if (right === null) return null;
      left = op === '+' ? left + right : left - right;
    }
    return left;
  };
  const parseTerm = (): number | null => {
    let left = parseUnary();
    if (left === null) return null;
    while (true) {
      skipWs();
      const op = src[pos];
      if (op !== '*' && op !== '/' && op !== '%') break;
      pos += 1;
      const right = parseUnary();
      if (right === null) return null;
      if ((op === '/' || op === '%') && right === 0) return null;
      left = op === '*' ? left * right : op === '/' ? left / right : left % right;
    }
    return left;
  };
  const parseUnary = (): number | null => {
    skipWs();
    if (src[pos] === '+') { pos += 1; return parseUnary(); }
    if (src[pos] === '-') { pos += 1; const v = parseUnary(); return v === null ? null : -v; }
    if (src[pos] === '(') {
      pos += 1;
      const v = parseExpr();
      skipWs();
      if (v === null || src[pos] !== ')') return null;
      pos += 1;
      return v;
    }
    const start = pos;
    let dots = 0;
    while (pos < src.length && (/[0-9]/.test(src[pos]) || src[pos] === '.')) {
      if (src[pos] === '.') dots += 1;
      pos += 1;
    }
    if (pos === start || dots > 1) return null;
    const num = Number(src.slice(start, pos));
    return Number.isFinite(num) ? num : null;
  };
  const val = parseExpr();
  skipWs();
  return pos === src.length && val !== null && Number.isFinite(val) ? val : null;
};
