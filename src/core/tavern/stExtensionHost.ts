import { buildTavernDocumentTransport, buildTavernFrameCsp } from './tavernDocumentBridge';
import { parseZipEntries } from './zipAndPngUtils';
import type { TavernVariableMap } from './tavernVariables';
import { readLargeTavernValue, writeLargeTavernValue } from './tavernLargeStorage';
import { isTavernExtensionSubsystemPaused } from './tavernExtensionMaster';

export const ST_EXTENSION_STORAGE_KEY = 'ycy_tavern_st_extensions_v1';
export const TAVERN_ST_EXTENSIONS_CHANGED_EVENT = 'ycy:tavern-st-extensions-changed';
export const MAX_ST_EXTENSIONS = 12;
export const MAX_ST_EXTENSION_CODE_BYTES = 1_500_000;

export interface InstalledStExtension {
  id: string;
  name: string;
  displayName: string;
  version: string;
  author: string;
  description: string;
  enabled: boolean;
  entryJs: string;
  styleCss: string;
  settings: Record<string, unknown>;
  installedAt: number;
}

export interface StExtensionInjectedPrompt {
  extensionId: string;
  key: string;
  content: string;
  position: 'in_prompt' | 'in_chat';
  depth: number;
  role: 'system' | 'user' | 'assistant';
}

export interface StExtensionRuntimeContext {
  charName: string;
  userName: string;
  characterId: string;
  messages: Array<{ id: string; role: string; content: string }>;
  variables: TavernVariableMap;
}

const runtimePromptRegistry = new Map<string, StExtensionInjectedPrompt & { sessionKey: string; documentId: string }>();

export const setStExtensionInjectedPrompt = (prompt: StExtensionInjectedPrompt, sessionKey = '', documentId = '') => {
  const compositeKey = JSON.stringify([sessionKey, documentId, prompt.extensionId, prompt.key]);
  if (!prompt.content.trim()) {
    runtimePromptRegistry.delete(compositeKey);
    return;
  }
  if (!runtimePromptRegistry.has(compositeKey)
    && [...runtimePromptRegistry.values()].filter((item) => item.documentId === documentId && item.sessionKey === sessionKey && item.extensionId === prompt.extensionId).length >= 32) return;
  runtimePromptRegistry.set(compositeKey, {
    ...prompt, sessionKey, documentId,
    content: prompt.content.slice(0, 12_000),
    depth: Math.min(20, Math.max(0, Math.round(prompt.depth))),
  });
};

export const clearStExtensionPromptsFor = (extensionId: string, sessionKey?: string, documentId?: string) => {
  for (const [key, item] of runtimePromptRegistry) {
    if (item.extensionId === extensionId && (sessionKey === undefined || item.sessionKey === sessionKey)
      && (documentId === undefined || item.documentId === documentId)) runtimePromptRegistry.delete(key);
  }
};

export const getActiveStExtensionPrompts = (enabledIds?: Set<string>, sessionKey = ''): StExtensionInjectedPrompt[] => {
  if (isTavernExtensionSubsystemPaused('plugins')) return [];
  const out: StExtensionInjectedPrompt[] = [];
  for (const item of runtimePromptRegistry.values()) {
    if (item.sessionKey !== sessionKey || (enabledIds && !enabledIds.has(item.extensionId))) continue;
    out.push(item);
  }
  return out;
};

const safeId = (value: unknown, fallback: string): string => {
  const raw = typeof value === 'string' ? value.trim().replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 80) : '';
  return raw || fallback;
};

export const normalizeInstalledStExtension = (value: unknown, index = 0): InstalledStExtension | null => {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const raw = value as Record<string, unknown>;
  const entryJs = typeof raw.entryJs === 'string' ? raw.entryJs.slice(0, MAX_ST_EXTENSION_CODE_BYTES) : '';
  if (!entryJs.trim()) return null;
  const displayName = typeof raw.displayName === 'string' && raw.displayName.trim()
    ? raw.displayName.trim().slice(0, 80)
    : (typeof raw.name === 'string' && raw.name.trim() ? raw.name.trim().slice(0, 80) : `ST 插件 ${index + 1}`);
  const id = safeId(raw.id || raw.name || displayName, `st_ext_${Date.now().toString(36)}_${index}`);
  const settings = raw.settings && typeof raw.settings === 'object' && !Array.isArray(raw.settings)
    ? raw.settings as Record<string, unknown>
    : {};
  return {
    id,
    name: typeof raw.name === 'string' && raw.name.trim() ? raw.name.trim().slice(0, 80) : displayName,
    displayName,
    version: typeof raw.version === 'string' ? raw.version.trim().slice(0, 32) : '1.0.0',
    author: typeof raw.author === 'string' ? raw.author.trim().slice(0, 64) : '',
    description: typeof raw.description === 'string' ? raw.description.trim().slice(0, 300) : '',
    enabled: raw.enabled !== false,
    entryJs,
    styleCss: typeof raw.styleCss === 'string' ? raw.styleCss.slice(0, 200_000) : '',
    settings,
    installedAt: Number.isFinite(Number(raw.installedAt)) && Number(raw.installedAt) > 0 ? Math.round(Number(raw.installedAt)) : Date.now(),
  };
};

export const loadInstalledStExtensions = (): InstalledStExtension[] => {
  try {
    const raw = readLargeTavernValue(ST_EXTENSION_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .slice(0, MAX_ST_EXTENSIONS)
      .map((item, idx) => normalizeInstalledStExtension(item, idx))
      .filter((item): item is InstalledStExtension => Boolean(item));
  } catch {
    return [];
  }
};

export const saveInstalledStExtensions = (
  extensions: InstalledStExtension[],
  options?: { silent?: boolean },
): boolean => {
  try {
    const normalized = extensions
      .slice(0, MAX_ST_EXTENSIONS)
      .map((item, idx) => normalizeInstalledStExtension(item, idx))
      .filter((item): item is InstalledStExtension => Boolean(item));
    const ok = writeLargeTavernValue(ST_EXTENSION_STORAGE_KEY, JSON.stringify(normalized)).persisted;
    if (ok && !options?.silent && typeof window !== 'undefined' && typeof CustomEvent !== 'undefined') {
      try {
        window.dispatchEvent(new CustomEvent(TAVERN_ST_EXTENSIONS_CHANGED_EVENT));
      } catch {}
    }
    return ok;
  } catch {
    return false;
  }
};

/**
 * 重写 SillyTavern 常见相对模块导入（如 `../../../../script.js`、`../../../extensions.js`、`../../../world-info.js`），
 * 使其在隔离沙盒中直接绑定到我们的 ST 兼容 Shim 对象。
 */
export const rewriteStExtensionImports = (source: string): string => {
  const stRelativePattern = /^([ \t]*)import\s+((?:\*\s+as\s+[A-Za-z_$][\w$]*|\{[^};]*\}|[A-Za-z_$][\w$]*(?:\s*,\s*(?:\{[^};]*\}|\*\s+as\s+[A-Za-z_$][\w$]*))?))\s+from\s+['"]((?:\.\.\/)+(?:script|extensions|world-info|popup|utils|power-user|macros|slash-commands\/[a-zA-Z0-9_-]+)\.js)['"]\s*;?/gm;
  return source.replace(stRelativePattern, (_full, indent: string, clause: string) => {
    const trimmedClause = clause.trim();
    if (trimmedClause.startsWith('{') && trimmedClause.endsWith('}')) {
      // `import { eventSource, event_types as et } from '../../../../script.js'`
      const bindings = trimmedClause.slice(1, -1).trim().replace(/\s+as\s+/g, ': ');
      return `${indent}const { ${bindings} } = window.__YCY_ST_SHIM__;`;
    }
    if (trimmedClause.startsWith('* as ')) {
      const alias = trimmedClause.slice(5).trim();
      return `${indent}const ${alias} = window.__YCY_ST_SHIM__;`;
    }
    const defaultWithNamed = trimmedClause.match(/^([A-Za-z_$][\w$]*)\s*,\s*(\{[\s\S]*\})$/);
    if (defaultWithNamed) {
      const bindings = defaultWithNamed[2].slice(1, -1).trim().replace(/\s+as\s+/g, ': ');
      return `${indent}const ${defaultWithNamed[1]} = window.__YCY_ST_SHIM__;\n${indent}const { ${bindings} } = window.__YCY_ST_SHIM__;`;
    }
    const defaultWithNs = trimmedClause.match(/^([A-Za-z_$][\w$]*)\s*,\s*\*\s+as\s+([A-Za-z_$][\w$]*)$/);
    if (defaultWithNs) {
      return `${indent}const ${defaultWithNs[1]} = window.__YCY_ST_SHIM__;\n${indent}const ${defaultWithNs[2]} = window.__YCY_ST_SHIM__;`;
    }
    return `${indent}const ${trimmedClause} = window.__YCY_ST_SHIM__;`;
  });
};

/**
 * 从 SillyTavern 插件 `.zip` 压缩包中解析 `manifest.json` + 入口 JS + 样式 CSS。
 */
export const parseStExtensionZip = async (buffer: ArrayBuffer): Promise<InstalledStExtension> => {
  const entries = await parseZipEntries(buffer);
  const decoder = new TextDecoder('utf-8', { fatal: false });

  let manifestPath = '';
  for (const key of entries.keys()) {
    if (key.toLowerCase() === 'manifest.json' || key.toLowerCase().endsWith('/manifest.json')) {
      if (!manifestPath || key.length < manifestPath.length) manifestPath = key;
    }
  }
  if (!manifestPath) throw new Error('插件压缩包内未找到 manifest.json');

  const rootPrefix = manifestPath.includes('/') ? manifestPath.slice(0, manifestPath.lastIndexOf('/') + 1) : '';
  let parsedManifest: unknown;
  try {
    parsedManifest = JSON.parse(decoder.decode(entries.get(manifestPath)!));
  } catch {
    throw new Error('插件 manifest.json 格式损坏');
  }
  if (!parsedManifest || typeof parsedManifest !== 'object' || Array.isArray(parsedManifest)) {
    throw new Error('插件 manifest.json 必须为 JSON 对象');
  }
  const manifest = parsedManifest as Record<string, unknown>;
  const jsFile = typeof manifest.js === 'string' && manifest.js.trim() ? manifest.js.trim().replace(/^\.\//, '') : 'index.js';
  const cssFile = typeof manifest.css === 'string' && manifest.css.trim() ? manifest.css.trim().replace(/^\.\//, '') : 'style.css';

  const jsBytes = entries.get(`${rootPrefix}${jsFile}`) || entries.get(jsFile);
  if (!jsBytes) throw new Error(`插件包内未找到入口脚本 ${jsFile}`);
  const cssBytes = entries.get(`${rootPrefix}${cssFile}`) || entries.get(cssFile);

  const normalized = normalizeInstalledStExtension({
    id: safeId(manifest.display_name || manifest.name || jsFile, `st_ext_${Date.now().toString(36)}`),
    name: manifest.display_name || manifest.name || 'SillyTavern 插件',
    displayName: manifest.display_name || manifest.name || 'SillyTavern 插件',
    version: manifest.version || '1.0.0',
    author: manifest.author || '',
    description: manifest.description || '',
    enabled: true,
    entryJs: decoder.decode(jsBytes),
    styleCss: cssBytes ? decoder.decode(cssBytes) : '',
    settings: {},
    installedAt: Date.now(),
  });
  if (!normalized) throw new Error('插件 manifest 或脚本内容无效');
  return normalized;
};

/**
 * 构建运行第三方 ST 前端插件的严格隔离沙盒文档（仅 `sandbox="allow-scripts"`，物理隔离凭证与硬件）。
 * 内置：
 * - `SillyTavern.getContext()`
 * - `eventSource` / `event_types`
 * - `extension_settings` / `saveSettingsDebounced()`
 * - `setExtensionPrompt(key, value, position, depth, scan, role)`
 * - `SlashCommandParser` / `registerMacro`
 * - `TavernHelper`
 * - 作用域限定版轻量 jQuery `$`（挂载 `#extensions_settings2` / `#extensions_settings` / `#extensionsMenu`）
 */
export const buildStExtensionSandboxDoc = (
  extension: InstalledStExtension,
  context: StExtensionRuntimeContext,
  documentId?: string,
): string => {
  const rewrittenJs = rewriteStExtensionImports(extension.entryJs)
    .replace(/<\/script/gi, '<\\/script')
    .replace(/<!--/g, '<\\!--');
  const safeCss = extension.styleCss.replace(/<\/style/gi, '<\\/style');
  const serializedInit = JSON.stringify({
    extensionId: extension.id,
    displayName: extension.displayName,
    settings: extension.settings,
    charName: context.charName,
    userName: context.userName,
    characterId: context.characterId,
    variables: context.variables,
    messages: context.messages.slice(-40).map((m, i) => ({
      id: m.id,
      mesid: i,
      name: m.role === 'user' ? context.userName : context.charName,
      is_user: m.role === 'user',
      mes: m.content.slice(0, 8_000),
      message: m.content.slice(0, 8_000),
    })),
  }).replace(/<\/script/gi, '<\\/script').replace(/<!--/g, '<\\!--');

  return `<!DOCTYPE html>
<html lang="zh-CN">
<head>
<meta charset="utf-8" />
<meta http-equiv="Content-Security-Policy" content="${buildTavernFrameCsp(false)}" />
<meta name="viewport" content="width=device-width,initial-scale=1" />
<style>
  html, body { margin: 0; padding: 6px; background: transparent; color: #1e293b; font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; font-size: 12px; line-height: 1.5; }
  .inline-drawer-header { font-weight: 700; cursor: pointer; padding: 6px 8px; border-radius: 8px; background: rgba(244,114,182,0.1); }
  .inline-drawer-content { padding: 8px; }
  input, select, textarea { border: 1px solid #e2e8f0; border-radius: 8px; padding: 4px 8px; font-size: 12px; }
  button, .menu_button { background: #ec4899; color: #fff; border: none; border-radius: 8px; padding: 5px 10px; font-size: 11px; font-weight: 700; cursor: pointer; }
  ${safeCss}
</style>
</head>
<body>
<div id="extensions_settings2"></div>
<div id="extensions_settings"></div>
<div id="extensionsMenu"></div>
<script>
(function(){
  var __init = ${serializedInit};
  ${buildTavernDocumentTransport(documentId)}
  var __listeners = {};
  var __macros = {};
  var __commands = {};
  var __extSettings = {};
  __extSettings[__init.extensionId] = Object.assign({}, __init.settings);

  function post(type, payload) {
    try { postToHost({ __ycyStExt: true, extensionId: __init.extensionId, type: type, payload: payload }); } catch (e) {}
  }

  var event_types = {
    APP_READY: 'app_ready',
    CHAT_CHANGED: 'chat_id_changed',
    MESSAGE_SENT: 'message_sent',
    MESSAGE_RECEIVED: 'message_received',
    GENERATION_STARTED: 'generation_started',
    GENERATION_ENDED: 'generation_ended',
    SETTINGS_UPDATED: 'settings_updated',
  };

  var eventSource = {
    on: function(ev, fn) { if (typeof fn === 'function') { __listeners[ev] = __listeners[ev] || []; __listeners[ev].push(fn); } },
    once: function(ev, fn) {
      var wrap = function(arg) { eventSource.removeListener(ev, wrap); fn(arg); };
      eventSource.on(ev, wrap);
    },
    removeListener: function(ev, fn) { if (__listeners[ev]) __listeners[ev] = __listeners[ev].filter(function(f){ return f !== fn; }); },
    emit: function(ev, data) {
      var list = __listeners[ev] || [];
      for (var i = 0; i < list.length; i++) { try { list[i](data); } catch (e) { post('error', String(e && e.message || e)); } }
    },
  };

  var saveTimer = null;
  function saveSettingsDebounced() {
    clearTimeout(saveTimer);
    saveTimer = setTimeout(function() {
      post('saveSettings', __extSettings[__init.extensionId] || {});
    }, 200);
  }

  function setExtensionPrompt(key, value, position, depth, _scan, role) {
    var isDisabled = position === -1 || position === 'none' || position === 'NONE';
    var posMode = (position === 1 || position === 'in_chat') ? 'in_chat' : 'in_prompt';
    var roleName = role === 1 || role === 'user' ? 'user' : (role === 2 || role === 'assistant' ? 'assistant' : 'system');
    post('setExtensionPrompt', {
      key: String(key || __init.extensionId),
      content: isDisabled ? '' : String(value || ''),
      position: posMode,
      depth: Number(depth) || 0,
      role: roleName,
    });
  }

  function registerMacro(key, fn) {
    if (typeof key === 'string') __macros[key] = fn;
  }

  var SlashCommandParser = {
    addCommandObject: function(cmd) {
      if (cmd && cmd.name) __commands[cmd.name] = cmd;
    },
    commands: __commands,
  };

  // 轻量作用域 jQuery 兼容层（覆盖绝大多数 ST 插件的设置面板挂载与事件绑定）
  function wrapNodes(nodes) {
    var arr = Array.prototype.slice.call(nodes || []).filter(Boolean);
    var api = {
      length: arr.length,
      get: function(i) { return typeof i === 'number' ? arr[i] : arr.slice(); },
      append: function(html) {
        arr.forEach(function(el) {
          if (typeof html === 'string') el.insertAdjacentHTML('beforeend', html);
          else if (html && html.get) html.get().forEach(function(child) { el.appendChild(child); });
          else if (html instanceof Node) el.appendChild(html);
        });
        reportHeight();
        return api;
      },
      prepend: function(html) {
        arr.forEach(function(el) { if (typeof html === 'string') el.insertAdjacentHTML('afterbegin', html); });
        reportHeight();
        return api;
      },
      html: function(val) {
        if (val === undefined) return arr[0] ? arr[0].innerHTML : '';
        arr.forEach(function(el) { el.innerHTML = String(val); });
        reportHeight();
        return api;
      },
      text: function(val) {
        if (val === undefined) return arr[0] ? arr[0].textContent : '';
        arr.forEach(function(el) { el.textContent = String(val); });
        return api;
      },
      val: function(val) {
        if (val === undefined) return arr[0] ? arr[0].value : '';
        arr.forEach(function(el) { el.value = val; });
        return api;
      },
      prop: function(k, v) {
        if (v === undefined) return arr[0] ? arr[0][k] : undefined;
        arr.forEach(function(el) { el[k] = v; });
        return api;
      },
      attr: function(k, v) {
        if (v === undefined) return arr[0] ? arr[0].getAttribute(k) : null;
        arr.forEach(function(el) { el.setAttribute(k, String(v)); });
        return api;
      },
      on: function(ev, fn) { arr.forEach(function(el) { el.addEventListener(ev, fn); }); return api; },
      click: function(fn) { return fn ? api.on('click', fn) : (arr.forEach(function(el){ el.click(); }), api); },
      change: function(fn) { return fn ? api.on('change', fn) : api; },
      find: function(sel) {
        var found = [];
        arr.forEach(function(el) { found = found.concat(Array.prototype.slice.call(el.querySelectorAll(sel))); });
        return wrapNodes(found);
      },
      empty: function() { arr.forEach(function(el) { el.innerHTML = ''; }); return api; },
      remove: function() { arr.forEach(function(el) { el.remove(); }); return api; },
      show: function() { arr.forEach(function(el) { el.style.display = ''; }); return api; },
      hide: function() { arr.forEach(function(el) { el.style.display = 'none'; }); return api; },
      toggle: function() { arr.forEach(function(el) { el.style.display = el.style.display === 'none' ? '' : 'none'; }); return api; },
      addClass: function(c) { arr.forEach(function(el) { el.classList.add(c); }); return api; },
      removeClass: function(c) { arr.forEach(function(el) { el.classList.remove(c); }); return api; },
    };
    arr.forEach(function(el, i) { api[i] = el; });
    return api;
  }

  function jQuery(sel) {
    if (typeof sel === 'function') {
      if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', sel);
      else setTimeout(sel, 0);
      return wrapNodes([document]);
    }
    if (typeof sel === 'string') {
      var trimmed = sel.trim();
      if (trimmed.startsWith('<')) {
        var tpl = document.createElement('template');
        tpl.innerHTML = trimmed;
        return wrapNodes(tpl.content.childNodes);
      }
      return wrapNodes(document.querySelectorAll(trimmed));
    }
    if (sel instanceof Node) return wrapNodes([sel]);
    return wrapNodes([]);
  }
  window.$ = window.jQuery = jQuery;

  var contextObj = {
    name1: __init.userName,
    name2: __init.charName,
    characterId: __init.characterId,
    characters: [{ name: __init.charName, id: __init.characterId }],
    chat: __init.messages,
    chatMetadata: { variables: __init.variables },
    extensionSettings: __extSettings,
    saveSettingsDebounced: saveSettingsDebounced,
    eventSource: eventSource,
    event_types: event_types,
    eventTypes: event_types,
    setExtensionPrompt: setExtensionPrompt,
    registerMacro: registerMacro,
    SlashCommandParser: SlashCommandParser,
    substituteParams: function(s) {
      return String(s || '').replace(/\\{\\{char\\}\\}/gi, __init.charName).replace(/\\{\\{user\\}\\}/gi, __init.userName);
    },
    callGenericPopup: function(msg) { post('notice', String(msg || '').slice(0, 200)); return Promise.resolve(true); },
  };

  window.SillyTavern = { getContext: function() { return contextObj; } };
  window.TavernHelper = {
    getChatMessages: function() { return __init.messages.slice(); },
    getVariables: function() { return Object.assign({}, __init.variables); },
    insertOrAssignVariables: function(patch) {
      __init.variables = Object.assign({}, __init.variables, patch);
      post('updateVariables', patch);
    },
    triggerSlash: function(cmd) { post('triggerSlash', String(cmd || '').slice(0, 4000)); },
    eventOn: eventSource.on,
    eventEmit: eventSource.emit,
  };
  window.__YCY_ST_SHIM__ = Object.assign({}, contextObj, {
    extension_settings: __extSettings,
    getContext: window.SillyTavern.getContext,
    extension_prompt_types: { NONE: -1, IN_PROMPT: 0, IN_CHAT: 1, BEFORE_PROMPT: 2 },
    extension_prompt_roles: { SYSTEM: 0, USER: 1, ASSISTANT: 2 },
    SlashCommand: { fromProps: function(props) { return props; } },
  });

  function reportHeight() {
    var h = Math.max(document.body ? document.body.scrollHeight : 0, 40);
    post('resize', Math.min(1200, h + 12));
  }
  listenToHost(function(ev) {
    var d = ev.data;
    if (!d || typeof d !== 'object' || d.__ycyStHost !== true) return;
    if (d.type === 'event' && d.eventName) eventSource.emit(d.eventName, d.payload);
    if (d.type === 'syncContext' && d.payload) {
      if (Array.isArray(d.payload.messages)) __init.messages = d.payload.messages;
      if (d.payload.variables) __init.variables = d.payload.variables;
      contextObj.chat = __init.messages;
      contextObj.chatMetadata.variables = __init.variables;
    }
  });
  window.addEventListener('error', function(e) {
    post('error', String(e && e.message || '插件脚本运行出错'));
  });
  window.addEventListener('unhandledrejection', function(e) {
    post('error', String(e && e.reason && e.reason.message || e && e.reason || '插件异步任务出错'));
  });
  window.addEventListener('load', function() {
    reportHeight();
    setTimeout(function() { eventSource.emit(event_types.APP_READY); reportHeight(); }, 100);
  });
})();
</script>
<script type="module">
${rewrittenJs}
</script>
</body>
</html>`;
};
