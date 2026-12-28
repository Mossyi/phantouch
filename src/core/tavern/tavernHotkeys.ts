export type TavernHotkeyAction =
  | 'abort_or_close'
  | 'edit_last_user'
  | 'swipe_prev'
  | 'swipe_next'
  | 'regenerate_last'
  | 'continue_last'
  | 'impersonate'
  | 'open_search'
  | 'quick_checkpoint'
  | 'toggle_hotkey_help'
  | 'quick_reply_1'
  | 'quick_reply_2'
  | 'quick_reply_3'
  | 'quick_reply_4'
  | 'quick_reply_5'
  | 'quick_reply_6'
  | 'quick_reply_7'
  | 'quick_reply_8'
  | 'quick_reply_9';

export interface TavernHotkeyBinding {
  action: TavernHotkeyAction;
  keys: string;
  label: string;
  description: string;
}

export const TAVERN_HOTKEY_BINDINGS: readonly TavernHotkeyBinding[] = [
  { action: 'abort_or_close', keys: 'Esc', label: '中止生成', description: '正在流式回复时立即中止生成' },
  { action: 'edit_last_user', keys: '↑', label: '编辑上条发言', description: '空输入框时快速编辑最后一条玩家消息' },
  { action: 'swipe_prev', keys: '← / Alt + ←', label: '上一条候选', description: '切换到上一条 Swipe 候选（Alt+← 输入时亦可用）' },
  { action: 'swipe_next', keys: '→ / Alt + →', label: '下一条候选', description: '切换到下一条或新抽 Swipe 候选（Alt+→ 输入时亦可用）' },
  { action: 'regenerate_last', keys: 'Alt + R / Ctrl+Shift+R', label: '重生成末条', description: '重新生成最后一条 AI 回复' },
  { action: 'continue_last', keys: 'Alt + C / Ctrl+Shift+C', label: '无缝续写', description: '让角色紧接末尾继续续写' },
  { action: 'impersonate', keys: 'Alt + I', label: 'AI 代我回复', description: '根据当前人设替玩家起草下一句台词' },
  { action: 'open_search', keys: 'Ctrl + F / Alt + F', label: '搜索对话', description: '打开站内消息搜词面板' },
  { action: 'quick_checkpoint', keys: 'Alt + B', label: '快捷检查点', description: '在当前最新楼层打下检查点快照' },
  { action: 'quick_reply_1', keys: 'Alt + 1 ~ 9', label: '快捷回复触发', description: '一键触发快捷回复栏第 1–9 个按钮（无弹窗且未生成时生效）' },
  { action: 'toggle_hotkey_help', keys: 'Alt + K / ?', label: '快捷键速查', description: '打开或关闭本快捷键速查弹窗（亦支持 /hotkeys）' },
];

export interface TavernMarkdownHotkeyItem {
  keys: string;
  label: string;
  description: string;
}

export const TAVERN_MARKDOWN_HOTKEY_BINDINGS: readonly TavernMarkdownHotkeyItem[] = [
  { keys: 'Ctrl + B', label: '加粗', description: '为选中文本包裹或取消 **加粗**' },
  { keys: 'Ctrl + I', label: '斜体 / 动作描写', description: '为选中文本包裹或取消 *斜体动作*' },
  { keys: 'Ctrl + U', label: '下划线', description: '为选中文本包裹或取消 __下划线__' },
  { keys: 'Ctrl + K', label: '行内代码', description: '为选中文本包裹或取消 `代码`' },
  { keys: 'Ctrl + Shift + ~', label: '删除线', description: '为选中文本包裹或取消 ~~删除线~~' },
];

export interface TavernHotkeyEventLike {
  key: string;
  ctrlKey?: boolean;
  metaKey?: boolean;
  altKey?: boolean;
  shiftKey?: boolean;
  defaultPrevented?: boolean;
}

export interface TavernHotkeyContext {
  isTypingInput: boolean;
  inputEmpty: boolean;
  isLoading: boolean;
  hasOverlayOpen?: boolean;
}

/**
 * ST `public/scripts/keyboard.js` 键盘快捷键路由：
 * 严格区分输入态与浏览态，避免误截获用户正常打字或系统组合键。
 */
export const matchTavernHotkeyAction = (
  event: TavernHotkeyEventLike,
  ctx: TavernHotkeyContext,
): TavernHotkeyAction | null => {
  if (event.defaultPrevented) return null;
  const key = String(event.key || '');
  const lower = key.toLowerCase();
  const hasCtrlOrMeta = Boolean(event.ctrlKey || event.metaKey);
  const hasAlt = Boolean(event.altKey);

  // Alt + K / Alt + / 随时开关快捷键速查弹窗
  if (hasAlt && !hasCtrlOrMeta && (lower === 'k' || key === '/' || key === '?')) {
    return 'toggle_hotkey_help';
  }

  // Ctrl/Cmd + F（仅在未聚焦普通输入框时）或 Alt + F 随时唤起站内搜词
  if (((hasCtrlOrMeta && !hasAlt && !ctx.isTypingInput) || (hasAlt && !hasCtrlOrMeta)) && lower === 'f') {
    return 'open_search';
  }

  // 以下 Alt / Ctrl+Shift 快捷键在弹窗打开时不触发
  if (ctx.hasOverlayOpen) return null;

  // Wave 48: 桌面/外接键盘非输入态按 ? 快速打开快捷键速查表
  if (!hasCtrlOrMeta && !hasAlt && !ctx.isTypingInput && key === '?') {
    return 'toggle_hotkey_help';
  }

  // Wave 48: Ctrl/Cmd + Shift + R/C 桌面端重生成与续写（非输入态触发，避免与系统刷新/复制冲突）
  if (hasCtrlOrMeta && event.shiftKey && !hasAlt && !ctx.isTypingInput && !ctx.isLoading) {
    if (lower === 'r') return 'regenerate_last';
    if (lower === 'c') return 'continue_last';
    return null;
  }

  if (hasAlt && !hasCtrlOrMeta && !event.shiftKey) {
    if (lower === 'r') return 'regenerate_last';
    if (lower === 'c') return 'continue_last';
    if (lower === 'i') return 'impersonate';
    if (lower === 'b') return 'quick_checkpoint';
    if (!ctx.isLoading && /^[1-9]$/.test(key)) return `quick_reply_${key}` as TavernHotkeyAction;
    if (!ctx.isLoading && key === 'ArrowLeft') return 'swipe_prev';
    if (!ctx.isLoading && key === 'ArrowRight') return 'swipe_next';
    return null;
  }

  if (hasCtrlOrMeta || hasAlt) return null;

  if (key === 'Escape' && ctx.isLoading) {
    return 'abort_or_close';
  }
  if (key === 'ArrowUp' && ctx.inputEmpty && !ctx.isLoading) {
    return 'edit_last_user';
  }
  if (!ctx.isTypingInput && !ctx.isLoading) {
    if (key === 'ArrowLeft') return 'swipe_prev';
    if (key === 'ArrowRight') return 'swipe_next';
  }
  return null;
};
