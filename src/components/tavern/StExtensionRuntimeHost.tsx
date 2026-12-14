import { createTavernDocumentId } from '../../core/tavern/tavernDocumentBridge';
import { useTavernDocumentBridge } from './useTavernDocumentBridge';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  InstalledStExtension,
  TAVERN_ST_EXTENSIONS_CHANGED_EVENT,
  buildStExtensionSandboxDoc,
  clearStExtensionPromptsFor,
  loadInstalledStExtensions,
  recordStExtensionRuntimeError,
  saveInstalledStExtensions,
  setStExtensionInjectedPrompt,
} from '../../core/tavern/stExtensionHost';
import { TAVERN_LARGE_STORAGE_HYDRATED_EVENT } from '../../core/tavern/tavernLargeStorage';
import {
  TAVERN_EXTENSION_MASTER_CHANGED_EVENT,
  isTavernExtensionSubsystemPaused,
} from '../../core/tavern/tavernExtensionMaster';
import type { TavernVariableMap } from '../../core/tavern/tavernVariables';

export interface StExtensionRuntimeHostProps {
  cardId: string;
  sessionKey: string;
  isSessionCurrent?: () => boolean;
  charName: string;
  userName: string;
  messages: Array<{ id: string; role: string; content: string }>;
  variables: TavernVariableMap;
  isGenerating?: boolean;
  onUpdateVariables: (patch: Record<string, unknown>, replace?: boolean) => void;
  onTriggerSlash: (command: string) => void;
  onNotice?: (message: string) => void;
}

/**
 * 聊天页常驻隐形 ST 插件运行时宿主：
 * 在独立无同源权限沙盒（仅 `sandbox="allow-scripts"`）内运行所有已启用的第三方 ST 插件，
 * 实时同步消息与变量上下文、广播 CHAT_CHANGED / MESSAGE_SENT / MESSAGE_RECEIVED 事件，
 * 并接收插件通过 `setExtensionPrompt`、`TavernHelper.insertOrAssignVariables`、`triggerSlash` 回传的指令。
 */
const FORBIDDEN_EXT_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

const sanitizeExtensionObject = (raw: unknown, maxKeys = 120): Record<string, unknown> | null => {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const clean: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(raw as Record<string, unknown>).slice(0, maxKeys)) {
    const key = String(k || '').trim().slice(0, 80);
    if (!key || FORBIDDEN_EXT_KEYS.has(key)) continue;
    clean[key] = v;
  }
  return clean;
};

interface StExtensionSandboxIframeProps {
  ext: InstalledStExtension;
  context: Pick<StExtensionRuntimeHostProps, 'cardId' | 'charName' | 'userName' | 'messages' | 'variables'>;
  isGenerating: boolean;
  sessionKey: string;
  onMessage: (ext: InstalledStExtension, documentId: string, data: unknown) => void;
}

const StExtensionSandboxIframe: React.FC<StExtensionSandboxIframeProps> = ({ ext, context, isGenerating, sessionKey, onMessage }) => {
  const iframeRef = useRef<HTMLIFrameElement>(null);
  const current = useRef(context);
  current.current = context;
  const documentId = useMemo(createTavernDocumentId,
    [sessionKey, ext.id, ext.entryJs, ext.styleCss, ext.installedAt, context.charName, context.userName]);
  const ready = useRef(false);
  const lastMessageId = useRef<string | undefined>(undefined);
  const prevGeneratingRef = useRef<boolean>(isGenerating);
  const sync = (state: typeof context) => ({
    __ycyStHost: true, type: 'syncContext', payload: {
      messages: state.messages.slice(-40).map((m, i) => ({
        id: m.id, mesid: i, name: m.role === 'user' ? state.userName : state.charName,
        is_user: m.role === 'user', mes: m.content.slice(0, 8_000), message: m.content.slice(0, 8_000),
      })),
      variables: state.variables,
    },
  });
  const bridge = useTavernDocumentBridge(iframeRef, documentId, (data) => onMessage(ext, documentId, data), () => {
    ready.current = true;
    lastMessageId.current = current.current.messages.at(-1)?.id;
    bridge.post(sync(current.current));
    bridge.post({ __ycyStHost: true, type: 'event', eventName: 'chat_id_changed', payload: sessionKey });
  }, () => {
    ready.current = false;
    clearStExtensionPromptsFor(ext.id, sessionKey, documentId);
  });
  const srcDoc = useMemo(() => buildStExtensionSandboxDoc(ext, {
    charName: current.current.charName, userName: current.current.userName,
    characterId: current.current.cardId, messages: current.current.messages, variables: current.current.variables,
  }, documentId), [documentId]);

  useEffect(() => {
    if (!ready.current) return;
    bridge.post(sync(context));
    const latest = context.messages.at(-1);
    if (!latest || latest.id === lastMessageId.current) return;
    lastMessageId.current = latest.id;
    if (latest.role === 'user' || latest.role === 'assistant') {
      bridge.post({ __ycyStHost: true, type: 'event',
        eventName: latest.role === 'user' ? 'message_sent' : 'message_received',
        payload: Math.min(39, context.messages.length - 1),
      });
    }
  }, [context.messages, context.variables, bridge.post]);

  useEffect(() => {
    if (prevGeneratingRef.current === isGenerating) return;
    prevGeneratingRef.current = isGenerating;
    if (!ready.current) return;
    bridge.post({
      __ycyStHost: true,
      type: 'event',
      eventName: isGenerating ? 'generation_started' : 'generation_ended',
      payload: Math.max(0, current.current.messages.length - 1),
    });
  }, [isGenerating, bridge.post]);

  return <iframe key={documentId} ref={iframeRef} onLoad={bridge.onLoad}
    title={'st-ext-runtime-' + ext.id} sandbox="allow-scripts" srcDoc={srcDoc}
    style={{ display: 'none', width: 0, height: 0, border: 0 }} />;
};

export const StExtensionRuntimeHost: React.FC<StExtensionRuntimeHostProps> = React.memo(({
  cardId, sessionKey, isSessionCurrent, charName, userName, messages, variables, isGenerating = false, onUpdateVariables, onTriggerSlash, onNotice,
}) => {
  const [hydrationVersion, setHydrationVersion] = useState(0);
  useEffect(() => {
    const onRefresh = () => setHydrationVersion((v) => v + 1);
    const events = [TAVERN_LARGE_STORAGE_HYDRATED_EVENT, TAVERN_ST_EXTENSIONS_CHANGED_EVENT, TAVERN_EXTENSION_MASTER_CHANGED_EVENT];
    for (const event of events) window.addEventListener(event, onRefresh);
    return () => { for (const event of events) window.removeEventListener(event, onRefresh); };
  }, []);

  const extensions = useMemo<InstalledStExtension[]>(
    () => (isTavernExtensionSubsystemPaused('plugins') ? [] : loadInstalledStExtensions().filter((ext) => ext.enabled)),
    [sessionKey, hydrationVersion],
  );
  const handleMessage = (ext: InstalledStExtension, documentId: string, raw: unknown) => {
    if (isSessionCurrent?.() === false || isTavernExtensionSubsystemPaused('plugins')) return;
    const installed = loadInstalledStExtensions().find((item) => item.id === ext.id && item.enabled);
    if (!installed || installed.entryJs !== ext.entryJs || installed.styleCss !== ext.styleCss || installed.installedAt !== ext.installedAt) return;
    if (!raw || typeof raw !== 'object') return;
    const data = raw as { __ycyStExt?: boolean; extensionId?: string; type?: string; payload?: unknown };
    if (data.__ycyStExt !== true || data.extensionId !== ext.id) return;

    if (data.type === 'setExtensionPrompt' && data.payload && typeof data.payload === 'object' && !Array.isArray(data.payload)) {
      const p = data.payload as Record<string, unknown>;
      const rawDepth = Number(p.depth);
      setStExtensionInjectedPrompt({
        extensionId: ext.id,
        key: typeof p.key === 'string' && p.key.trim() ? p.key.trim().slice(0, 64) : ext.id,
        content: typeof p.content === 'string' ? p.content.slice(0, 12_000) : '',
        position: p.position === 'in_chat' ? 'in_chat' : (p.position === 'before_prompt' ? 'before_prompt' : 'in_prompt'),
        depth: Number.isFinite(rawDepth) ? Math.min(20, Math.max(0, Math.round(rawDepth))) : 0,
        role: p.role === 'user' || p.role === 'assistant' ? p.role : 'system',
        scan: p.scan === true,
      }, sessionKey, documentId);
    } else if (data.type === 'updateVariables') {
      const cleanPatch = sanitizeExtensionObject(data.payload, 120);
      if (cleanPatch && Object.keys(cleanPatch).length > 0) onUpdateVariables(cleanPatch, false);
    } else if (data.type === 'triggerSlash' && typeof data.payload === 'string') {
      const cmd = data.payload.trim().slice(0, 4_000);
      if (cmd) onTriggerSlash(cmd);
    } else if (data.type === 'saveSettings') {
      const cleanSettings = sanitizeExtensionObject(data.payload, 200);
      if (!cleanSettings) return;
      try { if (JSON.stringify(cleanSettings).length > 256_000) return; } catch { return; }
      saveInstalledStExtensions(loadInstalledStExtensions().map((item) =>
        item.id === ext.id ? { ...item, settings: cleanSettings } : item), { silent: true });
    } else if (data.type === 'notice' && typeof data.payload === 'string') {
      onNotice?.(ext.displayName + '：' + data.payload.slice(0, 120));
    } else if (data.type === 'error' && typeof data.payload === 'string') {
      recordStExtensionRuntimeError(ext.id, ext.displayName, data.payload);
    }
  };

  if (!extensions.length) return null;
  return <div aria-hidden="true" className="hidden">
    {extensions.map((ext) => <StExtensionSandboxIframe key={JSON.stringify([ext.id, sessionKey])}
      ext={ext} isGenerating={isGenerating} sessionKey={sessionKey} context={{ cardId, charName, userName, messages, variables }}
      onMessage={handleMessage} />)}
  </div>;
});
