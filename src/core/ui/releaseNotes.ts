export const RELEASE_NOTES = [
  { id: 'sillytavern-119-parity-248', title: '酒馆 SillyTavern 1.19.1 全生态终极增强（三~五期）', features: ['原生适配 Claude 4.6 Adaptive Thinking / 1h 缓存、Gemini 3 thinkingLevel / safetySettings 解禁、OpenRouter middle-out 与供应商路由、三渠道联网搜索及 o1/o3 参数排除黑名单。', '新增 ST 正则实时分步调试台、世界书 Dry-Run 演练台与 automationId 自动触发、玩家人设 5 档位置与会话锁定、逐条历史 Prompt 快照、Token 构成分析仪、Data Maid 空间管家与角色媒体画廊。', '新增 ST 群聊健谈度、Swipe 网格对比、防误删滚动备份、自动续写/预填、空发送推进、纯台词自动引号、平滑吐字、AI 自动识图描述、小说剧本(.md)导出、RP 格式栏、多标签包含/排除筛选、批量卡管、酒馆 Tool Calling 与 Logprobs 概率查看。'] },
  { id: 'sillytavern-119-parity-247', title: '酒馆 SillyTavern 1.19.1 全特性对齐与像素酒馆兼容', features: ['完整兼容像素酒馆角色卡（MVU [InitVar] / <JSONPatch> / 正文与 HTML 沙盒混排 / TavernHelper 桥接 / 多卡批导）。', '世界书升级支持 Outlet、互斥分组、免预算保护、向量语义激活、minActivations 加深扫描与人设/会话独立绑定。', '新增按 Swipe 隔离的思维链保存/编辑/回传、截断半句自动修剪、Claude/OpenRouter 双断点缓存、/inject 动态注入、输入框 / 斜杠补全、从此楼裁剪与 .charx 立绘表情自动匹配。'] },
  { id: 'tavern-third-party-cards-246', title: '酒馆第三方角色卡适配与世界书联动导入', features: ['导入自带世界书的 PNG/JSON/CHARX/ZIP 角色卡时自动同步到「世界书」页管理并防重复注入，支持多选外挂世界书一起导入。', '完整适配 SillyTavern V2/V3 深度注入 (@D)、depth_prompt、蓝灯常驻保护、大预算世界书与中文逗号/宏关键词。', '新增多开场白快捷切换与广告首条提醒、可折叠 <StatusBlock> 状态栏渲染，以及 TTS 自动跳过状态栏与摘要。'] },
  { id: 'immersive-storage-218', title: '修复沉浸剧情无法开启', features: ['本地缓存写满时，沉浸开关自动改用数据库保存，重新进入后保留状态。', '修复旧版记忆缓存写入失败导致开关误报保存失败；保留原有聊天和记忆。'] },
  { id: 'story-room', title: '故事游乐室新增 20 套沉浸剧情模板', features: ['在对谈右下角打开收纳篮，进入故事游乐室选择模板。', '预览配色、栏目与玩法，然后体验筛选传音、抽取片段或还原顺序等本回合操作。', '可编辑内置模板，手动自制模板，或让酒馆模型生成可修改的草稿。', '人物档案和场景声音仍可从故事游乐室打开。'] },
  { id: 'diagnostics', title: '问题诊断与更新说明', features: ['查看运行环境、基础能力与已有权限状态。', '导出脱敏诊断报告；请求异常仅在本次启动期间保存。', '在关于页面查看更新内容，并标记为已读。'] },
  { id: 'personal-tools', title: '酒馆、训练与个人衣橱', features: ['消息搜索、高亮定位、收藏快照和存档命中预览。', '声线与姿态周计划，以及同类声线练习表现对比。', '上传个人物品、标记拥有状态、组合搭配和日记关联。'] },
  { id: 'library-backup', title: '音频库与文件包备份', features: ['ASMR 剧本保存与编辑，音频收藏、播放列表及回收站。', '文件包可携带本地音频，支持按模块导出与合并恢复。', '模型配置方案保存，以及按配置隔离的能力检测历史。'] },
] as const;
