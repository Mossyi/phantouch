import React, { useEffect, useMemo, useRef, useState } from 'react';
import { buildTavernDocumentTransport, buildTavernFrameCsp, createTavernDocumentId } from '../../core/tavern/tavernDocumentBridge';
import { useTavernDocumentBridge } from './useTavernDocumentBridge';
import { hydrateVariablesForSandbox, type TavernVariableMap } from '../../core/tavern/tavernVariables';
import { useOverlayBack } from './useOverlayBack';

export interface TavernSandboxContextSnapshot {
  cardId?: string;
  branchId?: string;
  charName: string;
  userName: string;
  messageId: string;
  messageIndex: number;
  messages: Array<{ id: string; message_id?: number; role: string; content: string }>;
  variables: TavernVariableMap;
  /** 可选只读世界书条目快照（供前端卡 TavernHelper.getLorebookEntries 查询） */
  lorebookEntries?: Array<{
    uid: number;
    name: string;
    bookName: string;
    keywords: string[];
    content: string;
    enabled: boolean;
    constant?: boolean;
  }>;
}

export interface TavernSandboxFrameProps {
  html: string;
  context: TavernSandboxContextSnapshot;
  onTriggerSlash?: (command: string) => void;
  onSetInputText?: (text: string) => void;
  onUpdateVariables?: (patch: Record<string, unknown>, replace?: boolean) => void;
  onSetChatMessages?: (updates: Array<{ message_id?: number; id?: string; message: string }>) => void;
  onCreateChatMessages?: (items: Array<{ role?: 'user' | 'assistant' | 'system'; message: string }>) => void;
  onDeleteChatMessages?: (targets: Array<number | string>) => void;
  onInjectPrompt?: (payload: {
    id: string;
    text: string;
    position?: 'before' | 'after' | 'in_chat' | 'none';
    depth?: number;
    role?: 'system' | 'user' | 'assistant';
    ephemeral?: boolean;
    scan?: boolean;
  }) => void;
  allowWrites?: boolean;
  onRequestAllowWrites?: () => void;
  maxHeight?: number;
  forbidExternalMedia?: boolean;
}

// 仅在内存内为同会话多沙盒 iframe 共享卡片 UI 偏好（例如暗黑主题切换键 cangxuan_unified_theme），绝不读写宿主 localStorage 或密钥
type StorageListener = (key: string, value: string | null) => void;
const sandboxSessions = new Map<string, { values: Map<string, string>; subscribers: Set<StorageListener> }>();
const getSandboxSession = (key: string) => {
  let session = sandboxSessions.get(key);
  if (!session) {
    session = { values: new Map(), subscribers: new Set() };
    sandboxSessions.set(key, session);
    if (sandboxSessions.size > 64) {
      const expired = [...sandboxSessions].find(([id, item]) => id !== key && item.subscribers.size === 0);
      if (expired) sandboxSessions.delete(expired[0]);
    }
  }
  return session;
};

const setSandboxMemoryStorageItem = (scope: string, key: string, value: string | null) => {
  const { values, subscribers } = getSandboxSession(scope);
  const safeKey = String(key || '').slice(0, 120);
  if (!safeKey || FORBIDDEN_SANDBOX_KEYS.has(safeKey)) return;
  const normalized = value === null ? null : value.slice(0, 4_000);
  if (normalized === null) values.delete(safeKey);
  else if (values.has(safeKey) || values.size < 64) values.set(safeKey, normalized);
  else return;
  for (const fn of subscribers) {
    try { fn(safeKey, normalized); } catch {}
  }
};

const FORBIDDEN_SANDBOX_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

const sanitizeSandboxVariablePatch = (raw: unknown): Record<string, unknown> | null => {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const clean: Record<string, unknown> = {};
  const entries = Object.entries(raw as Record<string, unknown>).slice(0, 120);
  for (const [k, v] of entries) {
    const key = String(k || '').trim().slice(0, 80);
    if (!key || FORBIDDEN_SANDBOX_KEYS.has(key)) continue;
    clean[key] = v;
  }
  return clean;
};

/**
 * 构建带严格沙盒隔离与 TavernHelper / PixelTavernPlugin / SillyTavern 桥接层的 iframe srcDoc。
 * 注意：iframe 仅开启 `sandbox="allow-scripts"`（无 `allow-same-origin`），
 * 脚本物理上无法读取主应用的 localStorage、API Key 或蓝牙硬件控制层；
 * 同时注入隔离的内存版 localStorage polyfill，防止社区状态栏/地图读取主题偏好时抛 SecurityError。
 */
export const buildTavernSandboxSrcDoc = (
  html: string,
  context: TavernSandboxContextSnapshot,
  options?: { forbidExternalMedia?: boolean; documentId?: string; storageScope?: string; displayOnly?: boolean; isDarkTheme?: boolean },
): string => {
  const hydratedVars = hydrateVariablesForSandbox(context.variables, context.userName);
  const slicedMessages = context.messages.slice(-40);
  const sliceOffset = Math.max(0, context.messages.length - slicedMessages.length);
  const normalizedMessages = slicedMessages.map((m, idx) => ({
    message_id: typeof m.message_id === 'number' && Number.isInteger(m.message_id) && m.message_id >= 0
      ? m.message_id
      : sliceOffset + idx,
    id: m.id,
    name: m.role === 'user' ? context.userName : context.charName,
    role: m.role,
    is_user: m.role === 'user',
    message: m.content.slice(0, 8_000),
    data: hydratedVars,
  }));
  const foundItem = normalizedMessages.find((m) => m.id === context.messageId);
  const resolvedAbsoluteIdx = foundItem
    ? foundItem.message_id
    : (typeof context.messageIndex === 'number' && Number.isInteger(context.messageIndex) && context.messageIndex >= 0
        ? context.messageIndex
        : (normalizedMessages.length > 0 ? normalizedMessages[normalizedMessages.length - 1].message_id : 0));
  const serializedCtx = JSON.stringify({
    charName: context.charName,
    userName: context.userName,
    messageId: context.messageId,
    messageIndex: resolvedAbsoluteIdx,
    messages: normalizedMessages,
    variables: hydratedVars,
    lorebookEntries: (context.lorebookEntries || []).slice(0, 200).map((e) => ({
      uid: e.uid,
      name: String(e.name || '').slice(0, 100),
      bookName: String(e.bookName || '').slice(0, 100),
      keys: (e.keywords || []).slice(0, 20),
      keywords: (e.keywords || []).slice(0, 20),
      content: String(e.content || '').slice(0, 4_000),
      enabled: e.enabled !== false,
      constant: Boolean(e.constant),
    })),
    initialStorage: options?.storageScope ? Object.fromEntries(getSandboxSession(options.storageScope).values) : {},
  })
    .replace(/</g, '\\u003c')
    .replace(/>/g, '\\u003e')
    .replace(/\u2028/g, '\\u2028')
    .replace(/\u2029/g, '\\u2029');

  const displayNonce = options?.displayOnly && /^[a-f0-9]{48}$/.test(options.documentId || '') ? options.documentId : undefined;
  const bridgeScript = `<script${displayNonce ? ' nonce="' + displayNonce + '"' : ''}>
(function(){
  var __ctx = ${serializedCtx};
  var __listeners = {};
  var __memStore = Object.assign(Object.create(null), __ctx.initialStorage || {});
  var __sessStore = Object.create(null);
  ${buildTavernDocumentTransport(options?.documentId)}
  function post(type, payload) {
    try { postToHost({ __ycyTavernSandbox: true, type: type, payload: payload }); } catch (e) {}
  }
  function makeStorage(backing, syncHost) {
    return {
      getItem: function(k) { return Object.prototype.hasOwnProperty.call(backing, String(k)) ? backing[String(k)] : null; },
      setItem: function(k, v) {
        var key = String(k).slice(0, 120), val = String(v).slice(0, 4000);
        if (!key || key === '__proto__' || key === 'constructor' || key === 'prototype') return;
        if (!Object.prototype.hasOwnProperty.call(backing, key) && Object.keys(backing).length >= 64) return;
        backing[key] = val;
        if (syncHost) post('sandboxStorageSet', { key: key, value: val });
      },
      removeItem: function(k) {
        var key = String(k).slice(0, 120);
        delete backing[key];
        if (syncHost) post('sandboxStorageSet', { key: key, value: null });
      },
      clear: function() {
        for (var k in backing) {
          delete backing[k];
          if (syncHost) post('sandboxStorageSet', { key: k, value: null });
        }
      },
      key: function(i) { return Object.keys(backing)[i] || null; },
      get length() { return Object.keys(backing).length; },
    };
  }
  try {
    Object.defineProperty(window, 'localStorage', { value: makeStorage(__memStore, true), configurable: true });
    Object.defineProperty(window, 'sessionStorage', { value: makeStorage(__sessStore, false), configurable: true });
  } catch (e) {}

  listenToHost(function(ev) {
    var d = ev && ev.data;
    if (!d || typeof d !== 'object' || d.__ycySandboxHostSync !== true) return;
    if (d.type === 'storageSync' && typeof d.key === 'string') {
      var prev = Object.prototype.hasOwnProperty.call(__memStore, d.key) ? __memStore[d.key] : null;
      if (d.value === null) delete __memStore[d.key];
      else __memStore[d.key] = String(d.value);
      try {
        var sev = new Event('storage');
        sev.key = d.key;
        sev.oldValue = prev;
        sev.newValue = d.value;
        window.dispatchEvent(sev);
      } catch (err) {}
    } else if (d.type === 'variablesSync' && d.variables && typeof d.variables === 'object') {
      __ctx.variables = Object.assign({}, d.variables);
      syncMessageData();
      emitLocal('mag_variable_update_ended', __ctx.variables);
    } else if (d.type === 'messagesSync' && Array.isArray(d.messages)) {
      __ctx.messages = d.messages.map(function(m) {
        return Object.assign({}, m, { data: __ctx.variables });
      });
      if (typeof d.messageIndex === 'number' && d.messageIndex >= 0) {
        __ctx.messageIndex = d.messageIndex;
      }
      emitLocal('chat_messages_updated', __ctx.messages);
    }
  });

  function emitLocal(name, data) {
    var list = (__listeners[name] || []).slice();
    for (var i = 0; i < list.length; i++) { try { list[i](data); } catch (e) {} }
  }
  function syncMessageData() {
    for (var i = 0; i < __ctx.messages.length; i++) {
      __ctx.messages[i].data = __ctx.variables;
    }
  }
  var helper = {
    getCurrentMessageId: function() { return __ctx.messageIndex; },
    getLastMessageId: function() { return __ctx.messages.length > 0 ? __ctx.messages[__ctx.messages.length - 1].message_id : 0; },
    getChatMessages: function(range) {
      if (typeof range === 'number') {
        if (range < 0) {
          var negIdx = __ctx.messages.length + range;
          return __ctx.messages[negIdx] ? [__ctx.messages[negIdx]] : [];
        }
        var found = __ctx.messages.filter(function(m) { return m.message_id === range; });
        return found.length > 0 ? found : [];
      }
      if (typeof range === 'string') {
        var byId = __ctx.messages.filter(function(m) { return m.id === range || String(m.message_id) === range; });
        if (byId.length > 0) return byId;
        var cur = __ctx.messages.filter(function(m) { return m.message_id === __ctx.messageIndex; });
        return cur.length > 0 ? cur : (__ctx.messages.length > 0 ? [__ctx.messages[__ctx.messages.length - 1]] : []);
      }
      return __ctx.messages.slice();
    },
    getVariables: function() { return Object.assign({}, __ctx.variables); },
    getAllVariables: function() { return Object.assign({}, __ctx.variables); },
    replaceVariables: function(nextVars) {
      if (nextVars && typeof nextVars === 'object') {
        __ctx.variables = Object.assign({}, nextVars);
        syncMessageData();
        post('replaceVariables', __ctx.variables);
        emitLocal('mag_variable_update_ended', __ctx.variables);
      }
      return __ctx.variables;
    },
    insertOrAssignVariables: function(patch) {
      if (patch && typeof patch === 'object') {
        __ctx.variables = Object.assign({}, __ctx.variables, patch);
        syncMessageData();
        post('updateVariables', patch);
        emitLocal('mag_variable_update_ended', __ctx.variables);
      }
      return __ctx.variables;
    },
    triggerSlash: function(cmd) {
      if (typeof cmd === 'string' && cmd.trim()) post('triggerSlash', cmd.trim().slice(0, 4000));
    },
    setInputText: function(text) {
      if (typeof text === 'string' && text.trim()) post('setInputText', text.trim().slice(0, 4000));
    },
    setChatMessages: function(updates) {
      if (!Array.isArray(updates) || updates.length === 0) return Promise.resolve();
      var safe = updates.slice(0, 10).map(function(u) {
        if (!u || typeof u !== 'object') return null;
        var msg = typeof u.message === 'string' ? u.message : (typeof u.content === 'string' ? u.content : null);
        if (msg === null) return null;
        return {
          message_id: typeof u.message_id === 'number' ? u.message_id : undefined,
          id: typeof u.id === 'string' ? u.id : undefined,
          message: msg.slice(0, 40000),
        };
      }).filter(Boolean);
      if (safe.length > 0) post('setChatMessages', safe);
      return Promise.resolve();
    },
    createChatMessages: function(items) {
      if (!Array.isArray(items) || items.length === 0) return Promise.resolve();
      var safe = items.slice(0, 5).map(function(it) {
        if (!it || typeof it !== 'object') return null;
        var msg = typeof it.message === 'string' ? it.message : (typeof it.content === 'string' ? it.content : '');
        if (!msg.trim()) return null;
        var role = it.role === 'user' || it.role === 'system' ? it.role : 'assistant';
        return { role: role, message: msg.slice(0, 40000) };
      }).filter(Boolean);
      if (safe.length > 0) post('createChatMessages', safe);
      return Promise.resolve();
    },
    deleteChatMessages: function(ids) {
      if (!Array.isArray(ids) || ids.length === 0) return Promise.resolve();
      var safe = ids.slice(0, 20).filter(function(x) { return typeof x === 'number' || typeof x === 'string'; });
      if (safe.length > 0) post('deleteChatMessages', safe);
      return Promise.resolve();
    },
    getLorebookEntries: function(bookName) {
      var list = Array.isArray(__ctx.lorebookEntries) ? __ctx.lorebookEntries : [];
      if (typeof bookName === 'string' && bookName.trim()) {
        var target = bookName.trim().toLowerCase();
        return Promise.resolve(list.filter(function(e) { return String(e.bookName || '').toLowerCase() === target; }));
      }
      return Promise.resolve(list.slice());
    },
    injectPrompt: function(opts) {
      if (!opts || typeof opts !== 'object') return;
      var text = typeof opts.text === 'string' ? opts.text : (typeof opts.content === 'string' ? opts.content : '');
      post('injectPrompt', {
        id: String(opts.id || 'sandbox_inj').slice(0, 64),
        text: text.slice(0, 8000),
        position: opts.position || 'in_chat',
        depth: typeof opts.depth === 'number' ? opts.depth : 0,
        role: opts.role || 'system',
        ephemeral: Boolean(opts.ephemeral),
        scan: Boolean(opts.scan),
      });
    },
    removeInjectPrompt: function(id) {
      post('injectPrompt', { id: String(id || '').slice(0, 64), text: '', position: 'none' });
    },
    eventOn: function(name, fn) {
      if (typeof name === 'string' && typeof fn === 'function') {
        __listeners[name] = __listeners[name] || [];
        __listeners[name].push(fn);
      }
    },
    eventOnce: function(name, fn) {
      if (typeof name === 'string' && typeof fn === 'function') {
        var wrapped = function(data) {
          helper.eventRemoveListener(name, wrapped);
          fn(data);
        };
        helper.eventOn(name, wrapped);
      }
    },
    eventRemoveListener: function(name, fn) {
      if (!__listeners[name]) return;
      __listeners[name] = __listeners[name].filter(function(item) { return item !== fn; });
    },
    eventOff: function(name, fn) { helper.eventRemoveListener(name, fn); },
    eventEmit: emitLocal,
  };
  window.TavernHelper = helper;
  window.PixelTavernPlugin = helper;
  window.getCurrentMessageId = helper.getCurrentMessageId;
  window.getLastMessageId = helper.getLastMessageId;
  window.getChatMessages = helper.getChatMessages;
  window.setChatMessages = helper.setChatMessages;
  window.createChatMessages = helper.createChatMessages;
  window.deleteChatMessages = helper.deleteChatMessages;
  window.getLorebookEntries = helper.getLorebookEntries;
  window.injectPrompt = helper.injectPrompt;
  window.removeInjectPrompt = helper.removeInjectPrompt;
  window.getVariables = helper.getVariables;
  window.getAllVariables = helper.getAllVariables;
  window.replaceVariables = helper.replaceVariables;
  window.insertOrAssignVariables = helper.insertOrAssignVariables;
  window.triggerSlash = helper.triggerSlash;
  window.setInputText = helper.setInputText;
  window.eventOn = helper.eventOn;
  window.eventOnce = helper.eventOnce;
  window.eventOff = helper.eventOff;
  window.eventRemoveListener = helper.eventRemoveListener;
  window.eventEmit = helper.eventEmit;
  window.toastr = {
    info: function() {},
    success: function() {},
    warning: function() {},
    error: function() {},
  };
  window.SillyTavern = {
    getContext: function() {
      return {
        name1: __ctx.userName,
        name2: __ctx.charName,
        chat: __ctx.messages,
        chatMetadata: { variables: __ctx.variables },
        eventSource: { on: helper.eventOn, off: helper.eventRemoveListener, removeListener: helper.eventRemoveListener, emit: emitLocal },
        setExtensionPrompt: function(key, value, position, depth, scan, role) {
          var pos = position === 0 || position === 'in_prompt' ? 'after' : (position === 2 || position === 'before' ? 'before' : 'in_chat');
          var r = role === 1 || role === 'user' ? 'user' : (role === 2 || role === 'assistant' ? 'assistant' : 'system');
          helper.injectPrompt({ id: String(key || 'ext'), text: String(value || ''), position: pos, depth: Number(depth) || 0, role: r, scan: Boolean(scan), ephemeral: false });
        },
        substituteParams: function(s) {
          return String(s || '')
            .replace(/\\{\\{char\\}\\}/gi, function() { return __ctx.charName; })
            .replace(/\\{\\{user\\}\\}/gi, function() { return __ctx.userName; });
        },
      };
    },
  };

  var __lastReportedHeight = 0;
  function reportHeight() {
    if (!document.body) return;
    var rectH = Math.ceil(document.body.getBoundingClientRect().height || 0);
    var offsetH = document.body.offsetHeight || 0;
    var contentBottom = 0;
    var children = document.body.children;
    for (var ci = 0; ci < children.length; ci++) {
      var child = children[ci];
      if (!child || child.tagName === 'SCRIPT' || child.tagName === 'STYLE') continue;
      var cr = child.getBoundingClientRect();
      if (cr.height > 0) contentBottom = Math.max(contentBottom, Math.ceil(cr.bottom));
    }
    var baseH = Math.max(rectH, offsetH);
    if (window.innerHeight > 0 && baseH >= window.innerHeight - 1 && contentBottom > 0 && contentBottom < baseH) {
      baseH = contentBottom;
    }
    var h = Math.min(2600, Math.max(36, baseH + 2));
    if (h > 0 && Math.abs(h - __lastReportedHeight) >= 2) {
      __lastReportedHeight = h;
      post('resize', h);
    }
  }
  document.addEventListener('click', function(ev) {
    var target = ev.target && ev.target.closest ? ev.target.closest('[data-input],[data-choice],[data-option]') : null;
    if (target) {
      var val = target.getAttribute('data-input') || target.getAttribute('data-choice') || target.getAttribute('data-option');
      if (val && val.trim()) helper.setInputText(val.trim());
    }
    setTimeout(reportHeight, 60);
    setTimeout(reportHeight, 320);
  }, true);
  window.addEventListener('load', function() {
    emitLocal('mag_variable_update_ended', __ctx.variables);
    reportHeight();
    setTimeout(reportHeight, 180);
    setTimeout(reportHeight, 520);
    if (typeof ResizeObserver !== 'undefined' && document.body) {
      try { new ResizeObserver(reportHeight).observe(document.body); } catch (e) {}
    }
  });
})();
</script>`;

  const cspMeta = `<meta http-equiv="Content-Security-Policy" content="${buildTavernFrameCsp(!options?.forbidExternalMedia, displayNonce)}" />`;
  const trimmedHtml = String(html || '').trim();
  const isFullHtmlDoc = /^(?:<!doctype\s+html\b|<\s*html\b)/i.test(trimmedHtml);
  if (isFullHtmlDoc) {
    const injectStyle = '<style>html,body{margin:0;padding:0;height:auto !important;min-height:0 !important;background:transparent;overflow-x:hidden;touch-action:pan-y !important;overscroll-behavior:auto;}</style>';
    const headLead = cspMeta ? `${cspMeta}\n${bridgeScript}` : bridgeScript;
    // 跳过前导空白、DOCTYPE 与 HTML 注释，避免 `<!-- <head> -->` 或早于 <head> 的 <script> 绕过 CSP/桥接注入
    const leadingPreludeRe = /^(?:\s|<!doctype[^>]*>|<!--[\s\S]*?-->)*/i;
    const prelude = '<!DOCTYPE html>';
    const afterPrelude = trimmedHtml.replace(leadingPreludeRe, '');
    const htmlOpenMatch = afterPrelude.match(/^<html(?:\s+[a-z_:][\w:.-]*(?:\s*=\s*(?:"[^"]*"|'[^']*'|[^\s<>"'=]+))?)*\s*>/i);
    if (htmlOpenMatch) {
      const afterHtml = afterPrelude.slice(htmlOpenMatch[0].length);
      const htmlCommentPad = (afterHtml.match(/^(?:\s|<!--[\s\S]*?-->)*/) || [''])[0];
      const afterHtmlPad = afterHtml.slice(htmlCommentPad.length);
      const headOpenMatch = afterHtmlPad.match(/^<head\s*>/i);
      if (headOpenMatch) {
        const headBody = afterHtmlPad.slice(headOpenMatch[0].length);
        const withStyle = /<\/head>/i.test(headBody)
          ? headBody.replace(/<\/head>/i, (closeHead) => `${injectStyle}\n${closeHead}`)
          : `${injectStyle}\n${headBody}`;
        return `${prelude}${htmlOpenMatch[0]}${htmlCommentPad}${headOpenMatch[0]}\n${headLead}\n${withStyle}`;
      }
      return `${prelude}${htmlOpenMatch[0]}\n<head>${headLead}\n${injectStyle}</head>\n${afterHtml}`;
    }
    const directHeadMatch = afterPrelude.match(/^<head\s*>/i);
    if (directHeadMatch) {
      const headBody = afterPrelude.slice(directHeadMatch[0].length);
      const withStyle = /<\/head>/i.test(headBody)
        ? headBody.replace(/<\/head>/i, (closeHead) => `${injectStyle}\n${closeHead}`)
        : `${injectStyle}\n${headBody}`;
      return `${prelude}${directHeadMatch[0]}\n${headLead}\n${withStyle}`;
    }
    return `${prelude}<head>${headLead}\n${injectStyle}</head>\n${afterPrelude}`;
  }

  const snippetTextColor = options?.isDarkTheme ? '#e2e8f0' : '#1e293b';
  return `<!DOCTYPE html>
<html lang="zh-CN">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width,initial-scale=1" />
${cspMeta}
<style>
  html, body { margin: 0; padding: 0; height: auto; min-height: 0; background: transparent; color: ${snippetTextColor}; font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; font-size: 13px; line-height: 1.55; overflow-x: hidden; word-break: break-word; touch-action: pan-y !important; overscroll-behavior: auto; }
  img { max-width: 100%; height: auto; }
  table { border-collapse: collapse; width: 100%; }
  th, td { border: 1px solid rgba(148,163,184,0.35); padding: 4px 8px; text-align: left; }
</style>
${bridgeScript}
</head>
<body>${trimmedHtml}</body>
</html>`;
};

export const TavernSandboxFrame: React.FC<TavernSandboxFrameProps> = React.memo(({
  html,
  context,
  onTriggerSlash,
  onSetInputText,
  onUpdateVariables,
  onSetChatMessages,
  onCreateChatMessages,
  onDeleteChatMessages,
  onInjectPrompt,
  maxHeight = 820,
  forbidExternalMedia = false,
  allowWrites = false,
  onRequestAllowWrites,
}) => {
  const iframeRef = useRef<HTMLIFrameElement | null>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const [height, setHeight] = useState(140);
  const [inViewportWindow, setInViewportWindow] = useState(true);
  const [collapsed, setCollapsed] = useState(false);
  const [fullscreenOpen, setFullscreenOpen] = useState(false);
  const [isDarkTheme, setIsDarkTheme] = useState(() => (
    typeof document !== 'undefined' && document.documentElement.dataset.theme === 'neon'
  ));
  useEffect(() => {
    if (typeof document === 'undefined' || typeof MutationObserver === 'undefined') return;
    const syncTheme = () => setIsDarkTheme(document.documentElement.dataset.theme === 'neon');
    syncTheme();
    const obs = new MutationObserver(syncTheme);
    obs.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
    return () => obs.disconnect();
  }, []);
  const [portalRenderer, setPortalRenderer] = useState<((node: React.ReactNode, container: Element) => React.ReactPortal) | null>(null);
  const [blockedWriteAttempt, setBlockedWriteAttempt] = useState(false);
  useEffect(() => {
    if (allowWrites) setBlockedWriteAttempt(false);
  }, [allowWrites]);
  useEffect(() => {
    if (!fullscreenOpen || portalRenderer) return;
    let active = true;
    void import('react-dom').then((mod) => {
      if (active && typeof mod.createPortal === 'function') {
        setPortalRenderer(() => mod.createPortal);
      }
    }).catch(() => {});
    return () => { active = false; };
  }, [fullscreenOpen, portalRenderer]);
  useOverlayBack(() => setFullscreenOpen(false), fullscreenOpen);
  useEffect(() => {
    if (!fullscreenOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setFullscreenOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [fullscreenOpen]);
  const latestContextRef = useRef(context);
  latestContextRef.current = context;
  const selfUpdatedVarsRef = useRef(false);
  const selfUpdateTimerRef = useRef<number | null>(null);

  const scope = JSON.stringify([context.cardId || '', context.branchId || 'main']);
  const isActiveFrame = (inViewportWindow && !collapsed) || fullscreenOpen;
  // Wave 53/58: 将 fullscreenOpen、collapsed 与 isDarkTheme 纳入 documentId 依赖，收起再展开或切换全屏/主题时重建独立桥接并释放离线 srcDoc 内存
  const documentId = useMemo(createTavernDocumentId,
    [inViewportWindow, collapsed, fullscreenOpen, html, context.messageId, scope, allowWrites, forbidExternalMedia, isDarkTheme]);
  const hostReceiver = useRef<(data: unknown) => void>(() => {});
  const bridge = useTavernDocumentBridge(iframeRef, documentId, (data) => hostReceiver.current(data), () => {
    if (!allowWrites) return;
    const latest = latestContextRef.current;
    bridge.post({ __ycySandboxHostSync: true, type: 'variablesSync',
      variables: hydrateVariablesForSandbox(latest.variables, latest.userName) });
  });
  // Unprivileged documents only see their own display data.
  const srcDoc = useMemo(() => {
    if (!isActiveFrame) return '';
    const ctx = latestContextRef.current;
    const snapshot = allowWrites ? ctx : {
      ...ctx, variables: {}, messages: ctx.messages.filter((message) => message.id === ctx.messageId), lorebookEntries: [],
    };
    return buildTavernSandboxSrcDoc(html, snapshot, {
      forbidExternalMedia, documentId, isDarkTheme, ...(allowWrites ? { storageScope: scope } : { displayOnly: true }),
    });
  }, [isActiveFrame, html, documentId, allowWrites, forbidExternalMedia, scope, isDarkTheme]);

  const varsSignature = useMemo(() => JSON.stringify(context.variables || {}), [context.variables]);
  const prevVarsSigRef = useRef(varsSignature);
  useEffect(() => {
    if (prevVarsSigRef.current === varsSignature) return;
    prevVarsSigRef.current = varsSignature;
    if (selfUpdatedVarsRef.current) {
      selfUpdatedVarsRef.current = false;
      return;
    }
    try {
      if (!allowWrites) return;
      const hydrated = hydrateVariablesForSandbox(context.variables, context.userName);
      bridge.post({ __ycySandboxHostSync: true, type: 'variablesSync', variables: hydrated });
    } catch {}
  }, [varsSignature, context.variables, context.userName, allowWrites, bridge.post]);

  const messagesSignature = useMemo(() => {
    if (!allowWrites || !isActiveFrame) return '';
    const sliced = context.messages.slice(-40);
    return sliced.map((m) => {
      let hash = 2166136261;
      for (let i = 0; i < m.content.length; i += 1) {
        hash ^= m.content.charCodeAt(i);
        hash = Math.imul(hash, 16777619);
      }
      return `${m.id}:${m.message_id ?? ''}:${m.content.length}:${(hash >>> 0).toString(36)}`;
    }).join('|');
  }, [context.messages, allowWrites, isActiveFrame]);
  const prevMessagesSigRef = useRef(messagesSignature);
  useEffect(() => {
    if (prevMessagesSigRef.current === messagesSignature) return;
    prevMessagesSigRef.current = messagesSignature;
    if (!allowWrites) return;
    try {
      const sliced = context.messages.slice(-40);
      const offset = Math.max(0, context.messages.length - sliced.length);
      const payloadMessages = sliced.map((m, idx) => ({
        message_id: typeof m.message_id === 'number' && Number.isInteger(m.message_id) && m.message_id >= 0
          ? m.message_id
          : offset + idx,
        id: m.id,
        name: m.role === 'user' ? context.userName : context.charName,
        role: m.role,
        is_user: m.role === 'user',
        message: m.content.slice(0, 8_000),
      }));
      const found = payloadMessages.find((m) => m.id === context.messageId);
      const nextMsgIdx = found ? found.message_id : context.messageIndex;
      bridge.post({ __ycySandboxHostSync: true, type: 'messagesSync', messages: payloadMessages, messageIndex: nextMsgIdx });
    } catch {}
  }, [messagesSignature, context.messages, context.charName, context.userName, context.messageId, context.messageIndex, allowWrites, bridge.post]);

  useEffect(() => {
    const onStorageSync = (key: string, value: string | null) => {
      bridge.post({ __ycySandboxHostSync: true, type: 'storageSync', key, value });
    };
    const session = allowWrites && isActiveFrame ? getSandboxSession(scope) : null;
    session?.subscribers.add(onStorageSync);

    const handleMessage = (raw: unknown) => {
      if (!raw || typeof raw !== 'object') return;
      const data = raw as { __ycyTavernSandbox?: boolean; type?: string; payload?: unknown };
      if (data.__ycyTavernSandbox !== true) return;
      if (data.type !== 'resize' && !allowWrites) return void setBlockedWriteAttempt(true);
      if (data.type === 'resize' && typeof data.payload === 'number' && Number.isFinite(data.payload)) {
        const clamped = Math.min(maxHeight, Math.max(40, Math.ceil(data.payload)));
        setHeight((prev) => (Math.abs(prev - clamped) >= 2 ? clamped : prev));
      } else if (data.type === 'triggerSlash' && typeof data.payload === 'string') {
        const cmd = data.payload.trim().slice(0, 4_000);
        if (cmd) onTriggerSlash?.(cmd);
      } else if (data.type === 'setInputText' && typeof data.payload === 'string') {
        const txt = data.payload.trim().slice(0, 4_000);
        if (txt) onSetInputText?.(txt);
      } else if (data.type === 'sandboxStorageSet' && data.payload && typeof data.payload === 'object') {
        const p = data.payload as { key?: unknown; value?: unknown };
        if (typeof p.key === 'string') {
          setSandboxMemoryStorageItem(scope, p.key, p.value === null ? null : String(p.value));
        }
      } else if (data.type === 'updateVariables') {
        const cleanPatch = sanitizeSandboxVariablePatch(data.payload);
        if (cleanPatch && Object.keys(cleanPatch).length > 0 && onUpdateVariables) {
          selfUpdatedVarsRef.current = true;
          if (selfUpdateTimerRef.current !== null) window.clearTimeout(selfUpdateTimerRef.current);
          onUpdateVariables(cleanPatch, false);
          selfUpdateTimerRef.current = window.setTimeout(() => {
            selfUpdateTimerRef.current = null;
            selfUpdatedVarsRef.current = false;
          }, 120);
        }
      } else if (data.type === 'replaceVariables') {
        const cleanPatch = sanitizeSandboxVariablePatch(data.payload);
        if (cleanPatch && onUpdateVariables) {
          selfUpdatedVarsRef.current = true;
          if (selfUpdateTimerRef.current !== null) window.clearTimeout(selfUpdateTimerRef.current);
          onUpdateVariables(cleanPatch, true);
          selfUpdateTimerRef.current = window.setTimeout(() => {
            selfUpdateTimerRef.current = null;
            selfUpdatedVarsRef.current = false;
          }, 120);
        }
      } else if (data.type === 'setChatMessages' && Array.isArray(data.payload)) {
        const safeUpdates = data.payload
          .slice(0, 10)
          .map((u: unknown) => {
            if (!u || typeof u !== 'object' || Array.isArray(u)) return null;
            const rec = u as Record<string, unknown>;
            const msg = typeof rec.message === 'string' ? rec.message : (typeof rec.content === 'string' ? rec.content : null);
            if (msg === null) return null;
            const msgId = typeof rec.message_id === 'number' && Number.isInteger(rec.message_id) && rec.message_id >= 0
              ? rec.message_id
              : undefined;
            const idStr = typeof rec.id === 'string' && rec.id.trim() ? rec.id.trim().slice(0, 160) : undefined;
            if (msgId === undefined && !idStr) return null;
            return { message_id: msgId, id: idStr, message: msg.slice(0, 40_000) };
          })
          .filter((item: { message_id: number | undefined; id: string | undefined; message: string } | null): item is { message_id: number | undefined; id: string | undefined; message: string } => Boolean(item));
        if (safeUpdates.length > 0) onSetChatMessages?.(safeUpdates);
      } else if (data.type === 'createChatMessages' && Array.isArray(data.payload)) {
        const safeItems = data.payload
          .slice(0, 5)
          .map((it: unknown) => {
            if (!it || typeof it !== 'object' || Array.isArray(it)) return null;
            const rec = it as Record<string, unknown>;
            const msg = typeof rec.message === 'string' ? rec.message : (typeof rec.content === 'string' ? rec.content : '');
            if (!msg.trim()) return null;
            const role: 'user' | 'assistant' | 'system' = rec.role === 'user' || rec.role === 'system' ? rec.role : 'assistant';
            return { role, message: msg.slice(0, 40_000) };
          })
          .filter((item: { role: 'user' | 'assistant' | 'system'; message: string } | null): item is { role: 'user' | 'assistant' | 'system'; message: string } => Boolean(item));
        if (safeItems.length > 0) onCreateChatMessages?.(safeItems);
      } else if (data.type === 'deleteChatMessages' && Array.isArray(data.payload)) {
        const safeTargets = data.payload
          .slice(0, 20)
          .filter((x: unknown): x is number | string => (
            (typeof x === 'number' && Number.isInteger(x) && x >= 0)
            || (typeof x === 'string' && x.trim().length > 0 && x.length <= 160)
          ));
        if (safeTargets.length > 0) onDeleteChatMessages?.(safeTargets);
      } else if (data.type === 'injectPrompt' && data.payload && typeof data.payload === 'object' && !Array.isArray(data.payload)) {
        const p = data.payload as Record<string, unknown>;
        if (typeof p.id === 'string' && p.id.trim()) {
          const rawDepth = typeof p.depth === 'number' && Number.isFinite(p.depth) ? Math.min(20, Math.max(0, Math.round(p.depth))) : 0;
          onInjectPrompt?.({
            id: p.id.trim().slice(0, 64),
            text: typeof p.text === 'string' ? p.text.slice(0, 8_000) : '',
            position: p.position === 'before' || p.position === 'after' || p.position === 'none' ? p.position : 'in_chat',
            depth: rawDepth,
            role: p.role === 'user' || p.role === 'assistant' ? p.role : 'system',
            ephemeral: p.ephemeral === true,
            scan: p.scan === true,
          });
        }
      }
    };
    hostReceiver.current = handleMessage;
    return () => {
      if (selfUpdateTimerRef.current !== null) {
        window.clearTimeout(selfUpdateTimerRef.current);
        selfUpdateTimerRef.current = null;
      }
      session?.subscribers.delete(onStorageSync);
      if (hostReceiver.current === handleMessage) hostReceiver.current = () => {};
    };
  }, [maxHeight, onTriggerSlash, onSetInputText, onUpdateVariables, onSetChatMessages, onCreateChatMessages, onDeleteChatMessages, onInjectPrompt, allowWrites, scope, isActiveFrame, bridge.post]);

  useEffect(() => {
    const el = containerRef.current;
    if (!el || typeof IntersectionObserver === 'undefined') return;
    const scrollRoot = el.closest('.tavern-scroll-canvas');
    const observer = new IntersectionObserver(
      (entries) => {
        const entry = entries[0];
        if (!entry) return;
        // Wave 55: 聊天页保活隐藏（display: none）时容器 offsetParent 为 null，忽略误报离屏以保留沙盒 iframe 状态
        if (!entry.isIntersecting && el.offsetParent === null) return;
        setInViewportWindow(entry.isIntersecting);
      },
      { root: scrollRoot ?? null, rootMargin: '700px 0px' },
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  return (
    <div ref={containerRef} style={{ width: '100%' }} className="space-y-1">
      <div className="flex items-center justify-between gap-1.5 rounded-lg border border-slate-200/70 bg-slate-50/80 px-2 py-0.5 text-[9px] text-slate-500">
        <span className="truncate font-bold">
          {allowWrites ? '⚡ 互动沙盒已授权' : '🔒 沙盒只读预览'}
        </span>
        <div className="flex shrink-0 items-center gap-1">
          {!allowWrites && onRequestAllowWrites && (
            <button
              type="button"
              onClick={onRequestAllowWrites}
              className="rounded-md border border-amber-200 bg-amber-50 px-1.5 py-0.5 font-bold text-amber-800 hover:bg-amber-100"
            >
              授权写入
            </button>
          )}
          <button
            type="button"
            onClick={() => setFullscreenOpen(true)}
            className="rounded-md border border-slate-200 bg-white px-1.5 py-0.5 font-bold text-slate-600 hover:bg-slate-100"
            title="全屏查看互动沙盒"
          >
            全屏
          </button>
          <button
            type="button"
            onClick={() => setCollapsed((v) => !v)}
            className="rounded-md border border-slate-200 bg-white px-1.5 py-0.5 font-bold text-slate-600 hover:bg-slate-100"
          >
            {collapsed ? '展开' : '折叠'}
          </button>
        </div>
      </div>

      {blockedWriteAttempt && !allowWrites && (
        <div
          data-testid="tavern-sandbox-readonly-banner"
          className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-300 bg-amber-50/95 px-2.5 py-1.5 text-[10px] text-amber-900 shadow-2xs"
        >
          <span className="font-bold">🔒 互动卡片尝试写入变量或触发指令，当前为只读模式</span>
          <div className="flex items-center gap-1.5">
            {onRequestAllowWrites && (
              <button
                type="button"
                onClick={onRequestAllowWrites}
                className="rounded-lg bg-amber-500 px-2 py-0.5 text-[9.5px] font-black text-white shadow-2xs hover:bg-amber-600"
              >
                一键授权本角色写入
              </button>
            )}
            <button
              type="button"
              onClick={() => setBlockedWriteAttempt(false)}
              className="rounded-md px-1 text-amber-700 hover:bg-amber-100"
              aria-label="关闭只读提示"
            >
              ✕
            </button>
          </div>
        </div>
      )}

      {collapsed ? (
        <button
          type="button"
          onClick={() => setCollapsed(false)}
          className="flex w-full items-center justify-between rounded-xl border border-dashed border-slate-200 bg-slate-50/60 px-3 py-2 text-[10px] font-bold text-slate-500 hover:bg-slate-100/70"
        >
          <span>🧩 已折叠互动沙盒卡片</span>
          <span className="text-pink-600">点击展开</span>
        </button>
      ) : fullscreenOpen ? (
        <div
          style={{ width: '100%', height: `${Math.min(height, 140)}px` }}
          className="flex items-center justify-center rounded-xl border border-dashed border-pink-200/80 bg-pink-50/40 text-[10px] font-bold text-pink-600"
        >
          🧩 互动沙盒正在全屏模式中运行
        </div>
      ) : inViewportWindow ? (
        <iframe
          key={documentId}
          ref={iframeRef}
          title="酒馆美化沙盒卡片"
          sandbox="allow-scripts"
          srcDoc={srcDoc}
          onLoad={bridge.onLoad}
          style={{ width: '100%', height: `${height}px`, border: 'none', background: 'transparent', display: 'block' }}
          className="rounded-xl"
        />
      ) : (
        <div
          style={{ width: '100%', height: `${height}px` }}
          className="flex items-center justify-center rounded-xl border border-dashed border-slate-200/80 bg-slate-50/40 text-[10px] font-bold text-slate-400"
        >
          沙盒卡片离屏休眠中（滚回视口自动恢复）
        </div>
      )}

      {fullscreenOpen && typeof document !== 'undefined' && portalRenderer && portalRenderer(
        <div
          data-testid="tavern-sandbox-fullscreen-modal"
          className="fixed inset-0 z-[130] flex items-center justify-center bg-slate-950/75 p-2 sm:p-4 backdrop-blur-xs"
          onClick={() => setFullscreenOpen(false)}
        >
          <div
            className="flex h-[88vh] w-full max-w-4xl flex-col overflow-hidden rounded-2xl border border-white/15 bg-white shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-slate-200 bg-slate-50 px-3.5 py-2">
              <span className="text-xs font-black text-slate-800">
                🧩 互动沙盒全屏预览 {allowWrites ? '· 已授权写入' : '· 只读模式'}
              </span>
              <div className="flex items-center gap-2">
                {!allowWrites && onRequestAllowWrites && (
                  <button
                    type="button"
                    onClick={onRequestAllowWrites}
                    className="rounded-lg bg-amber-500 px-2.5 py-1 text-[10px] font-black text-white hover:bg-amber-600"
                  >
                    一键授权写入
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setFullscreenOpen(false)}
                  className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-[10px] font-bold text-slate-600 hover:bg-slate-100"
                >
                  关闭
                </button>
              </div>
            </div>
            <iframe
              key={`${documentId}_fs`}
              ref={iframeRef}
              onLoad={bridge.onLoad}
              title="酒馆美化沙盒全屏预览"
              sandbox="allow-scripts"
              srcDoc={srcDoc}
              style={{ width: '100%', flex: 1, border: 'none', background: 'transparent' }}
            />
          </div>
        </div>,
        document.body,
      )}
    </div>
  );
});
