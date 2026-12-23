import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { build } from 'esbuild';
import postcss from 'postcss';
import tailwindcss from 'tailwindcss';
import tailwindConfig from '../tailwind.config.js';
import { createKeyboardViewportTracker, getAnchoredMenuLayout } from '../src/core/platform/viewportLayout.ts';
import { getTavernDisplayRows } from '../src/components/tavern/tavernMessageDisplay.ts';

const read = (name) => readFileSync(new URL('../' + name, import.meta.url), 'utf8');
const chat = read('src/components/tavern/TavernChatTab.tsx');
const message = read('src/components/tavern/TavernMessageItem.tsx');
const matchCss = read('src/views/matchView.css');
const themeCss = read('src/styles/themes.css');
const indexCss = read('src/index.css');

test('顶栏 ⋯ Portal 遮罩及菜单出现在 body；界内重定位并限高', () => {
  assert.match(chat, /getBoundingClientRect\(\)/);
  assert.match(chat, /showHeaderMoreMenu && !tavernFullscreen && headerMoreLayout && createPortal\([\s\S]*?data-tavern-header-more-layer[\s\S]*?style=\{headerMoreLayout\} className="fixed overflow-y-auto[\s\S]*?重开当前对话[\s\S]*?document.body/);
  assert.match(chat, /addEventListener\('scroll', onScroll, true\)/);
  assert.match(chat, /removeEventListener\('scroll', onScroll, true\)/);
  const view = { top: 12, left: 7, width: 360, height: 240 };
  const below = getAnchoredMenuLayout({ right: 402, top: 33, bottom: 65 }, view);
  assert.deepEqual(below, { left: 151, top: 73, width: 208, maxHeight: 171 });
  const above = getAnchoredMenuLayout({ right: 170, top: 219, bottom: 244 }, view);
  assert.equal(above.transform, 'translateY(-100%)');
  assert.equal(above.top - above.maxHeight, view.top + 8);
  const veryNarrow = getAnchoredMenuLayout({ right: 120, top: 30, bottom: 60 }, { ...view, width: 170 });
  assert.equal(veryNarrow.width, 154);
});

test('匹配四个弹窗均不进入原生顶层，保留 Escape/返回、遮罩、焦点和急停', () => {
  const match = read('src/views/MatchView.tsx') + read('src/components/match/MatchProfileDrawer.tsx');
  const shared = read('src/components/match/MatchModal.tsx');
  const stop = read('src/components/EmergencyStopBtn.tsx');
  assert.doesNotMatch(match, /\.showModal\(|<dialog\b/);
  assert.equal((match.match(/<MatchModal\b/g) ?? []).length, 4);
  assert.match(shared, /useBackLayer\(true, onClose\)/);
  assert.match(shared, /event\.target === event\.currentTarget/);
  assert.match(shared, /activeElement[\s\S]*?panel\.focus[\s\S]*?previous\.focus/);
  assert.match(shared, /role="dialog" aria-modal="true"/);
  assert.match(shared, /createPortal\([\s\S]*?document.body/);
  assert.match(shared, /data-global-emergency-stop/);
  assert.match(stop, /z-\[11000\][\s\S]*?data-global-emergency-stop[\s\S]*?document.body/);
  assert.match(matchCss, /\.match-modal-layer[^{]*\{[^}]*z-index: 110/);
});

test('浮窗低于本地模态，画廊和灯箱独立挂载，更新和急停逐级在上方', () => {
  const pip = read('src/components/FloatingPipWindow.tsx');
  const gallery = read('src/components/tavern/TavernChatToolsModals.tsx') + '\n' + read('src/components/tavern/TavernVisualToolsModals.tsx');
  const update = read('src/components/UpdateModal.tsx');
  const app = read('src/App.tsx');
  assert.equal((pip.match(/zIndex: 70\b/g) ?? []).length, 2);
  assert.doesNotMatch(pip, /zIndex:\s*9999|createPortal/);
  assert.match(app, /app-viewport[\s\S]*?<FloatingPipWindow\s*\/>[\s\S]*?aria-label="主导航"[\s\S]*?z-30/);
  assert.match(gallery, /const lightbox = activeLightboxItem[\s\S]*?z-\[130\]/);
  assert.match(gallery, /createPortal\(content, document.body\)\}\{lightbox && createPortal\(lightbox, document.body\)/);
  assert.match(update, /data-update-modal-layer[\s\S]*?z-\[140\][\s\S]*?document.body/);
});

test('更新与 AI 地牢编剧按 visualViewport 限高，长内容滚动但底部操作固定', () => {
  const checks = [
    [read('src/components/UpdateModal.tsx'), 'data-update-modal-layer', 'visibleViewport'],
    [read('src/views/DungeonView.tsx'), 'data-dungeon-creator-layer', 'aiCreatorViewport'],
  ];
  for (const [source, marker, viewport] of checks) {
    const body = source.slice(source.indexOf(marker));
    assert.ok(source.includes('useVisibleViewport('));
    assert.ok(body.includes('maxHeight: ' + viewport + '.height * 0.9'));
    assert.ok(body.includes('max-h-[90vh] supports-[height:100dvh]:max-h-[90dvh]'));
    assert.match(body, /min-h-0 flex-1 overflow-y-auto[\s\S]*?<footer className="[^\"]*shrink-0/);
  }
  const hook = read('src/components/useVisibleViewport.ts');
  assert.match(hook, /visualViewport[\s\S]*?offsetTop[\s\S]*?addEventListener\('resize'[\s\S]*?removeEventListener\('resize'/);
});

test('搜索 Portal 不再固定抬高；短视口顶部栏和输入固定，替换与结果在滚动层', () => {
  assert.match(chat, /showMessageFinder && createPortal\([\s\S]*?data-tavern-finder-layer[\s\S]*?style=\{finderViewport[\s\S]*?<MessageFinderPanel[\s\S]*?document.body/);
  assert.doesNotMatch(chat, /showMessageFinder && \(\s*<div className="absolute bottom-\[calc\(10\.1rem/);
  const finder = read('src/components/tavern/MessageFinderPanel.tsx');
  assert.match(finder, /max-h-full[\s\S]*?shrink-0[\s\S]*?autoFocus[\s\S]*?shrink-0[\s\S]*?min-h-0 flex-1 overflow-y-auto[\s\S]*?全部替换/);
});

test('原生选项只填当前卡/分支草稿；iframe 回调保持原有写入门控', () => {
  assert.match(message, /onSelectOption=\{!isUser \? onPickNativeOption : undefined\}/);
  assert.match(message, /onSetInputText=\{onSandboxSetInputText\}/);
  assert.match(chat, /onSandboxSetInputText=\{\(text\) => \{ if \(canWriteFromSandbox/);
  const pick = chat.match(/onPickNativeOption=\{\(text\) => \{([\s\S]*?)\}\}/)?.[1] ?? '';
  assert.match(pick, /activeCardIdRef\.current[\s\S]*?activeSessionId[\s\S]*?branchReadyRef[\s\S]*?messagesRef\.current\.includes\(msg\)[\s\S]*?handleSandboxSetInputText\(text\)/);
  assert.doesNotMatch(pick, /readSandboxGrant|canWriteFromSandbox|handleSend/);
});

test('单消息仅取最新 AI，不破坏历史索引；生成时仅占一个流式槽', () => {
  const a = { role: 'assistant', id: 'a' }, b = { role: 'assistant', id: 'b' }, u = { role: 'user', id: 'u' };
  const history = Object.freeze([a, u, b, u]);
  assert.deepEqual(getTavernDisplayRows(history, 1, true, false), [{ message: b, index: 2 }]);
  assert.deepEqual(getTavernDisplayRows(history, 40, true, true), []);
  assert.deepEqual(getTavernDisplayRows([u], 40, true, false), []);
  assert.deepEqual(getTavernDisplayRows(history, 2, false, true).map(x => x.index), [2, 3]);
  assert.equal(history.length, 4);
  assert.match(chat, /getTavernDisplayRows\(messages, visibleHistoryCount, singleFocus, isLoading\)/);
  assert.match(chat, /isLoading \? \(\s*<TavernStreamingBubble/);
  assert.match(chat, /const singleFocus = chatDisplayMode === 'single';/);
  assert.match(chat, /previewMessage=\{singleFocus[\s\S]*?messages\.find/);
  assert.doesNotMatch(read('src/core/tavern/tavernCardThemes.ts'), /tavern-msg-row:not\(:last-of-type\)/);
});

test('键盘横竖屏独立学习基线，首次旋转与原生事件优先可回放', () => {
  const track = createKeyboardViewportTracker();
  assert.equal(track('portrait', 780, false), false);
  assert.equal(track('portrait', 470, true), true);
  assert.equal(track('landscape', 200, true), true);
  assert.equal(track('landscape', 360, true), false);
  assert.equal(track('landscape', 195, true), true);
  assert.equal(track('portrait', 780, true), false);
  assert.equal(track('portrait', 780, false, true), true);
  assert.equal(track('portrait', 470, true, false), false);
  assert.match(read('src/App.tsx'), /trackKeyboard\(getOrientation\(\), height, isTouchDevice && isTextEntryFocused\(\), nativeKeyboardShown\)/);
});

test('旧 WebView 的匹配输入间距独立于 :has，普通正文断词不占用 pre/table 横滚', () => {
  assert.match(matchCss, /(?:^|\n)\.keyboard-open \.match-chat\s*\{\s*padding-bottom:\s*env\(safe-area-inset-bottom, 0px\)/);
  assert.match(message, /data-tavern-original-prose[\s\S]*?\[overflow-wrap:anywhere\]/);
  assert.match(indexCss, /\[data-tavern-original-prose\] :is\(pre, table\) \{ overflow-wrap: normal/);
});

test('分支、衣橱和译文前背景成对绑定，原文主题选择器不会染到译文', () => {
  const wardrobe = read('src/components/femboy/WardrobeDiaryTab.tsx');
  const skin = read('src/core/tavern/tavernCardThemes.ts');
  assert.match(chat, /tavern-branch-banner/);
  assert.match(indexCss, /\.tavern-branch-banner \{ color: var\(--ink\); background: var\(--surface-strong\)/);
  assert.match(wardrobe, /grid-cols-4[^\n]*bg-\[var\(--surface\)\]/);
  assert.match(wardrobe, /bg-\[var\(--surface\)\][^\n]*text-\[var\(--ink-secondary\)\][^\n]*衣橱|bg-\[var\(--surface\)\][^\n]*衣橱[^\n]*text-\[var\(--ink-secondary\)\]/);
  assert.match(skin, /\[data-tavern-original-prose\] \.text-slate-800/);
  assert.doesNotMatch(skin, /scopedMessages\('ai', ' \.text-slate-800'\)/);
  assert.match(message, /data-tavern-translation className="tavern-translation/);
  assert.match(themeCss, /neon[^\n]*\.tavern-translation \{ background: var\(--surface-strong\); color: var\(--ink\)/);
  const luminance = (hex) => hex.match(/../g).map((c) => parseInt(c, 16) / 255)
    .map((c) => c <= .04045 ? c / 12.92 : ((c + .055) / 1.055) ** 2.4)
    .reduce((sum, c, i) => sum + c * [.2126, .7152, .0722][i], 0);
  const neon = themeCss.match(/html\[data-theme="neon"\] \{([\s\S]*?)\}/)[1];
  const color = (name) => neon.match(new RegExp('--' + name + ': #([0-9a-f]{6})'))[1];
  const contrast = (a,b) => (Math.max(luminance(a),luminance(b)) + .05) / (Math.min(luminance(a),luminance(b)) + .05);
  assert.ok(contrast(color('surface-strong'), color('ink')) >= 4.5);
  assert.ok(contrast(color('surface-strong'), color('ink-secondary')) >= 4.5);
});

test('Tailwind v3 实际编译生成两种补齐的工具类', async () => {
  const result = await postcss([tailwindcss({ ...tailwindConfig,
    content: [{ raw: '<div class="backdrop-blur-xs shadow-2xs shadow-xs bg-white/95"></div>', extension: 'html' }],
  })]).process('@tailwind utilities;', { from: undefined });
  assert.match(result.css, /\.backdrop-blur-xs\s*\{[^}]*blur\(2px\)/);
  assert.match(result.css, /\.shadow-2xs\s*\{[^}]*--tw-shadow:/);
  assert.match(result.css, /\.shadow-xs\s*\{/);
  assert.match(result.css, /\.bg-white\\\/95\s*\{/);
});

test('保留移动端顶栏 / 底栏契约及状态栏文本约束', () => {
  assert.match(chat, /data-tavern-header-actions="slim"/);
  assert.match(chat, /data-composer-row="slim"/);
  assert.ok(!chat.includes('好感'));
});

test('匹配图库与图片预览实际挂载：急停可点击，Escape 只关闭上层，焦点归还', async (t) => {
  const { Window } = await import('happy-dom');
  const win = new Window({ settings: { disableJavaScriptEvaluation: true } });
  const overrides = { window: win, document: win.document, HTMLElement: win.HTMLElement, IS_REACT_ACT_ENVIRONMENT: true };
  const previous = Object.fromEntries(Object.keys(overrides).map(key => [key, globalThis[key]]));
  Object.assign(globalThis, overrides);
  const require = createRequire(import.meta.url);
  const React = require('react'), { createRoot } = require('react-dom/client');
  const { outputFiles } = await build({
    stdin: { contents: 'export { MatchModal } from "./src/components/match/MatchModal"; export { handleEscape, backStack } from "./src/core/platform/overlayBack";', resolveDir: process.cwd() },
    write: false, bundle: true, format: 'cjs', platform: 'node', external: ['react', 'react-dom', '@capacitor/app'],
  });
  const module = { exports: {} };
  new Function('module', 'exports', 'require', outputFiles[0].text)(module, module.exports, require);
  const { MatchModal, handleEscape, backStack } = module.exports;
  const host = document.createElement('div');
  const stop = document.createElement('button');
  stop.dataset.globalEmergencyStop = '';
  document.body.append(host, stop);
  const root = createRoot(host);
  t.after(async () => { await React.act(async () => root.unmount()); Object.assign(globalThis, previous); await win.close(); });
  const calls = [];
  stop.addEventListener('click', () => calls.push('stop'));
  function Fixture() {
    const [open, setOpen] = React.useState(false);
    const [imageOpen, setImageOpen] = React.useState(false);
    return React.createElement(React.Fragment, null,
      React.createElement('button', { id: 'open', onClick: () => setOpen(true) }),
      open && React.createElement(MatchModal, { className: 'match-library', label: '图库', theme: 'dark', onClose: () => { calls.push('gallery'); setOpen(false); } },
        React.createElement('button', { id: 'image', onClick: () => setImageOpen(true) })),
      imageOpen && React.createElement(MatchModal, { className: 'match-image-viewer', label: '图片', theme: 'dark', kind: 'image', onClose: () => { calls.push('image'); setImageOpen(false); } }),
    );
  }
  await React.act(async () => root.render(React.createElement(Fixture)));
  const opener = host.querySelector('#open');
  opener.focus();
  await React.act(async () => opener.click());
  const gallery = document.querySelector('[aria-label="图库"]');
  assert.equal(gallery.parentElement.parentElement, document.body);
  assert.equal(document.activeElement, gallery);
  const imageTrigger = gallery.querySelector('#image');
  imageTrigger.focus();
  await React.act(async () => imageTrigger.click());
  assert.equal(backStack.size, 2);
  assert.equal(document.activeElement.getAttribute('aria-label'), '图片');
  stop.click(); // Simulates the pointer callback only; never drives actual hardware.
  assert.equal(document.querySelectorAll('[role="dialog"]').length, 2);
  await React.act(async () => { assert.equal(handleEscape(), true); });
  assert.equal(document.activeElement, imageTrigger);
  assert.equal(document.querySelectorAll('[role="dialog"]').length, 1);
  await React.act(async () => gallery.parentElement.click());
  assert.equal(document.activeElement, opener);
  assert.equal(backStack.size, 0);
  assert.deepEqual(calls, ['stop', 'image', 'gallery']);
});

test('原生选项在未授权卡可填草稿，旧卡/旧分支/不在消息列表的选项无效', () => {
  const pick = chat.match(/onPickNativeOption=\{\(text\) => \{([\s\S]*?)\}\}/)[1];
  const msg = { role: 'assistant' }, activeCard = { id: 'a' };
  const card = { current: 'a' }, branch = { current: { activeSessionId: 'b' } };
  const source = { current: [msg] }, ready = { current: true };
  const writes = [];
  const invoke = new Function('activeCardIdRef', 'activeCard', 'branchLibraryRef', 'sandboxBranchId', 'branchReadyRef', 'msg', 'messagesRef', 'handleSandboxSetInputText', 'text', pick);
  const click = () => invoke(card, activeCard, branch, 'b', ready, msg, source, (value) => writes.push(value), '选项 A');
  click();
  branch.current.activeSessionId = 'other'; click();
  branch.current.activeSessionId = 'b'; card.current = 'old'; click();
  card.current = 'a'; source.current = []; click();
  assert.deepEqual(writes, ['选项 A']);
});
