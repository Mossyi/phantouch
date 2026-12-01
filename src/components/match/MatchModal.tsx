import React, { useLayoutEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { useBackLayer } from '../tavern/useOverlayBack';

const focusableSelector = 'button:not(:disabled), [href], input:not(:disabled):not([type=hidden]), select:not(:disabled), textarea:not(:disabled), [tabindex="0"]';

type Props = React.PropsWithChildren<{
  className: string;
  theme: 'dark' | 'light';
  onClose: () => void;
  label?: string;
  labelledBy?: string;
  id?: string;
  kind?: 'basket' | 'image';
  layerRef?: React.Ref<HTMLDivElement>;
}>;

export function MatchModal({ className, theme, onClose, label, labelledBy, id, kind, layerRef, children }: Props) {
  const panelRef = useRef<HTMLDivElement>(null);
  useBackLayer(true, onClose); // App dispatches Escape and native Back to the top overlay.
  useLayoutEffect(() => {
    const panel = panelRef.current;
    if (!panel) return;
    const previous = document.activeElement;
    panel.focus({ preventScroll: true });
    const onTab = (event: KeyboardEvent) => {
      if (event.key !== 'Tab' || document.querySelector('[data-update-modal-layer]') ||
          Array.from(document.querySelectorAll('[data-match-modal]')).pop() !== panel) return;
      // Also keep the always-available hardware stop in the keyboard focus loop.
      const targets = [...panel.querySelectorAll<HTMLElement>(focusableSelector),
        ...document.querySelectorAll<HTMLElement>('[data-global-emergency-stop]')]
        .filter((node) => node.getClientRects().length > 0);
      const at = targets.indexOf(document.activeElement as HTMLElement);
      event.preventDefault();
      const next = at < 0 ? (event.shiftKey ? targets.length - 1 : 0) : (at + (event.shiftKey ? -1 : 1) + targets.length) % targets.length;
      (targets[next] ?? panel).focus({ preventScroll: true });
    };
    document.addEventListener('keydown', onTab);
    return () => {
      document.removeEventListener('keydown', onTab);
      if (previous instanceof HTMLElement && previous.isConnected &&
          (panel.contains(document.activeElement) || document.activeElement === document.body)) previous.focus({ preventScroll: true });
    };
  }, []);

  if (typeof document === 'undefined') return null;
  return createPortal(
    <div ref={layerRef} className="match-view match-modal-layer" data-theme={theme} data-match-modal-kind={kind}
      onClick={(event) => { if (event.target === event.currentTarget) onClose(); }}>
      <div ref={panelRef} data-match-modal role="dialog" aria-modal="true" aria-label={label} aria-labelledby={labelledBy}
        id={id} className={className} tabIndex={-1}>{children}</div>
    </div>, document.body,
  );
}
