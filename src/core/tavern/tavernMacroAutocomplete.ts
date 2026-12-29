export interface TavernMacroSuggestion {
  token: string;
  insertText: string;
  category: 'role' | 'var' | 'logic' | 'time' | 'outlet' | 'util';
  description: string;
  /** 插入后光标相对插入串末尾的回退偏移（负数表示把光标放进参数位） */
  cursorOffset?: number;
}

export interface MacroAutocompleteTrigger {
  startIndex: number;
  endIndex: number;
  query: string;
}

export const BUILTIN_MACRO_SUGGESTIONS: readonly TavernMacroSuggestion[] = [
  // 角色与上下文
  { token: '{{char}}', insertText: '{{char}}', category: 'role', description: '当前角色名称' },
  { token: '{{user}}', insertText: '{{user}}', category: 'role', description: '当前玩家称呼' },
  { token: '{{persona}}', insertText: '{{persona}}', category: 'role', description: '当前玩家人设描述' },
  { token: '{{personaDescription}}', insertText: '{{personaDescription}}', category: 'role', description: '当前玩家人设描述（Macros 2.0 别名）' },
  { token: '{{loreBefore}}', insertText: '{{loreBefore}}', category: 'outlet', description: '角色定义前激活的世界书内容' },
  { token: '{{loreAfter}}', insertText: '{{loreAfter}}', category: 'outlet', description: '角色定义后激活的世界书内容' },
  { token: '{{lastUserMessageId}}', insertText: '{{lastUserMessageId}}', category: 'role', description: '最新玩家消息楼层索引（0 起）' },
  { token: '{{lastCharMessageId}}', insertText: '{{lastCharMessageId}}', category: 'role', description: '最新角色消息楼层索引（0 起）' },
  { token: '{{epoch}}', insertText: '{{epoch}}', category: 'time', description: '当前 Unix 秒级时间戳' },
  { token: '{{chatStartDate}}', insertText: '{{chatStartDate}}', category: 'time', description: '当前对话开始日期' },
  { token: '{{chatStartTime}}', insertText: '{{chatStartTime}}', category: 'time', description: '当前对话开始时间' },
  { token: '{{lastMessageDate}}', insertText: '{{lastMessageDate}}', category: 'time', description: '最近一条消息的日期' },
  { token: '{{lastMessageTime}}', insertText: '{{lastMessageTime}}', category: 'time', description: '最近一条消息的时间' },
  { token: '{{description}}', insertText: '{{description}}', category: 'role', description: '角色外貌/背景描述' },
  { token: '{{personality}}', insertText: '{{personality}}', category: 'role', description: '角色性格设定' },
  { token: '{{scenario}}', insertText: '{{scenario}}', category: 'role', description: '当前剧情场景' },
  { token: '{{original}}', insertText: '{{original}}', category: 'role', description: '保留原有系统提示内容' },
  { token: '{{lastMessage}}', insertText: '{{lastMessage}}', category: 'role', description: '最近一条消息正文' },
  { token: '{{lastUserMessage}}', insertText: '{{lastUserMessage}}', category: 'role', description: '玩家最后一条消息' },
  { token: '{{lastCharMessage}}', insertText: '{{lastCharMessage}}', category: 'role', description: '角色最后一条回复' },
  { token: '{{chatLength}}', insertText: '{{chatLength}}', category: 'role', description: '当前对话可见消息总楼层数' },
  { token: '{{messageCount}}', insertText: '{{messageCount}}', category: 'role', description: '当前对话可见消息总楼层数（chatLength 别名）' },
  { token: '{{activeWorldbooks}}', insertText: '{{activeWorldbooks}}', category: 'outlet', description: '当前生效的世界书名称列表' },
  { token: '{{defaultExpression}}', insertText: '{{defaultExpression}}', category: 'role', description: '角色默认表情名' },
  { token: '{{lastExpression}}', insertText: '{{lastExpression}}', category: 'role', description: '角色最近一次触发表情' },
  { token: '{{availableExpressions}}', insertText: '{{availableExpressions}}', category: 'role', description: '角色可用表情列表' },
  { token: '{{banned}}', insertText: '{{banned}}', category: 'role', description: '当前会话/预设禁词列表' },
  // 变量读写
  { token: '{{getvar::}}', insertText: '{{getvar::}}', category: 'var', description: '读取当前会话变量', cursorOffset: -2 },
  { token: '{{setvar::k::v}}', insertText: '{{setvar::key::value}}', category: 'var', description: '设置当前会话变量', cursorOffset: -9 },
  { token: '{{addvar::k::1}}', insertText: '{{addvar::key::1}}', category: 'var', description: '累加当前会话变量', cursorOffset: -5 },
  { token: '{{incvar::}}', insertText: '{{incvar::}}', category: 'var', description: '会话数值变量自增 +1', cursorOffset: -2 },
  { token: '{{decvar::}}', insertText: '{{decvar::}}', category: 'var', description: '会话数值变量自减 -1', cursorOffset: -2 },
  { token: '{{hasvar::}}', insertText: '{{hasvar::}}', category: 'var', description: '判断会话变量是否存在', cursorOffset: -2 },
  { token: '{{getglobalvar::}}', insertText: '{{getglobalvar::}}', category: 'var', description: '读取跨角色全局变量', cursorOffset: -2 },
  { token: '{{setglobalvar::k::v}}', insertText: '{{setglobalvar::key::value}}', category: 'var', description: '写入跨角色全局变量', cursorOffset: -9 },
  { token: '{{addglobalvar::k::1}}', insertText: '{{addglobalvar::key::1}}', category: 'var', description: '累加跨角色全局变量', cursorOffset: -5 },
  { token: '{{.var = val}}', insertText: '{{.key = value}}', category: 'var', description: 'Macros 2.0 局部变量简写赋值（支持 +=）', cursorOffset: -2 },
  { token: '{{$global = val}}', insertText: '{{$key = value}}', category: 'var', description: 'Macros 2.0 全局变量简写赋值（支持 +=）', cursorOffset: -2 },
  // 逻辑与随机
  { token: '{{if ...}}...{{/if}}', insertText: '{{if }}...{{elseif }}...{{else}}...{{/if}}', category: 'logic', description: 'Macros 2.0 多分支条件', cursorOffset: -36 },
  { token: '{{hasExtension::}}', insertText: '{{hasExtension::}}', category: 'logic', description: '检查是否已启用指定扩展名', cursorOffset: -2 },
  { token: '{{#if ...}}...{{:else}}...{{/if}}', insertText: '{{#if }}...{{:else}}...{{/if}}', category: 'logic', description: 'CBS 带 else 条件块', cursorOffset: -24 },
  { token: '{{? expr}}', insertText: '{{? 1 + 1}}', category: 'logic', description: '安全算术/逻辑表达式求值', cursorOffset: -2 },
  { token: '{{random::a::b}}', insertText: '{{random::A::B}}', category: 'logic', description: '每次生成随机选一项', cursorOffset: -2 },
  { token: '{{pick::a::b}}', insertText: '{{pick::A::B}}', category: 'logic', description: '缓存稳定伪随机选一项', cursorOffset: -2 },
  { token: '{{roll::1d20}}', insertText: '{{roll::1d20}}', category: 'logic', description: '掷骰子（支持 2d6+3）', cursorOffset: -2 },
  // 时间与格式
  { token: '{{time}}', insertText: '{{time}}', category: 'time', description: '当前时钟（注意可能影响 Prefix 缓存）' },
  { token: '{{time_UTC}}', insertText: '{{time_UTC}}', category: 'time', description: '当前 UTC 标准时间（支持 {{time_UTC::+8}} 偏移）' },
  { token: '{{date}}', insertText: '{{date}}', category: 'time', description: '当前日期' },
  { token: '{{weekday}}', insertText: '{{weekday}}', category: 'time', description: '当前星期几' },
  { token: '{{idle_duration}}', insertText: '{{idle_duration}}', category: 'time', description: '距上条消息的间隔时长' },
  { token: '{{datetimeformat::}}', insertText: '{{datetimeformat::YYYY-MM-DD}}', category: 'time', description: '自定义日期时间格式化', cursorOffset: -2 },
  // 世界书与工具
  { token: '{{outlet::}}', insertText: '{{outlet::}}', category: 'outlet', description: '嵌入世界书 Outlet 输出槽位', cursorOffset: -2 },
  { token: '{{// 注释}}', insertText: '{{// }}', category: 'util', description: '隐藏宏注释（发送前自动剥离）', cursorOffset: -2 },
  { token: '{{trim}}', insertText: '{{trim}}', category: 'util', description: '去除紧邻的空白与换行' },
  { token: '{{newline}}', insertText: '{{newline}}', category: 'util', description: '插入换行符' },
  { token: '{{upper::}}', insertText: '{{upper::}}', category: 'util', description: '将文本转为大写', cursorOffset: -2 },
  { token: '{{lower::}}', insertText: '{{lower::}}', category: 'util', description: '将文本转为小写', cursorOffset: -2 },
  { token: '{{replace::}}', insertText: '{{replace::text::from::to}}', category: 'util', description: '内联文本替换', cursorOffset: -2 },
];

/**
 * 检测光标前是否处于未闭合的 `{{...` 宏输入上下文。
 */
export const detectMacroAutocompleteTrigger = (
  text: string,
  cursorPos: number,
  forceOpen = false,
): MacroAutocompleteTrigger | null => {
  const safeCursor = Math.max(0, Math.min(text.length, cursorPos));
  const prefix = text.slice(0, safeCursor);
  const lastOpen = prefix.lastIndexOf('{{');
  if (lastOpen < 0) {
    return forceOpen ? { startIndex: safeCursor, endIndex: safeCursor, query: '' } : null;
  }
  const between = prefix.slice(lastOpen + 2);
  // 若中间已经闭合 `}}` 或跨多行，则不再触发（除非用户按 Ctrl+Space 强开）
  if (between.includes('}}') || between.includes('\n') || between.length > 48) {
    return forceOpen ? { startIndex: safeCursor, endIndex: safeCursor, query: '' } : null;
  }
  return {
    startIndex: lastOpen,
    endIndex: safeCursor,
    query: between.trim(),
  };
};

export interface QueryMacroAutocompleteOptions {
  chatVariableNames?: readonly string[];
  globalVariableNames?: readonly string[];
  outletNames?: readonly string[];
  limit?: number;
}

/**
 * 合并内置宏 + 动态会话变量 + 全局变量 + 世界书 Outlet，按相关度排序返回候选列表。
 */
export const queryMacroAutocompleteSuggestions = (
  query: string,
  options: QueryMacroAutocompleteOptions = {},
): TavernMacroSuggestion[] => {
  const limit = Math.max(1, Math.min(30, options.limit ?? 12));
  const dynamicItems: TavernMacroSuggestion[] = [];
  const seen = new Set<string>();

  for (const name of options.chatVariableNames || []) {
    const clean = String(name || '').trim();
    if (!clean) continue;
    const tok = `{{getvar::${clean}}}`;
    if (seen.has(tok)) continue;
    seen.add(tok);
    dynamicItems.push({
      token: tok,
      insertText: tok,
      category: 'var',
      description: `当前会话变量「${clean}」`,
    });
  }

  for (const name of options.globalVariableNames || []) {
    const clean = String(name || '').trim();
    if (!clean) continue;
    const tok = `{{getglobalvar::${clean}}}`;
    if (seen.has(tok)) continue;
    seen.add(tok);
    dynamicItems.push({
      token: tok,
      insertText: tok,
      category: 'var',
      description: `跨角色全局变量「${clean}」`,
    });
  }

  for (const name of options.outletNames || []) {
    const clean = String(name || '').trim();
    if (!clean) continue;
    const tok = `{{outlet::${clean}}}`;
    if (seen.has(tok)) continue;
    seen.add(tok);
    dynamicItems.push({
      token: tok,
      insertText: tok,
      category: 'outlet',
      description: `世界书 Outlet 槽位「${clean}」`,
    });
  }

  const all = [...dynamicItems, ...BUILTIN_MACRO_SUGGESTIONS];
  const q = query.trim().toLowerCase();
  if (!q) return all.slice(0, limit);

  const scored: Array<{ item: TavernMacroSuggestion; score: number }> = [];
  for (const item of all) {
    const bare = item.token.replace(/^\{\{|\}\}$/g, '').toLowerCase();
    const desc = item.description.toLowerCase();
    let score = 0;
    if (bare === q) score = 100;
    else if (bare.startsWith(q)) score = 80;
    else if (bare.includes(q)) score = 50;
    else if (desc.includes(q)) score = 30;
    if (score > 0) scored.push({ item, score });
  }
  scored.sort((a, b) => b.score - a.score);
  return scored.slice(0, limit).map((s) => s.item);
};

/**
 * 将选中的宏候选无破坏插入当前文本，并返回新的文本与光标位置。
 */
export const applyMacroAutocompleteInsertion = (
  text: string,
  trigger: MacroAutocompleteTrigger,
  suggestion: TavernMacroSuggestion,
): { nextText: string; nextCursor: number } => {
  const before = text.slice(0, trigger.startIndex);
  const after = text.slice(trigger.endIndex);
  // 若紧跟已有 `}}` 且 insertText 自带 `}}`，避免重复闭合
  const cleanAfter = suggestion.insertText.endsWith('}}') && after.startsWith('}}')
    ? after.slice(2)
    : after;
  const nextText = `${before}${suggestion.insertText}${cleanAfter}`;
  const endPos = before.length + suggestion.insertText.length;
  const nextCursor = Math.max(
    before.length,
    Math.min(nextText.length, endPos + (suggestion.cursorOffset ?? 0)),
  );
  return { nextText, nextCursor };
};
