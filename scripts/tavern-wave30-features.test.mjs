import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import esbuild from 'esbuild';

const ROOT = process.cwd();

async function loadBundledModule(relPath) {
  const abs = path.resolve(ROOT, relPath);
  const res = await esbuild.build({
    entryPoints: [abs],
    bundle: true,
    write: false,
    format: 'esm',
    platform: 'node',
    target: 'es2022',
    logLevel: 'silent',
  });
  const code = res.outputFiles[0].text;
  const dataUrl = `data:text/javascript;base64,${Buffer.from(code, 'utf8').toString('base64')}`;
  return import(dataUrl);
}

function createMemoryStorage() {
  const map = new Map();
  return {
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => { map.set(k, String(v)); },
    removeItem: (k) => { map.delete(k); },
    clear: () => { map.clear(); },
  };
}

test('Wave 30 #1 & #2: Hardware Audit Log ring-buffer persistence & Tavern Fullscreen state bridge', async () => {
  globalThis.localStorage = createMemoryStorage();
  const hw = await loadBundledModule('src/core/tavern/tavernHardwareAuditLog.ts');

  const updates = [];
  const unsub = hw.subscribeTavernHardwareAuditLogs((logs) => updates.push(logs.length));
  assert.equal(hw.loadTavernHardwareAuditLogs().length, 0);

  hw.recordTavernHardwareAuditLog({
    source: 'shock_tag',
    tool: 'set_ems_strength',
    label: '⚡ AB 18档 · 5s',
    summary: '已发送微脉冲',
    ok: true,
    cardName: '莲',
  });
  hw.recordTavernHardwareAuditLog({
    source: 'slash_cmd',
    tool: 'toy_turbo',
    label: '🔒 硬件未授权',
    summary: '未开启硬件授权',
    ok: false,
    cardName: '莲',
  });

  const logs = hw.loadTavernHardwareAuditLogs();
  assert.equal(logs.length, 2);
  assert.equal(logs[0].source, 'slash_cmd');
  assert.equal(logs[0].ok, false);
  assert.equal(logs[1].source, 'shock_tag');
  assert.equal(logs[1].ok, true);
  assert.ok(updates[updates.length - 1] === 2);

  hw.clearTavernHardwareAuditLogs();
  assert.equal(hw.loadTavernHardwareAuditLogs().length, 0);
  unsub();

  // Fullscreen toggle state
  assert.equal(hw.isTavernFullscreenActive(), false);
  hw.setTavernFullscreenActive(true);
  assert.equal(hw.isTavernFullscreenActive(), true);
  hw.setTavernFullscreenActive(false);
  assert.equal(hw.isTavernFullscreenActive(), false);

  // Data Maid whitelist check
  const maidSrc = fs.readFileSync(path.resolve(ROOT, 'src/core/tavern/tavernDataMaid.ts'), 'utf8');
  assert.ok(maidSrc.includes('ycy_tavern_hw_audit_v1'), 'Data Maid must whitelist hardware audit log key');
  assert.ok(maidSrc.includes('ycy_tavern_pinned_chats_v1'), 'Data Maid must whitelist pinned chats key');
});

test('Wave 30 #3: Recent & Pinned Chats aggregation, sorting & pin toggling', async () => {
  globalThis.localStorage = createMemoryStorage();
  const rc = await loadBundledModule('src/core/tavern/tavernRecentChats.ts');

  const cards = [
    { id: 'c_old', name: '旧友', avatar: 'A', tag: '日常', firstMessage: '你好', createdAt: 1000 },
    { id: 'c_new', name: '新欢', avatar: 'B', tag: '奇幻', firstMessage: '欢迎', createdAt: 2000 },
    { id: 'c_idle', name: '未开聊', avatar: 'C', tag: '校园', firstMessage: '初次见面', createdAt: 3000 },
  ];

  const sessions = {
    c_old: [
      { role: 'assistant', content: '你好', timestamp: 1000 },
      { role: 'user', content: '今天下雨了', timestamp: 5000 },
    ],
    c_new: [
      { role: 'assistant', content: '欢迎', timestamp: 2000 },
      { role: 'user', content: '出发吧', timestamp: 9000 },
      { role: 'assistant', content: '我们前往星辉城。', timestamp: 9500 },
    ],
    c_idle: [
      { role: 'assistant', content: '初次见面', timestamp: 3000 },
    ],
  };

  // Pin c_old -> must rank above c_new even though c_new has newer timestamp; c_idle excluded
  const pinRes = rc.togglePinnedTavernChatCard('c_old');
  assert.equal(pinRes.pinned, true);

  const items = await rc.buildRecentTavernChatsAsync(cards, async (id) => sessions[id] || []);
  assert.deepEqual(items.map((i) => i.cardId), ['c_old', 'c_new']);
  assert.equal(items[0].pinned, true);
  assert.equal(items[0].lastMessageRole, 'user');
  assert.equal(items[1].messageCount, 3);
  assert.ok(items[1].lastMessagePreview.includes('星辉城'));

  // Unpin c_old -> c_new ranks first
  const unpinRes = rc.togglePinnedTavernChatCard('c_old');
  assert.equal(unpinRes.pinned, false);
  const itemsAfter = await rc.buildRecentTavernChatsAsync(cards, async (id) => sessions[id] || []);
  assert.deepEqual(itemsAfter.map((i) => i.cardId), ['c_new', 'c_old']);
});

test('Wave 30 #5: Macro Browser catalog completeness & live sandbox evaluation', async () => {
  const macros = await loadBundledModule('src/core/tavern/tavernMacros.ts');

  assert.ok(Array.isArray(macros.TAVERN_MACRO_CATALOG));
  assert.ok(macros.TAVERN_MACRO_CATALOG.length >= 28, 'Macro catalog must include full Macros 2.0 set');

  const ctx = {
    char: '莲',
    user: '旅人',
    persona: '银月见习骑士',
    description: '冷峻的副官',
    personality: '克制',
    scenario: '雨夜书房',
    lastMessage: '请进。',
    lastUserMessage: '我来了',
    lastCharMessage: '请进。',
    lastMessageId: 4,
    variables: { mood: '平静' },
    outlets: { rules: '保持低语' },
  };

  for (const entry of macros.TAVERN_MACRO_CATALOG) {
    assert.ok(entry.syntax && entry.insertText && entry.sampleExpr);
    const out = macros.expandTavernMacros(entry.sampleExpr, { ...ctx, variables: { ...ctx.variables } });
    assert.equal(typeof out, 'string');
  }

  assert.equal(macros.expandTavernMacros('{{char}}对{{user}}说：{{? (12 + 8) * 2}}', ctx), '莲对旅人说：40');
});

test('Wave 30 #6: Dynamic video backgrounds, fit mode, and blur normalization', async () => {
  const bg = await loadBundledModule('src/core/tavern/tavernBackgrounds.ts');

  assert.equal(bg.isVideoBackgroundUrl('https://cdn.example.com/rain.mp4'), true);
  assert.equal(bg.isVideoBackgroundUrl('https://cdn.example.com/neon.webm?v=2'), true);
  assert.equal(bg.isVideoBackgroundUrl('data:video/mp4;base64,AAAA'), true);
  assert.equal(bg.isVideoBackgroundUrl('https://cdn.example.com/bg.webp'), false);
  assert.equal(bg.isVideoBackgroundUrl('javascript:alert(1)'), false);

  const normalized = bg.normalizeTavernBackgrounds([
    {
      id: 'bg_vid_1',
      name: '雨夜霓虹',
      category: '街景',
      imageUrl: 'https://cdn.example.com/rain.webm',
      keywords: ['雨夜'],
      fit: 'contain',
      blur: 24,
      overlay: 60,
      createdAt: 1000,
    },
    {
      id: 'bg_bad',
      name: '恶意链接',
      imageUrl: 'javascript:alert(1)',
      keywords: [],
    },
  ]);

  assert.equal(normalized.length, 1);
  assert.equal(normalized[0].fit, 'contain');
  assert.equal(normalized[0].blur, 16, 'blur must clamp to 0..16');
});

test('Wave 30 UI & Safety contracts across App, TavernView, CardsTab, DiagCard, Modals & ChatTab', () => {
  const appSrc = fs.readFileSync(path.resolve(ROOT, 'src/App.tsx'), 'utf8');
  assert.ok(appSrc.includes('TAVERN_FULLSCREEN_CHANGED_EVENT'), 'App.tsx must listen to tavern fullscreen events');
  assert.ok(appSrc.includes('hideAppChromeForTavernFullscreen'), 'App.tsx must hide top bar & bottom dock in tavern fullscreen');

  const viewSrc = fs.readFileSync(path.resolve(ROOT, 'src/views/TavernView.tsx'), 'utf8');
  assert.ok(viewSrc.includes('TAVERN_FULLSCREEN_CHANGED_EVENT'), 'TavernView must hide subnav in tavern fullscreen');

  const diagSrc = fs.readFileSync(path.resolve(ROOT, 'src/components/tavern/TavernHardwareDiagCard.tsx'), 'utf8');
  assert.ok(diagSrc.includes('subscribeTavernHardwareAuditLogs'), 'TavernHardwareDiagCard must render live hardware audit logs');
  assert.ok(diagSrc.includes('clearTavernHardwareAuditLogs'), 'TavernHardwareDiagCard must allow clearing audit logs');

  const cardsSrc = fs.readFileSync(path.resolve(ROOT, 'src/components/tavern/TavernCardsTab.tsx'), 'utf8') + '\n' + fs.readFileSync(path.resolve(ROOT, 'src/components/tavern/TavernCardManagementBars.tsx'), 'utf8');
  assert.ok(cardsSrc.includes('buildRecentTavernChatsAsync'), 'TavernCardsTab must render Recent & Pinned Chats hub');
  assert.ok(cardsSrc.includes('⭐ 批量星标'), 'TavernCardsTab must support batch starring cards');
  assert.ok(cardsSrc.includes('批量绑世界书'), 'TavernCardsTab must support batch binding worldbooks');
  assert.ok(cardsSrc.includes('buildPersonaPresetFromCard'), 'TavernCardsTab must support converting cards to player persona');

  const modalsSrc = fs.readFileSync(path.resolve(ROOT, 'src/components/tavern/TavernChatToolsModals.tsx'), 'utf8')
    + '\n' + fs.readFileSync(path.resolve(ROOT, 'src/components/tavern/TavernVisualToolsModals.tsx'), 'utf8')
    + '\n' + fs.readFileSync(path.resolve(ROOT, 'src/components/tavern/TavernWallpaperModal.tsx'), 'utf8')
    + '\n' + fs.readFileSync(path.resolve(ROOT, 'src/components/tavern/TavernReferenceModals.tsx'), 'utf8');
  assert.ok(modalsSrc.includes('export const TavernMacroBrowserModal'), 'TavernChatToolsModals must export TavernMacroBrowserModal');
  assert.ok(modalsSrc.includes('export const TavernRecentChatsModal'), 'TavernChatToolsModals must export TavernRecentChatsModal');
  assert.ok(modalsSrc.includes('isVideoBackgroundUrl'), 'TavernWallpaperModal must support animated video wallpapers');

  const chatSrc = fs.readFileSync(path.resolve(ROOT, 'src/components/tavern/TavernChatTab.tsx'), 'utf8');
  assert.equal(chatSrc.includes('好感'), false, 'TavernChatTab.tsx must never contain 好感');
  const emergencySrc = fs.readFileSync(path.resolve(ROOT, 'src/components/EmergencyStopBtn.tsx'), 'utf8');
  assert.ok(emergencySrc.includes('data-tavern-fullscreen-pill="true"'), 'App-owned emergency control renders the compact fullscreen pill');
  assert.ok(appSrc.includes('compact={hideAppChromeForTavernFullscreen}'));
  assert.ok(!chatSrc.includes('data-tavern-fullscreen-pill="true"'), 'only one fullscreen emergency control');
  assert.ok(chatSrc.includes('showMacroBrowserModal'), 'TavernChatTab must wire TavernMacroBrowserModal');
  assert.ok(chatSrc.includes('showRecentChatsModal'), 'TavernChatTab must wire TavernRecentChatsModal');
  assert.ok(chatSrc.includes('isVideoBackgroundUrl(visibleSceneWallpaper)'), 'TavernChatTab must render <video> for dynamic wallpapers');
});
