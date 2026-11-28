import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  InstalledStExtension,
  TAVERN_ST_EXTENSIONS_CHANGED_EVENT,
  buildStExtensionSandboxDoc,
  clearStExtensionPromptsFor,
  loadInstalledStExtensions,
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
  charName: string;
  userName: string;
  messages: Array<{ id: string; role: string; content: string }>;
  variables: TavernVariableMap;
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
export const StExtensionRuntimeHost: React.FC<StExtensionRuntimeHostProps> = React.memo(({
  cardId,
  charName,
  userName,
  messages,
  variables,
  onUpdateVariables,
  onTriggerSlash,
  onNotice,
}) => {
  const [hydrationVersion, setHydrationVersion] = useState(0);
  useEffect(() => {
    const onRefresh = () => setHydrationVersion((v) => v + 1);
    window.addEventListener(TAVERN_LARGE_STORAGE_HYDRATED_EVENT, onRefresh);
    window.addEventListener(TAVERN_ST_EXTENSIONS_CHANGED_EVENT, onRefresh);
    window.addEventListener(TAVERN_EXTENSION_MASTER_CHANGED_EVENT, onRefresh);
    return () => {
      window.removeEventListener(TAVERN_LARGE_STORAGE_HYDRATED_EVENT, onRefresh);
      window.removeEventListener(TAVERN_ST_EXTENSIONS_CHANGED_EVENT, onRefresh);
      window.removeEventListener(TAVERN_EXTENSION_MASTER_CHANGED_EVENT, onRefresh);
    };
  }, []);

  const extensions = useMemo<InstalledStExtension[]>(
    () => (isTavernExtensionSubsystemPaused('plugins') ? [] : loadInstalledStExtensions().filter((ext) => ext.enabled)),
    [cardId, hydrationVersion],
  );

  const iframeRefs = useRef<Map<string, HTMLIFrameElement>>(new Map());
  const readyIframesRef = useRef<Set<string>>(new Set());
  const prevActiveIdsRef = useRef<Set<string>>(new Set());
  const prevCleanupCardIdRef = useRef<string>(cardId);
  const callbacksRef = useRef({ onUpdateVariables, onTriggerSlash, onNotice });
  callbacksRef.current = { onUpdateVariables, onTriggerSlash, onNotice };
  const latestStateRef = useRef({ cardId, charName, userName, messages, variables });
  latestStateRef.current = { cardId, charName, userName, messages, variables };

  const lastMessageIdRef = useRef<string | null>(messages.at(-1)?.id ?? null);
  const lastCardIdRef = useRef<string>(cardId);

  // 仅在切换角色或具体插件被停用/卸载时清除已注入的旧提示词与 ready 状态，避免刷新列表误清仍在运行的插件
  useEffect(() => {
    const nextIds = new Set(extensions.map((ext) => ext.id));
    const cardChanged = prevCleanupCardIdRef.current !== cardId;
    for (const prevId of prevActiveIdsRef.current) {
      if (cardChanged || !nextIds.has(prevId)) {
        clearStExtensionPromptsFor(prevId);
        readyIframesRef.current.delete(`${prevId}_${prevCleanupCardIdRef.current}`);
      }
    }
    if (cardChanged) {
      readyIframesRef.current.clear();
    }
    prevActiveIdsRef.current = nextIds;
    prevCleanupCardIdRef.current = cardId;
  }, [extensions, cardId]);

  useEffect(() => () => {
    for (const id of prevActiveIdsRef.current) {
      clearStExtensionPromptsFor(id);
    }
    readyIframesRef.current.clear();
  }, []);

  // 为每个已启用插件构建稳定的初始沙盒文档（仅在插件或角色变更时重建）
  const docs = useMemo(
    () =>
      extensions.map((ext) => ({
        ext,
        srcDoc: buildStExtensionSandboxDoc(ext, {
          charName,
          userName,
          characterId: cardId,
          messages: messages.slice(-40),
          variables,
        }),
      })),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [extensions, cardId, charName, userName],
  );

  // 监听来自所有常驻插件沙盒的白名单 postMessage
  useEffect(() => {
    if (extensions.length === 0) return;
    const extById = new Map(extensions.map((ext) => [ext.id, ext]));

    const handleMessage = (event: MessageEvent) => {
      const data = event.data;
      if (!data || typeof data !== 'object' || data.__ycyStExt !== true) return;
      const extId = typeof data.extensionId === 'string' ? data.extensionId : '';
      const iframe = iframeRefs.current.get(extId);
      if (!iframe || event.source !== iframe.contentWindow) return;
      const ext = extById.get(extId);
      if (!ext) return;

      if (data.type === 'setExtensionPrompt' && data.payload && typeof data.payload === 'object') {
        const p = data.payload as Record<string, unknown>;
        setStExtensionInjectedPrompt({
          extensionId: ext.id,
          key: typeof p.key === 'string' && p.key ? p.key : ext.id,
          content: typeof p.content === 'string' ? p.content : '',
          position: p.position === 'in_chat' ? 'in_chat' : 'in_prompt',
          depth: Number.isFinite(Number(p.depth)) ? Number(p.depth) : 0,
          role: p.role === 'user' || p.role === 'assistant' ? p.role : 'system',
        });
      } else if (data.type === 'updateVariables' && data.payload && typeof data.payload === 'object' && !Array.isArray(data.payload)) {
        callbacksRef.current.onUpdateVariables(data.payload as Record<string, unknown>, false);
      } else if (data.type === 'triggerSlash' && typeof data.payload === 'string') {
        callbacksRef.current.onTriggerSlash(data.payload);
      } else if (data.type === 'saveSettings' && data.payload && typeof data.payload === 'object' && !Array.isArray(data.payload)) {
        try {
          const serialized = JSON.stringify(data.payload);
          if (!serialized || serialized.length > 256_000) return;
        } catch {
          return;
        }
        const all = loadInstalledStExtensions();
        const next = all.map((item) => (item.id === ext.id ? { ...item, settings: data.payload as Record<string, unknown> } : item));
        saveInstalledStExtensions(next, { silent: true });
      } else if (data.type === 'notice' && typeof data.payload === 'string') {
        callbacksRef.current.onNotice?.(`${ext.displayName}：${data.payload.slice(0, 120)}`);
      }
    };

    window.addEventListener('message', handleMessage);
    return () => window.removeEventListener('message', handleMessage);
  }, [extensions]);

  // 同步上下文并派发 CHAT_CHANGED / MESSAGE_SENT / MESSAGE_RECEIVED 生命周期事件
  useEffect(() => {
    if (extensions.length === 0) return;

    const payloadMessages = messages.slice(-40).map((m, i) => ({
      id: m.id,
      mesid: i,
      name: m.role === 'user' ? userName : charName,
      is_user: m.role === 'user',
      mes: m.content.slice(0, 8_000),
      message: m.content.slice(0, 8_000),
    }));

    const postToAll = (msg: Record<string, unknown>) => {
      for (const [extId, iframe] of iframeRefs.current.entries()) {
        if (!readyIframesRef.current.has(`${extId}_${cardId}`)) continue;
        try {
          iframe.contentWindow?.postMessage({ __ycyStHost: true, ...msg }, '*');
        } catch {
          // 忽略卸载竞态
        }
      }
    };

    postToAll({
      type: 'syncContext',
      payload: { messages: payloadMessages, variables },
    });

    if (lastCardIdRef.current !== cardId) {
      lastCardIdRef.current = cardId;
      lastMessageIdRef.current = messages.at(-1)?.id ?? null;
      postToAll({ type: 'event', eventName: 'chat_id_changed', payload: cardId });
      return;
    }

    const latest = messages.at(-1);
    if (latest && latest.id !== lastMessageIdRef.current) {
      lastMessageIdRef.current = latest.id;
      const idx = Math.max(0, payloadMessages.length - 1);
      if (latest.role === 'user') {
        postToAll({ type: 'event', eventName: 'message_sent', payload: idx });
      } else if (latest.role === 'assistant') {
        postToAll({ type: 'event', eventName: 'message_received', payload: idx });
      }
    }
  }, [extensions.length, cardId, charName, userName, messages, variables]);

  if (docs.length === 0) return null;

  return (
    <div aria-hidden="true" className="hidden">
      {docs.map(({ ext, srcDoc }) => (
        <iframe
          key={`${ext.id}_${cardId}`}
          ref={(node) => {
            if (node) iframeRefs.current.set(ext.id, node);
            else {
              iframeRefs.current.delete(ext.id);
              readyIframesRef.current.delete(`${ext.id}_${cardId}`);
            }
          }}
          onLoad={(event) => {
            const frameKey = `${ext.id}_${cardId}`;
            readyIframesRef.current.add(frameKey);
            const state = latestStateRef.current;
            const payloadMessages = state.messages.slice(-40).map((m, i) => ({
              id: m.id,
              mesid: i,
              name: m.role === 'user' ? state.userName : state.charName,
              is_user: m.role === 'user',
              mes: m.content.slice(0, 8_000),
              message: m.content.slice(0, 8_000),
            }));
            try {
              event.currentTarget.contentWindow?.postMessage({
                __ycyStHost: true,
                type: 'syncContext',
                payload: { messages: payloadMessages, variables: state.variables },
              }, '*');
              event.currentTarget.contentWindow?.postMessage({
                __ycyStHost: true,
                type: 'event',
                eventName: 'chat_id_changed',
                payload: state.cardId,
              }, '*');
            } catch {
              // 忽略卸载竞态
            }
          }}
          title={`st-ext-runtime-${ext.id}`}
          sandbox="allow-scripts"
          srcDoc={srcDoc}
          style={{ display: 'none', width: 0, height: 0, border: 0 }}
        />
      ))}
    </div>
  );
});

StExtensionRuntimeHost.displayName = 'StExtensionRuntimeHost';
