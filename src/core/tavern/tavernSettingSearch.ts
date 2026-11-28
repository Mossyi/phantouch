/**
 * ST 1.19 `setting-search.js` 真实 DOM 设置项关键词检索与高亮跳转工具
 *
 * 扫描设置容器内全部 `<label>` / `<section>` 文本，高亮匹配项并支持在匹配结果间顺序滚动定位。
 */

export interface SettingDomHighlightResult {
  matchedElements: HTMLElement[];
  count: number;
}

const HIGHLIGHT_ATTR = 'data-tavern-setting-match';
const ACTIVE_ATTR = 'data-tavern-setting-active';

export const clearSettingDomHighlights = (container: HTMLElement | null): void => {
  if (!container) return;
  container.querySelectorAll(`[${HIGHLIGHT_ATTR}]`).forEach((el) => {
    el.removeAttribute(HIGHLIGHT_ATTR);
    el.removeAttribute(ACTIVE_ATTR);
    (el as HTMLElement).style.removeProperty('outline');
    (el as HTMLElement).style.removeProperty('outline-offset');
    (el as HTMLElement).style.removeProperty('background-color');
    (el as HTMLElement).style.removeProperty('border-radius');
  });
};

export const highlightMatchingSettingsInDom = (
  container: HTMLElement | null,
  rawQuery: string,
): SettingDomHighlightResult => {
  clearSettingDomHighlights(container);
  const query = String(rawQuery || '').trim().toLowerCase();
  if (!container || query.length < 1) {
    return { matchedElements: [], count: 0 };
  }

  const tokens = query.split(/\s+/).filter(Boolean).slice(0, 4);
  if (tokens.length === 0) return { matchedElements: [], count: 0 };

  const candidates = Array.from(
    container.querySelectorAll<HTMLElement>('label, h3, h4, [data-setting-searchable="true"]'),
  );
  const matched: HTMLElement[] = [];
  const seen = new Set<HTMLElement>();

  for (const el of candidates) {
    if (el.offsetParent === null && el.getClientRects().length === 0) continue;
    const text = (el.textContent || '').trim().toLowerCase();
    if (!text || text.length > 400) continue;
    const isHit = tokens.every((tok) => text.includes(tok));
    if (!isHit) continue;
    if (seen.has(el)) continue;
    seen.add(el);
    el.setAttribute(HIGHLIGHT_ATTR, 'true');
    el.style.outline = '2px solid rgba(236, 72, 153, 0.55)';
    el.style.outlineOffset = '2px';
    el.style.backgroundColor = 'rgba(253, 242, 248, 0.85)';
    el.style.borderRadius = '10px';
    matched.push(el);
  }

  return { matchedElements: matched, count: matched.length };
};

export const focusHighlightedSettingElement = (
  elements: readonly HTMLElement[],
  index: number,
): number => {
  if (!elements.length) return -1;
  const safeIdx = ((index % elements.length) + elements.length) % elements.length;
  elements.forEach((el, i) => {
    if (i === safeIdx) {
      el.setAttribute(ACTIVE_ATTR, 'true');
      el.style.outline = '2px solid rgba(219, 39, 119, 0.95)';
      el.style.backgroundColor = 'rgba(252, 231, 243, 0.95)';
    } else {
      el.removeAttribute(ACTIVE_ATTR);
      el.style.outline = '2px solid rgba(236, 72, 153, 0.45)';
      el.style.backgroundColor = 'rgba(253, 242, 248, 0.75)';
    }
  });
  const target = elements[safeIdx];
  try {
    target.scrollIntoView({ behavior: 'smooth', block: 'center' });
  } catch {
    target.scrollIntoView();
  }
  return safeIdx;
};
