// Wave 64 (Split 4.1): Pure leaf slash command catalog & input autocomplete (zero executor deps)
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
  { name: 'preset-get', usage: '/preset-get', description: 'ST 1.20 读取当前激活破甲/编排预设名到 {{pipe}}', insertText: '/preset-get', category: 'prompt' },
  { name: 'world-state', usage: '/world-state <世界书名>', description: 'ST 1.20 查询指定世界书启停状态（true/false）到 {{pipe}}', insertText: '/world-state ', category: 'prompt' },
  { name: 'inject-get', usage: '/inject-get <id>', description: 'ST 1.20 读取指定 ID 临时 /inject 注入正文到 {{pipe}}', insertText: '/inject-get ', category: 'prompt' },
  { name: 'reasoning-clear', usage: '/reasoning-clear', description: 'ST 1.20 一键清空最新 AI 回复的思维链', insertText: '/reasoning-clear', category: 'chat' },
  { name: 'chat-count', usage: '/chat-count', description: 'ST 1.20 统计当前对话有效楼层数到 {{pipe}}', insertText: '/chat-count', category: 'script' },
  { name: 'swipe-count', usage: '/swipe-count', description: 'ST 1.20 统计最新 AI 回复候选总数到 {{pipe}}', insertText: '/swipe-count', category: 'script' },
  { name: 'personality-override', usage: '/personality-override [clear=true] [性格覆写文本]', description: 'ST 1.20.2 读取、设置或清除当前会话专属角色性格覆写', insertText: '/personality-override ', category: 'prompt' },
  { name: 'scenario-override', usage: '/scenario-override [clear=true] [场景覆写文本]', description: 'ST 1.20.2 读取、设置或清除当前会话专属剧情场景覆写', insertText: '/scenario-override ', category: 'prompt' },
  { name: 'exmes-override', usage: '/exmes-override [clear=true] [示例对话文本]', description: 'ST 1.20.2 读取、设置或清除当前会话专属示例对话覆写', insertText: '/exmes-override ', category: 'prompt' },
  { name: 'main-prompt-override', usage: '/main-prompt-override [clear=true] [主提示词]', description: 'ST 1.20.2 读取、设置或清除当前会话专属主提示词覆写', insertText: '/main-prompt-override ', category: 'prompt' },
  { name: 'setentryfield', usage: '/setentryfield [book=书名] [field=constant|vectorized|enabled|content] key=<词条> <值>', description: 'ST 1.20.2 按字段安全切换世界书词条属性（constant/vectorized 自动互斥）', insertText: '/setentryfield field=constant key= ', category: 'prompt' },
  { name: 'messages', usage: '/messages [names=on|off] [role=user|assistant|system] [hidden=true|false] [0-10|-5--1]', description: 'STscript 按区间/角色/可见性批量读取多条消息正文到 {{pipe}}', insertText: '/messages -5--1', category: 'script' },
  { name: 'test', usage: '/test left=A rule=eq|neq|gt|gte|lt|lte|in|nin|contains|not_contains right=B', description: 'STscript 通用布尔断言（输出 true/false 到 {{pipe}}）', insertText: '/test left={{pipe}} rule=eq right=', category: 'script' },
  { name: 'match', usage: '/match find=/正则/flags [group=N] [源文本]', description: 'STscript 正则匹配提取（输出匹配串或分组 JSON 到 {{pipe}}）', insertText: '/match find=// ', category: 'script' },
  { name: 'uniq', usage: '/uniq [列表]', description: 'STscript 数组/列表保序去重（/unique 官方别名）', insertText: '/uniq ', category: 'script' },
  { name: 'sysname', usage: '/sysname [clear=true] [旁白显示名]', description: 'STscript 读取、设置或清除 /sys 与 /comment 的旁白显示名称', insertText: '/sysname ', category: 'chat' },
  { name: 'hotkeys', usage: '/hotkeys', description: '打开键盘快捷键速查表', insertText: '/hotkeys', category: 'chat' },
  { name: 'help', usage: '/help', description: '显示全部斜杠命令与 STscript 用法', insertText: '/help', category: 'script' },
];

export interface TavernAutocompleteSuggestion {
  kind: 'command' | 'macro' | 'mention';
  token: string;
  insertText: string;
  description: string;
}

const SLASH_AUTOCOMPLETE_CATALOG: TavernAutocompleteSuggestion[] = [
  { kind: 'command', token: '/roll', insertText: '/roll 1d20', description: '掷 RPG 骰子（如 1d20+3、2d6）' },
  { kind: 'command', token: '/setvar', insertText: '/setvar ', description: '设置当前会话变量（/setvar key value）' },
  { kind: 'command', token: '/getvar', insertText: '/getvar ', description: '读取当前会话变量' },
  { kind: 'command', token: '/addvar', insertText: '/addvar ', description: '对变量做数值增减（/addvar hp -10）' },
  { kind: 'command', token: '/subvar', insertText: '/subvar ', description: '对变量做数值减法（/subvar hp 5）' },
  { kind: 'command', token: '/mulvar', insertText: '/mulvar ', description: '对变量做数值乘法（/mulvar score 2）' },
  { kind: 'command', token: '/divvar', insertText: '/divvar ', description: '对变量做数值除法（/divvar total 2）' },
  { kind: 'command', token: '/setglobalvar', insertText: '/setglobalvar ', description: '设置跨角色全局变量（支持 index= 嵌套索引）' },
  { kind: 'command', token: '/delglobalvar', insertText: '/delglobalvar ', description: '删除指定跨角色全局变量' },
  { kind: 'command', token: '/max-tokens', insertText: '/max-tokens 3000', description: 'ST 1.18+ 查看或调整最大输出 Token' },
  { kind: 'command', token: '/rename', insertText: '/rename ', description: 'ST 别名：重命名当前活跃会话标题' },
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
  { kind: 'command', token: '/personality-override', insertText: '/personality-override ', description: 'ST 1.20.2 读写或清除本会话角色性格覆写' },
  { kind: 'command', token: '/scenario-override', insertText: '/scenario-override ', description: 'ST 1.20.2 读写或清除本会话剧情场景覆写' },
  { kind: 'command', token: '/exmes-override', insertText: '/exmes-override ', description: 'ST 1.20.2 读写或清除本会话示例对话覆写' },
  { kind: 'command', token: '/main-prompt-override', insertText: '/main-prompt-override ', description: 'ST 1.20.2 读写或清除本会话主提示词覆写' },
  { kind: 'command', token: '/setentryfield', insertText: '/setentryfield field=constant key= ', description: 'ST 1.20.2 切换世界书词条激活模式或正文（constant/vectorized 互斥）' },
  { kind: 'command', token: '/messages', insertText: '/messages -5--1', description: 'STscript 批量读取楼层区间消息正文到 {{pipe}}' },
  { kind: 'command', token: '/test', insertText: '/test left={{pipe}} rule=eq right=', description: 'STscript 布尔比较断言（输出 true/false）' },
  { kind: 'command', token: '/match', insertText: '/match find=// ', description: 'STscript 正则捕获提取到 {{pipe}}' },
  { kind: 'command', token: '/uniq', insertText: '/uniq ', description: 'STscript 列表去重（/unique 官方别名）' },
  { kind: 'command', token: '/sysname', insertText: '/sysname ', description: 'STscript 读写 /sys 旁白显示名' },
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
  { kind: 'command', token: '/trimend', insertText: '/trimend ', description: 'ST 1.20 裁去末尾不完整半句，保留至最后完整句末标点' },
  { kind: 'command', token: '/genquiet', insertText: '/genquiet ', description: 'ST 1.20 静默后台生成并送入管道（不入聊）' },
  { kind: 'command', token: '/note-freq', insertText: '/note-freq 2', description: 'ST 1.20 动态设置作者注释注入频率（每 1..20 轮）' },
  { kind: 'command', token: '/note-role', insertText: '/note-role system', description: 'ST 1.20 动态切换作者注释注入角色（system/user/assistant）' },
  { kind: 'command', token: '/chat-jump', insertText: '/chat-jump 1', description: 'ST 1.20 滚动并高亮定位至指定对话楼层（支持负数倒数）' },
  { kind: 'command', token: '/preset-get', insertText: '/preset-get', description: 'ST 1.20 读取当前激活破甲预设名到 {{pipe}}' },
  { kind: 'command', token: '/world-state', insertText: '/world-state ', description: 'ST 1.20 查询指定世界书当前是否启用（true/false）' },
  { kind: 'command', token: '/inject-get', insertText: '/inject-get ', description: 'ST 1.20 读取指定 ID 临时注入的正文到 {{pipe}}' },
  { kind: 'command', token: '/reasoning-clear', insertText: '/reasoning-clear', description: 'ST 1.20 清空最新 AI 回复的思维链' },
  { kind: 'command', token: '/chat-count', insertText: '/chat-count', description: 'ST 1.20 统计当前会话有效消息楼层数到 {{pipe}}' },
  { kind: 'command', token: '/swipe-count', insertText: '/swipe-count', description: 'ST 1.20 统计最新 AI 回复候选总数到 {{pipe}}' },
  { kind: 'command', token: '/help', insertText: '/help', description: '查看全部斜杠命令说明' },
];

export const MACRO_AUTOCOMPLETE_CATALOG: TavernAutocompleteSuggestion[] = [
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
  { kind: 'macro', token: '{{api}}', insertText: '{{api}}', description: 'ST 1.20 当前生效的 API 协议渠道名' },
  { kind: 'macro', token: '{{isGroup}}', insertText: '{{isGroup}}', description: 'ST 1.20 当前是否为多人剧场群聊（true/false）' },
  { kind: 'macro', token: '{{charTags}}', insertText: '{{charTags}}', description: 'ST 1.20 当前角色卡的全部标签（逗号分隔）' },
  { kind: 'macro', token: '{{mesId}}', insertText: '{{mesId}}', description: 'ST 1.20 最新一条消息的楼层索引（0 起）' },
  { kind: 'macro', token: '{{lastReasoning}}', insertText: '{{lastReasoning}}', description: 'ST 1.20 最新一条 AI 消息的思维链正文' },
  { kind: 'macro', token: '{{lastUserMessageId}}', insertText: '{{lastUserMessageId}}', description: 'ST 1.20 最新一条用户消息楼层号（0 起）' },
  { kind: 'macro', token: '{{lastCharMessageId}}', insertText: '{{lastCharMessageId}}', description: 'ST 1.20 最新一条角色回复楼层号（0 起）' },
  { kind: 'macro', token: '{{loreBefore}}', insertText: '{{loreBefore}}', description: 'ST Macros 2.0 角色定义前激活的世界书内容' },
  { kind: 'macro', token: '{{loreAfter}}', insertText: '{{loreAfter}}', description: 'ST Macros 2.0 角色定义后激活的世界书内容' },
  { kind: 'macro', token: '{{personaDescription}}', insertText: '{{personaDescription}}', description: 'ST Macros 2.0 玩家人设完整描述' },
  { kind: 'macro', token: '{{epoch}}', insertText: '{{epoch}}', description: 'ST Macros 2.0 当前 Unix 秒级时间戳' },
  { kind: 'macro', token: '{{chatStartDate}}', insertText: '{{chatStartDate}}', description: 'ST Macros 2.0 当前对话开始日期' },
  { kind: 'macro', token: '{{chatStartTime}}', insertText: '{{chatStartTime}}', description: 'ST Macros 2.0 当前对话开始时间' },
  { kind: 'macro', token: '{{lastMessageDate}}', insertText: '{{lastMessageDate}}', description: 'ST Macros 2.0 最近一条消息日期' },
  { kind: 'macro', token: '{{lastMessageTime}}', insertText: '{{lastMessageTime}}', description: 'ST Macros 2.0 最近一条消息时间' },
  { kind: 'macro', token: '{{calc::}}', insertText: '{{calc::(10 + 5) * 2}}', description: 'Macros 2.0 安全四则数学计算' },
  { kind: 'macro', token: '{{len::}}', insertText: '{{len::{{lastMessage}}}}', description: 'Macros 2.0 计算字符串字符数' },
  { kind: 'macro', token: '{{slice::}}', insertText: '{{slice::文本::0::10}}', description: 'Macros 2.0 按起止下标截取子串' },
  { kind: 'macro', token: '{{split::}}', insertText: '{{split::a,b,c::,}}', description: 'Macros 2.0 按分隔符拆分为 JSON 数组' },
  { kind: 'macro', token: '{{join::}}', insertText: '{{join::["a","b"]::、}}', description: 'Macros 2.0 将 JSON 数组拼接为文本' },
];

export interface TavernAutocompleteContextOptions {
  cursorPos?: number;
  chatVariableKeys?: string[];
  globalVariableKeys?: string[];
  outletNames?: string[];
  /** Wave 71: 群聊模式下的参演成员列表，用于输入框 `@` 点名自动补全 */
  groupMembers?: Array<{ name: string; nickname?: string; muted?: boolean }>;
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
  // 3. Wave 71: 群聊模式下检测 `@成员名` 点名自动补全（配合 @点名优先 发言策略）
  if (options?.groupMembers && options.groupMembers.length > 0) {
    const mentionMatch = head.match(/(?:^|[\s,，。！？(（])@([^\s@]{0,24})$/);
    if (mentionMatch) {
      const q = mentionMatch[1].toLowerCase();
      const atLen = mentionMatch[1].length + 1;
      const items: TavernAutocompleteSuggestion[] = options.groupMembers
        .filter((m) => {
          if (!q) return true;
          return m.name.toLowerCase().includes(q) || (m.nickname ? m.nickname.toLowerCase().includes(q) : false);
        })
        .slice(0, 8)
        .map((m) => {
          const displayName = (m.nickname || m.name).trim();
          return {
            kind: 'mention',
            token: `@${displayName}`,
            insertText: `@${displayName} `,
            description: m.muted
              ? `群成员${m.nickname && m.nickname !== m.name ? `（原名 ${m.name}）` : ''} · 已静音`
              : `点名群成员${m.nickname && m.nickname !== m.name ? `（原名 ${m.name}）` : ''}接话`,
          };
        });
      if (items.length > 0) {
        return {
          replaceStart: cursor - atLen,
          replaceEnd: cursor,
          items,
        };
      }
    }
  }
  return null;
};
