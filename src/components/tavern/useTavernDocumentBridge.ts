import { useCallback, useLayoutEffect, useRef, type RefObject } from 'react';
import { isTavernDocumentHandshake } from '../../core/tavern/tavernDocumentBridge';

export function useTavernDocumentBridge(
  frame: RefObject<HTMLIFrameElement | null>,
  documentId: string,
  onMessage: (data: unknown) => void,
  onReady?: () => void,
  onClose?: () => void,
) {
  const state = useRef<{ id: string; port: MessagePort | null; consumed: boolean; loads: number } | null>(null);
  const callbacks = useRef({ onMessage, onReady, onClose });
  callbacks.current = { onMessage, onReady, onClose };
  const post = useCallback((data: unknown) => {
    const current = state.current;
    if (current?.id === documentId) current.port?.postMessage(data);
  }, [documentId]);
  const onLoad = useCallback(() => {
    const current = state.current;
    if (current?.id === documentId && ++current.loads > 1) {
      current.consumed = true;
      current.port?.close();
      current.port = null;
      callbacks.current.onClose?.();
    }
  }, [documentId]);
  useLayoutEffect(() => {
    const current = { id: documentId, port: null as MessagePort | null, consumed: false, loads: 0 };
    state.current = current;
    const closeDocument = callbacks.current.onClose;
    const close = () => {
      current.port?.close();
      current.port = null;
      closeDocument?.();
    };
    const handshake = (event: MessageEvent) => {
      if (!isTavernDocumentHandshake(event, frame.current?.contentWindow, documentId)) return;
      const port = event.ports[0];
      if (current.consumed) { port.close(); return; }
      current.consumed = true;
      current.port = port;
      port.onmessage = ({ data }) => {
        if (state.current !== current || current.port !== port) return;
        if (data?.__ycyDocumentClosed === true) close();
        else callbacks.current.onMessage(data);
      };
      port.onmessageerror = close;
      callbacks.current.onReady?.();
    };
    window.addEventListener('message', handshake);
    return () => {
      window.removeEventListener('message', handshake);
      close();
      if (state.current === current) state.current = null;
    };
  }, [documentId, frame]);
  return { post, onLoad };
}
