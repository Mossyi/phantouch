const INTERACTIVE = 'button,a,input,textarea,select,summary,label,[contenteditable=true],[role=button],[data-no-double-tap]';

export const blocksTavernMessageGesture = (target: EventTarget | null, boundary: Element, editing = false): boolean => {
  const selection = boundary.ownerDocument.getSelection?.();
  if (selection && !selection.isCollapsed && selection.toString().trim()) return true;
  let node = target instanceof Element ? target : target instanceof Node ? target.parentElement : null;
  while (node && node !== boundary) {
    if (node.matches(INTERACTIVE) || (editing && node.matches('pre,code'))) return true;
    if (node.scrollWidth > node.clientWidth + 1) {
      const overflow = node.ownerDocument.defaultView?.getComputedStyle(node).overflowX;
      if (overflow === 'auto' || overflow === 'scroll') return true;
    }
    node = node.parentElement;
  }
  return false;
};
