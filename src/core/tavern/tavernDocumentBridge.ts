// A WindowProxy survives navigation; the bridge port belongs to its original document.
export const createTavernDocumentId = (): string =>
  Array.from(globalThis.crypto.getRandomValues(new Uint8Array(24)), (byte) => byte.toString(16).padStart(2, '0')).join('');

export const buildTavernFrameCsp = (allowExternalMedia: boolean, displayNonce?: string): string => {
  const media = allowExternalMedia ? 'data: blob: https: http:' : 'data: blob:';
  const script = displayNonce && /^[a-f0-9]{48}$/.test(displayNonce) ? "'nonce-" + displayNonce + "'" : "'unsafe-inline'";
  return "default-src 'none'; script-src " + script + "; style-src 'unsafe-inline'; "
    + "img-src " + media + "; media-src " + media + "; font-src data: blob:; "
    + "connect-src 'none'; frame-src 'none'; object-src 'none'; base-uri 'none'; form-action 'none';";
};

export const isTavernDocumentHandshake = (
  event: MessageEvent,
  frame: Window | null | undefined,
  documentId: string,
): boolean => Boolean(frame && event.source === frame && event.origin === 'null'
  && event.data?.__ycyTavernDocument === documentId && event.ports.length === 1);

// Must run before any card/extension-authored script.
export const buildTavernDocumentTransport = (documentId?: string): string => documentId
  ? `var __channel = new MessageChannel();
  var __bridgePort = __channel.port1;
  if (document.currentScript) document.currentScript.remove();
  window.parent.postMessage({ __ycyTavernDocument: ${JSON.stringify(documentId)} }, '*', [__channel.port2]);
  window.addEventListener('pagehide', function() {
    __bridgePort.postMessage({ __ycyDocumentClosed: true });
    __bridgePort.close();
  }, { once: true });
  function listenToHost(handler) {
    __bridgePort.addEventListener('message', handler);
    __bridgePort.start();
  }
  function postToHost(message) { __bridgePort.postMessage(message); }`
  : `function listenToHost(handler) {
    window.addEventListener('message', function(ev) { if (ev.source === window.parent) handler(ev); });
  }
  function postToHost(message) { window.parent.postMessage(message, '*'); }`;
