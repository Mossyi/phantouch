/**
 * 判断键盘事件是否为“非 CJK 输入法组合态的 Enter 键”，
 * 防止拼音 / 日文假名选词按回车上屏时误触发弹窗表单提交。
 */
export const isNonComposingEnter = (event: {
  key?: string;
  keyCode?: number;
  nativeEvent?: { isComposing?: boolean };
}): boolean => (
  event.key === 'Enter'
  && !event.nativeEvent?.isComposing
  && event.keyCode !== 229
);
