/**
 * 酒馆沉浸全屏轻量状态桥（零外部依赖，避免 App.tsx 首屏静态拉入酒馆工具大包）。
 */
export const TAVERN_FULLSCREEN_CHANGED_EVENT = 'ycy:tavern-fullscreen-changed';

let fullscreenActive = false;

export const isTavernFullscreenActive = (): boolean => fullscreenActive;

export const setTavernFullscreenActive = (active: boolean): void => {
  const next = Boolean(active);
  if (fullscreenActive === next) return;
  fullscreenActive = next;
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(TAVERN_FULLSCREEN_CHANGED_EVENT, { detail: { active: next } }));
  }
};
