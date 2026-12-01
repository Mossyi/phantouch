import { useLayoutEffect, useState } from 'react';
import type { VisibleViewport } from '../core/platform/viewportLayout';

export function useVisibleViewport(active: boolean) {
  const [view, setView] = useState<VisibleViewport>();
  useLayoutEffect(() => {
    if (!active) return;
    const vv = window.visualViewport;
    const refresh = () => setView({ left: vv?.offsetLeft ?? 0, top: vv?.offsetTop ?? 0,
      width: vv?.width ?? window.innerWidth, height: vv?.height ?? window.innerHeight });
    refresh();
    window.addEventListener('resize', refresh);
    vv?.addEventListener('resize', refresh);
    vv?.addEventListener('scroll', refresh);
    return () => {
      window.removeEventListener('resize', refresh);
      vv?.removeEventListener('resize', refresh);
      vv?.removeEventListener('scroll', refresh);
    };
  }, [active]);
  return view;
}
