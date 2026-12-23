import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import test from 'node:test';
import { build } from 'esbuild';

const require = createRequire(import.meta.url);
const read = (path) => readFileSync(new URL('../' + path, import.meta.url), 'utf8');
async function load(path, mocks = {}) {
  const { outputFiles } = await build({
    entryPoints: [path], bundle: true, write: false, format: 'cjs', platform: 'node',
    external: Object.keys(mocks), logLevel: 'silent',
  });
  const mod = { exports: {} };
  new Function('module', 'exports', 'require', outputFiles[0].text)(
    mod, mod.exports, (name) => Object.hasOwn(mocks, name) ? mocks[name] : require(name),
  );
  return mod.exports;
}
function memoryStorage() {
  const entries = new Map();
  return {
    getItem: (key) => entries.get(key) ?? null, setItem: (key, value) => entries.set(key, String(value)),
    removeItem: (key) => entries.delete(key),
  };
}
const tick = (ms = 0) => new Promise((resolve) => setTimeout(resolve, ms));

test('#1 a normal message has no sandbox write grant; deletion passes confirmation and durable backup', () => {
  const sandbox = read('src/components/tavern/TavernSandboxFrame.tsx');
  const chat = (read('src/components/tavern/TavernChatTab.tsx') + '\n' + read('src/components/tavern/TavernChatModalsHost.tsx'));
  assert.match(sandbox, /allowWrites = false/);
  assert.match(sandbox, /if \(data.type !== 'resize' && !allowWrites\) return/);
  const guard = chat.slice(chat.indexOf('const canWriteFromSandbox'), chat.indexOf('const toggleSandboxWrites'));
  assert.match(guard, /activeCardIdRef.*activeCard\.id/);
  assert.match(guard, /activeSessionId.+branchId/);
  assert.match(guard, /readSandboxGrant\(activeCard\.id\)/);
  assert.match(guard, /messagesRef\.current\.includes\(source\)/);
  const deletion = chat.slice(chat.indexOf('const handleSandboxDeleteChatMessages'), chat.indexOf('const handleSandboxInjectPrompt'));
  assert.match(deletion, /window\.confirm[\s\S]+await recordAutoBackupBeforeMutation[\s\S]+if \(!authorized\(\)/);
});

test('#2 image trust changes only media CSP; document handshake binds both original window and instance', async () => {
  const bridge = await load('src/core/tavern/tavernDocumentBridge.ts');
  const { buildTavernSandboxSrcDoc } = await load('src/components/tavern/TavernSandboxFrame.tsx');
  const ext = await load('src/core/tavern/stExtensionHost.ts');
  const id = bridge.createTavernDocumentId();
  const trusted = bridge.buildTavernFrameCsp(true);
  const blocked = bridge.buildTavernFrameCsp(false);
  assert.match(trusted, /img-src data: blob: https: http:/);
  assert.match(blocked, /img-src data: blob:;/);
  for (const csp of [trusted, blocked]) {
    assert.match(csp, /script-src 'unsafe-inline';/);
    assert.match(csp, /connect-src 'none'/);
    assert.doesNotMatch(csp, /unsafe-eval/);
  }
  const frame = {};
  const handshake = { source: frame, origin: 'null', ports: [{}], data: { __ycyTavernDocument: id } };
  assert.equal(bridge.isTavernDocumentHandshake(handshake, frame, id), true);
  assert.equal(bridge.isTavernDocumentHandshake(handshake, {}, id), false);
  assert.equal(bridge.isTavernDocumentHandshake(handshake, frame, 'other document'), false);
  const snapshot = { charName: '茶客', userName: '旅人', messageId: 'm', messageIndex: 0, variables: {}, messages: [] };
  const doc = buildTavernSandboxSrcDoc('<div>hello</div>', snapshot, { documentId: id, displayOnly: true });
  assert.match(doc, /script-src 'nonce-/);
  assert.match(doc, /new MessageChannel\(\)/);
  assert.match(doc, /pagehide/);
  const extDoc = ext.buildStExtensionSandboxDoc({ id: 'one', entryJs: '', styleCss: '', settings: {} },
    { ...snapshot, characterId: 'card' }, id);
  assert.match(extDoc, /script-src 'unsafe-inline';/);
  assert.match(extDoc, /new MessageChannel\(\)/);
  assert.doesNotMatch(read('src/components/tavern/StExtensionRuntimeHost.tsx'), /contentWindow\?\.postMessage/);
});

test('#2 document channel is usable once and is retired after navigation', async (t) => {
  const { Window } = await import('happy-dom');
  const win = new Window({ settings: { disableJavaScriptEvaluation: true, disableIframePageLoading: true } });
  const previous = { window: globalThis.window, document: globalThis.document, IS_REACT_ACT_ENVIRONMENT: globalThis.IS_REACT_ACT_ENVIRONMENT };
  Object.assign(globalThis, { window: win, document: win.document, IS_REACT_ACT_ENVIRONMENT: true });
  const React = require('react'), { createRoot } = require('react-dom/client');
  const { useTavernDocumentBridge } = await load('src/components/tavern/useTavernDocumentBridge.ts', { react: React });
  const seen = [];
  const sent = [];
  const scope = win.document.createElement('div');
  win.document.body.append(scope);
  const root = createRoot(scope);
  t.after(async () => { await React.act(async () => root.unmount()); Object.assign(globalThis, previous); await win.close(); });
  let bridge;
  function Probe() {
    const ref = React.useRef(null);
    bridge = useTavernDocumentBridge(ref, 'first-doc', (data) => seen.push(data));
    return React.createElement('iframe', { ref, onLoad: bridge.onLoad });
  }
  await React.act(async () => root.render(React.createElement(Probe)));
  const frame = scope.querySelector('iframe');
  const srcdocWindow = {};
  Object.defineProperty(frame, 'contentWindow', { value: srcdocWindow });
  const fakePort = () => ({ closed: 0, close() { this.closed++; }, postMessage(value) { sent.push(value); } });
  const port = fakePort();
  const message = (p) => Object.assign(new win.Event('message'), {
    origin: 'null', source: srcdocWindow, data: { __ycyTavernDocument: 'first-doc' }, ports: [p],
  });
  await React.act(async () => { win.dispatchEvent(message(port)); });
  bridge.post({ greeting: 'hello' });
  port.onmessage({ data: { reply: 'hi' } });
  assert.deepEqual(sent, [{ greeting: 'hello' }]);
  assert.deepEqual(seen, [{ reply: 'hi' }]);
  const duplicate = fakePort();
  win.dispatchEvent(message(duplicate));
  assert.equal(duplicate.closed, 1);
  port.onmessage({ data: { __ycyDocumentClosed: true } });
  bridge.post({ greeting: 'after navigation' });
  assert.equal(port.closed, 1);
  assert.equal(sent.length, 1);
});

test('#3 both wallpaper img and video use the policy-filtered URL', () => {
  const s = (read('src/components/tavern/TavernChatTab.tsx') + '\n' + read('src/components/tavern/TavernChatModalsHost.tsx'));
  assert.match(s, /wallpaperBlocked = Boolean\(effectiveSceneWallpaper && forbidExternalMediaForActiveCard && isRemoteExternalMediaUrl/);
  assert.match(s, /visibleSceneWallpaper = wallpaperBlocked \? undefined : effectiveSceneWallpaper/);
  assert.equal((s.match(/src=\{visibleSceneWallpaper\}/g) || []).length, 2);
  assert.match(s, /wallpaper=\{visibleSceneWallpaper\}/);
});

test('#4 notify is only committed under the successful Suspense screen, not the entry point', () => {
  assert.doesNotMatch(read('src/main.tsx'), /notifyOtaReady/);
  const app = read('src/App.tsx');
  assert.match(app, /function CommittedAppScreen\(\)[\s\S]*?useEffect\(\(\) => \{ void notifyOtaReady\(\); \}, \[\]\)/);
  assert.match(app, /<CommittedAppScreen \/>\s*<\/Suspense>/);
});

test('#5 storage broadcast uses scoped normalized values', () => {
  const s = read('src/components/tavern/TavernSandboxFrame.tsx');
  assert.match(s, /JSON\.stringify\(\[context.cardId \|\| '', context.branchId/);
  assert.match(s, /getSandboxSession\(scope\)/);
  assert.match(s, /values.set\(safeKey, normalized\)/);
  assert.match(s, /fn\(safeKey, normalized\)/);
});

test('#6 ST prompts do not cross sessions, and retiring a document does not clear the new one', async () => {
  const mod = await load('src/core/tavern/stExtensionHost.ts');
  const prompt = { extensionId: 'one', key: 'context', content: 'A', position: 'in_prompt', depth: 0, role: 'system' };
  mod.setStExtensionInjectedPrompt(prompt, 'card:A', 'doc1');
  mod.setStExtensionInjectedPrompt({ ...prompt, content: 'B' }, 'card:B', 'doc2');
  const enabled = new Set(['one']);
  assert.deepEqual(mod.getActiveStExtensionPrompts(enabled, 'card:B').map((e) => e.content), ['B']);
  mod.clearStExtensionPromptsFor('one', 'card:A', 'doc1');
  assert.deepEqual(mod.getActiveStExtensionPrompts(enabled, 'card:A'), []);
  assert.equal(mod.getActiveStExtensionPrompts(enabled, 'card:B').length, 1);
});

test('#7 CSS keeps local colors and typography but rejects document-wide selectors', async () => {
  const { sanitizeTavernCustomCss } = await load('src/core/tavern/tavernGeneration.ts');
  const css = sanitizeTavernCustomCss('body {color:red} .paragraph, .caption:hover { color: oklch(0.7 0.1 90); line-height: 1.4; }');
  assert.doesNotMatch(css, /body|color: red/);
  assert.match(css, /^\.tavern-chat-root \.paragraph, \.tavern-chat-root \.caption:hover/);
  assert.match(css, /line-height: 1.4/);
  assert.equal(sanitizeTavernCustomCss(css), css);
});

const server = (id) => ({
  id, slug: 'same-slug', name: id, enabled: true, url: 'https://calendar.example.invalid/rpc',
  discoveredTools: [{ name: 'events', description: 'List calendar entries', inputSchema: { type: 'object', properties: {} } }],
});

test('#8–9 MCP stops on a complete matching SSE result without EOF and reports absent JSON result', async (t) => {
  const oldFetch = globalThis.fetch;
  t.after(() => { globalThis.fetch = oldFetch; });
  const mod = await load('src/core/tavern/tavernMcpClient.ts');
  const srv = server('calendar');
  const name = mod.makeMcpNamespacedToolName(srv.id, 'events');
  let canceled = 0;
  globalThis.fetch = async (_, init) => {
    const request = JSON.parse(init.body);
    const message = JSON.stringify({ jsonrpc: '2.0', id: request.id, result: { content: [{ text: 'calendar ready' }] } });
    const wire = 'data: ' + message + '\r\n\r\n';
    const encoder = new TextEncoder();
    return new Response(new ReadableStream({
      start(sink) { sink.enqueue(encoder.encode(wire.slice(0, -3))); sink.enqueue(encoder.encode(wire.slice(-3))); },
      cancel() { canceled++; },
    }), { headers: { 'Content-Type': 'text/event-stream' } });
  };
  assert.deepEqual(await mod.callTavernMcpTool(name, {}, [srv]), { success: true, summary: 'calendar ready' });
  assert.equal(canceled, 1);
  globalThis.fetch = async (_, init) => new Response(JSON.stringify({ jsonrpc: '2.0', id: JSON.parse(init.body).id }), {
    headers: { 'Content-Type': 'application/json' },
  });
  assert.equal((await mod.callTavernMcpTool(name, {}, [srv])).success, false);
});

test('#10 MCP uses stable per-server aliases and rejects a stale document route before the transport', async (t) => {
  const oldStorage = globalThis.localStorage, oldFetch = globalThis.fetch;
  globalThis.localStorage = memoryStorage();
  t.after(() => { globalThis.fetch = oldFetch; globalThis.localStorage = oldStorage; });
  const mod = await load('src/core/tavern/tavernMcpClient.ts');
  mod.saveTavernMcpServers([server('calendar-1'), server('calendar-2')]);
  const { routes, tools } = mod.captureTavernMcpRoutes();
  assert.equal(tools.length, 2);
  assert.notEqual(tools[0].function.name, tools[1].function.name);
  const activeName = tools[0].function.name;
  mod.saveTavernMcpServers([server('calendar-2')]);
  let called = false;
  globalThis.fetch = async () => { called = true; return new Response(); };
  assert.equal((await mod.executeCapturedTavernMcpTool(activeName, {}, routes)).success, false);
  assert.equal(called, false);
});

test('#11 excludes native details controls, scrollable code and selected text', async (t) => {
  const { Window } = await import('happy-dom');
  const win = new Window();
  const oldElement = globalThis.Element, oldNode = globalThis.Node;
  globalThis.Element = win.Element; globalThis.Node = win.Node;
  t.after(async () => { globalThis.Element = oldElement; globalThis.Node = oldNode; await win.close(); });
  const { blocksTavernMessageGesture: block } = await load('src/components/tavern/tavernMessageGestures.ts');
  const scope = win.document.createElement('div');
  scope.innerHTML = '<details><summary>Summary</summary></details><pre style="overflow-x:auto"><code>abcdefgh</code></pre><p>select me</p>';
  win.document.body.appendChild(scope);
  const pre = scope.querySelector('pre');
  Object.defineProperties(pre, { scrollWidth: { value: 800 }, clientWidth: { value: 200 } });
  assert.equal(block(scope.querySelector('summary'), scope), true);
  assert.equal(block(scope.querySelector('code'), scope), true);
  const p = scope.querySelector('p');
  assert.equal(block(p, scope), false);
  win.getSelection().selectAllChildren(p);
  assert.equal(block(p, scope), true);
});

test('#12, #20 pinned rows retain state when they enter the window, and scrolling surface resize refreshes the range', async (t) => {
  const { Window } = await import('happy-dom');
  const win = new Window({ settings: { disableJavaScriptEvaluation: true, disableIframePageLoading: true } });
  const names = ['window', 'document', 'IS_REACT_ACT_ENVIRONMENT', 'requestAnimationFrame', 'cancelAnimationFrame', 'ResizeObserver'];
  const previous = Object.fromEntries(names.map((name) => [name, globalThis[name]]));
  Object.assign(globalThis, { window: win, document: win.document, IS_REACT_ACT_ENVIRONMENT: true,
    requestAnimationFrame: (f) => setTimeout(f, 0), cancelAnimationFrame: clearTimeout });
  const observers = new Map();
  globalThis.ResizeObserver = class {
    constructor(cb) { this.cb = cb; }
    observe(el) { this.el = el; observers.set(el, this.cb); }
    disconnect() { observers.delete(this.el); }
  };
  const React = require('react');
  const { createRoot } = require('react-dom/client');
  const { TavernVirtualizedMessageList: List } =
    await load('src/components/tavern/TavernVirtualizedMessageList.tsx', { react: React });
  let size = 200;
  const el = win.document.createElement('div');
  Object.defineProperty(el, 'clientHeight', { get: () => size });
  win.document.body.appendChild(el);
  const items = Array.from({ length: 80 }, (_, i) => ({ id: 'm' + i }));
  function Row({ id }) {
    const [value, set] = React.useState(0);
    return React.createElement('button', { id, onClick: () => set(value + 1) }, '' + value);
  }
  const root = createRoot(el);
  t.after(async () => { await React.act(async () => root.unmount()); Object.assign(globalThis, previous); await win.close(); });
  await React.act(async () => root.render(React.createElement(List, {
    items, pinnedItemId: 'm40', scrollContainerRef: { current: el }, renderItem: (it) => React.createElement(Row, { id: it.id }),
  })));
  await React.act(async () => win.document.getElementById('m40').click());
  const before = Number(el.firstElementChild.dataset.renderedCount);
  await React.act(async () => { size = 800; observers.get(el)(); await tick(10); });
  assert.ok(Number(el.firstElementChild.dataset.renderedCount) > before);
  await React.act(async () => { el.scrollTop = 40 * 180; el.dispatchEvent(new win.Event('scroll')); await tick(10); });
  assert.equal(win.document.getElementById('m40').textContent, '1');
});

const callDeps = { stopSpeech() {}, interruptTurn() {}, prepareSpeech: (text) => ({ text, cancel() {}, play: async () => {} }) };

test('#13 late microphone permission denial leaves the call ended', async (t) => {
  const navigator = Object.getOwnPropertyDescriptor(globalThis, 'navigator');
  let deny;
  Object.defineProperty(globalThis, 'navigator', { configurable: true,
    value: { mediaDevices: { getUserMedia: () => new Promise((_, reject) => { deny = reject; }) } } });
  t.after(() => Object.defineProperty(globalThis, 'navigator', navigator));
  const { VoiceCallSession } = await load('src/core/voice/voiceCallSession.ts');
  const session = new VoiceCallSession({ ...callDeps, sttOptions: { engine: 'openai' }, sendTurn: async () => null });
  const connected = session.connect();
  session.hangUp();
  deny(new DOMException('permission denied', 'NotAllowedError'));
  await connected;
  assert.equal(session.getSnapshot().phase, 'ended');
});

test('#14 a browser STT utterance waits for interim text to finish and sends one combined turn', async (t) => {
  let recognition;
  const turns = [];
  const oldWindow = globalThis.window;
  globalThis.window = { SpeechRecognition: class { constructor() { recognition = this; } start() {} abort() {} } };
  t.after(() => { globalThis.window = oldWindow; });
  const { VoiceCallSession } = await load('src/core/voice/voiceCallSession.ts');
  const session = new VoiceCallSession({
    ...callDeps, sttOptions: { engine: 'browser' }, sendTurn: async (text) => { turns.push(text); return null; },
  });
  t.after(() => session.hangUp());
  await session.connect();
  recognition.onresult({ resultIndex: 0, results: [{ isFinal: true, 0: { transcript: '第一段。' } }, { isFinal: false, 0: { transcript: '第二段' } }] });
  await tick(640);
  assert.deepEqual(turns, []);
  recognition.onresult({ resultIndex: 1, results: [{ isFinal: true, 0: { transcript: '第一段。' } }, { isFinal: true, 0: { transcript: '第二段。' } }] });
  recognition.onend();
  await tick();
  assert.deepEqual(turns, ['第一段。第二段。']);
});

test('#15 stopping a TTS task clears the shared audio source', async (t) => {
  const oldAudio = globalThis.Audio;
  let audio;
  globalThis.Audio = class {
    constructor() { audio = this; this.src = ''; }
    pause() {}
    load() {}
    setAttribute() {}
    removeAttribute() { this.src = ''; }
    play() { return Promise.resolve(); }
  };
  t.after(() => { globalThis.Audio = oldAudio; });
  const { TTSManager } = await load('src/core/voice/ttsManager.ts');
  const manager = TTSManager.getInstance();
  const p = manager.playAudioBlobUrl(URL.createObjectURL(new Blob(['speech'])));
  manager.stop();
  await p;
  assert.equal(audio.src, '');
  assert.equal(audio.onended, null);
});

test('#16 bounded TTS stream cancels the transport immediately when its budget is used', async () => {
  const { readBoundedTavernTtsBody } = await load('src/core/tavern/tavernCustomTts.ts');
  const aborter = new AbortController();
  let canceled = 0;
  const stream = new ReadableStream({
    start(sink) { sink.enqueue(new Uint8Array(4)); sink.enqueue(new Uint8Array(4)); },
    cancel() { canceled++; },
  });
  await assert.rejects(readBoundedTavernTtsBody(new Response(stream), 6, aborter), RangeError);
  assert.equal(aborter.signal.aborted, true);
  assert.equal(canceled, 1);
});

test('#17 a suspended scene audio context does not report playback', async (t) => {
  const oldWindow = globalThis.window, oldTimer = globalThis.setTimeout;
  let closed = false;
  globalThis.window = { AudioContext: class {
    state = 'suspended';
    resume() { return new Promise(() => {}); }
    close() { this.state = 'closed'; closed = true; return Promise.resolve(); }
  } };
  globalThis.setTimeout = (fn, ms, ...args) => oldTimer(fn, ms === 2000 ? 10 : ms, ...args);
  t.after(() => { globalThis.window = oldWindow; globalThis.setTimeout = oldTimer; });
  const { SceneAudioPlayer } = await load('src/core/tavern/sceneAudio.ts');
  const states = [];
  const player = new SceneAudioPlayer((state) => states.push(state), () => {});
  await assert.rejects(player.play({ sound: 'rain', volume: 0.25 }), /尚未解锁/);
  assert.equal(closed, true);
  assert.deepEqual(states, [false]);
});

test('#18–19 OTA rejects malformed/old packages, enforces native pending state, and only confirms start once', async (t) => {
  const oldStorage = globalThis.localStorage;
  globalThis.localStorage = memoryStorage();
  t.after(() => { globalThis.localStorage = oldStorage; });
  const checksum = 'a'.repeat(64);
  const url = 'https://phantouch-updates.mossyi.workers.dev/bundles/example.zip';
  let latest = { url, checksum }, next = null, ready = 0, downloaded = 0;
  const mocks = {
    '@capacitor/core': { Capacitor: { isNativePlatform: () => true, getPlatform: () => 'android' } },
    '@capgo/capacitor-updater': { CapacitorUpdater: {
      getLatest: async () => latest, current: async () => ({ bundle: { version: '1.1.292' } }),
      getNextBundle: async () => next, notifyAppReady: async () => { ready++; },
      download: async ({ version }) => { downloaded++; return { id: 'new', version }; },
    } },
  };
  const ota = await load('src/core/updater/otaUpdater.ts', mocks);
  assert.equal((await ota.checkOtaUpdate()).hasUpdate, false);
  for (const version of ['1.1.291', '1.1.292', '01.1.293']) {
    latest = { url, checksum, version };
    assert.equal((await ota.checkOtaUpdate()).hasUpdate, false);
  }
  latest = { url, checksum, version: '1.1.293' };
  assert.equal(ota.isValidOtaRelease({ ...latest, url: 'https://example.invalid/bundles/example.zip' }), false);
  const result = await ota.checkOtaUpdate();
  assert.equal(result.hasUpdate, true);
  next = { id: 'new', version: '1.1.293' };
  assert.equal(await ota.getPendingOtaVersion(), '1.1.293');
  await assert.rejects(ota.downloadOtaUpdate(result), /重启/);
  assert.equal(downloaded, 0);
  await ota.notifyOtaReady();
  await ota.notifyOtaReady();
  assert.equal(ready, 1);
});

test('#21 only-quoted mode does not read pure narration', async () => {
  const { prepareTavernSpeechText } = await load('src/core/tavern/tavernVoice.ts');
  assert.equal(prepareTavernSpeechText('窗外下了雨。', { narrateMode: 'quoted_only' }), '');
  assert.equal(prepareTavernSpeechText('窗外下了雨。', { narrateMode: 'all' }), '窗外下了雨。');
});

test('#22 successful APK check does not silence a failed OTA channel', async (t) => {
  const oldStorage = globalThis.localStorage;
  globalThis.localStorage = memoryStorage();
  t.after(() => { globalThis.localStorage = oldStorage; });
  const store = await load('src/core/updater/updateStore.ts');
  const now = 4_000_000;
  store.markAutoChecked('apk', true, now);
  store.markAutoChecked('ota', false, now);
  assert.equal(store.isAutoCheckDue('ota', now + store.AUTO_UPDATE_RETRY_MS - 1), false);
  assert.equal(store.isAutoCheckDue('ota', now + store.AUTO_UPDATE_RETRY_MS), true);
  assert.equal(store.isAutoCheckDue('apk', now + store.AUTO_UPDATE_RETRY_MS), false);
});
