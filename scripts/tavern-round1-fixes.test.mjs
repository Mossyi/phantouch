import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { build } from 'esbuild';

const read = (file) => readFileSync(new URL('../' + file, import.meta.url), 'utf8');
const ui = (name) => read('src/components/tavern/' + name + '.tsx');
const chat = (ui('TavernChatTab') + '\n' + ui('TavernChatModalsHost'));
const modals = ui('TavernChatToolsModals') + '\n' + ui('TavernVisualToolsModals') + '\n' + ui('TavernWallpaperModal') + '\n' + ui('TavernReferenceModals');
const cards = ui('TavernCardsTab');
const message = ui('TavernMessageItem');
const memo = new Map();
const load = (name, root = 'src/core/tavern/') => {
  const path = root + name + '.ts';
  if (!memo.has(path)) memo.set(path, build({
    entryPoints: [path], bundle: true, write: false, format: 'esm', platform: 'node', logLevel: 'silent',
  }).then(({ outputFiles }) => import('data:text/javascript;base64,' + Buffer.from(outputFiles[0].text).toString('base64'))));
  return memo.get(path);
};

async function storage(fn) {
  const descriptor = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  const memory = new Map();
  let fail = false;
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: {
    get length() { return memory.size; },
    key: (i) => [...memory.keys()][i] ?? null, getItem: (k) => memory.get(k) ?? null,
    setItem: (k, v) => { if (fail) throw Error('quota'); memory.set(k, String(v)); },
    removeItem: (k) => memory.delete(k),
  } });
  try { return await fn(memory, () => { fail = true; }); }
  finally {
    if (descriptor) Object.defineProperty(globalThis, 'localStorage', descriptor);
    else delete globalThis.localStorage;
  }
}
function section(text, from, to) {
  const start = text.indexOf(from);
  const end = text.indexOf(to, start + from.length);
  assert.ok(start >= 0 && end > start, from);
  return text.slice(start, end);
}

test('#1 App owns one fullscreen emergency portal above its overlays', () => {
  const app = read('src/App.tsx');
  const emergency = read('src/components/EmergencyStopBtn.tsx');
  assert.match(app, /<FloatingEmergencyStop\s+compact=\{hideAppChromeForTavernFullscreen\}/);
  assert.doesNotMatch(app, /&&\s*<FloatingEmergencyStop/);
  assert.match(emergency, /createPortal\([\s\S]*document\.body/);
  const layer = Number(emergency.match(/data-tavern-fullscreen-pill[^>]+z-\[(\d+)\]/)?.[1]);
  const modalMax = Math.max(...[...modals.matchAll(/z-\[(\d+)\]/g)].map((m) => Number(m[1])));
  const chatMax = Math.max(...[...chat.matchAll(/z-\[(\d+)\]/g)].map((m) => Number(m[1])));
  assert.ok(layer > Math.max(chatMax, modalMax));
  assert.doesNotMatch(chat, /data-tavern-fullscreen-pill|好感/);
  assert.match(chat, /data-tavern-header-actions="slim"/);
  assert.match(chat, /data-composer-row="slim"/);
});

test('#2 both macro previews isolate local, global and persistent writes', () => storage(async (memory) => {
  const api = await load('tavernMacros');
  const locals = { hp: '35' }, globals = { score: '9' };
  let writes = 0;
  const context = { variables: locals, globalVariables: globals, onVariableChange: () => writes++, onGlobalVariableChange: () => writes++ };
  api.previewTavernMacros('{{setvar::hp::0}}{{setglobalvar::score::1}}', context);
  api.previewTavernMacros('{{setglobalvar::new::yes}}', { ...context, globalVariables: undefined });
  assert.deepEqual(locals, { hp: '35' });
  assert.deepEqual(globals, { score: '9' });
  assert.equal(writes, 0);
  assert.equal(memory.size, 0);
  assert.equal((modals.match(/previewTavernMacros\(/g) || []).length, 2);
}));

test('#3 deletion needs a visible exact ID or a unique exact title', async () => {
  const db = await load('tavernDataBank');
  const docs = [{ id: 'note_one', title: 'Shared note' }, { id: 'note_two', title: 'Shared note' }];
  assert.equal(db.findExactDataBankDocForDeletion(docs, 'Shared'), undefined);
  assert.equal(db.findExactDataBankDocForDeletion(docs, 'Shared note'), undefined);
  assert.equal(db.findExactDataBankDocForDeletion(docs, 'note_two'), docs[1]);
  assert.equal(db.findExactDataBankDocForDeletion(docs.slice(0, 1), 'note_two'), undefined);
  const adapter = section(chat, 'const handleSlashDataBankOp', 'const runAutoQuickReplies');
  assert.match(adapter, /findDataBankDocByQuery\(scopedDocs, q\)/);
  assert.match(adapter, /findExactDataBankDocForDeletion\(scopedDocs, q\)/);
  assert.doesNotMatch(adapter, /DocByQuery\(allDocs/);
});

test('#4 quota failure, document/chunk limits and the original stored records', () => storage(async (_memory, rejectWrites) => {
  const db = await load('tavernDataBank');
  assert.match(db.createTavernDataBankDocChecked('Long', 'x'.repeat(90000) + 'TAIL').error, /160/);
  assert.match(db.createTavernDataBankDocChecked('Long', 'x'.repeat(120001)).error, /120000/);
  const note = db.createTavernDataBankDocChecked('Complete', 'x'.repeat(6000) + 'TAIL').doc;
  assert.ok(note.chunks.at(-1).text.endsWith('TAIL'));
  const full = Array.from({ length: 24 }, (_, i) => ({ ...note, id: 'note_' + i }));
  assert.equal(await db.saveTavernDataBankDocsAsync(full), true);
  assert.equal(await db.saveTavernDataBankDocsAsync([...full, note]), false);
  rejectWrites();
  assert.equal(await db.saveTavernDataBankDocsAsync(full.slice(1)), false);
  assert.equal(db.loadTavernDataBankDocs().length, 24);
  assert.match(chat, /existingIdx < 0 && allDocs\.length >= MAX_DATA_BANK_DOCS/);
  assert.equal((await load('tavernWebScraper')).extractReadableTextFromHtml('x'.repeat(120001)).truncated, true);
}));

test('#5 queued targeted writes preserve other fields and the active card', () => storage(async () => {
  const { TavernStore } = await load('tavernData');
  const store = new TavernStore();
  for (const id of ['round1_a', 'round1_b']) {
    assert.equal(await store.addCardAsync({ ...store.getActiveCard(), id, name: id, hardwareEnchanted: true }), true);
  }
  assert.deepEqual(await Promise.all([
    store.patchCardInPlaceAsync('round1_a', { hardwareEnchanted: false }),
    store.patchCardInPlaceAsync('round1_a', { pinned: true }),
  ]), [true, true]);
  const find = () => store.getCards().find((c) => c.id === 'round1_a');
  assert.equal(find().hardwareEnchanted, false);
  assert.equal(find().pinned, true);
  assert.equal(store.getActiveCard().id, 'round1_b');
  store.saveCardsAsync = async () => false;
  assert.equal(await store.patchCardInPlaceAsync('round1_a', { pinned: false }), false);
  assert.equal(find().pinned, true);
  assert.match(cards, /if \(bulkWriteRef\.current\) return/);
}));

test('#6 full profile can clear settings and normal send snapshots once', () => storage(async () => {
  const api = await load('tavernConnectionProfiles');
  const patch = {};
  let regex = '';
  const profile = api.normalizeConnectionProfile({
    id: 'profile_test', name: 'Test', model: 'model-x', baseUrl: 'https://example.test/v1',
    boundRegexPresetId: 'rx', boundReasoningTemplateId: 'gemma4', boundStoppingStrings: [], boundStartReplyWith: '',
  });
  api.applyConnectionProfileFullSnapshot(profile, {
    applyRegexPreset: (id) => { regex = id; return { presetName: 'RX', enabledCount: 0 }; },
    updateGenerationConfig: (v) => Object.assign(patch, v),
  });
  assert.equal(regex, 'rx');
  assert.deepEqual(patch, { reasoningTemplateId: 'gemma4', customStoppingStrings: [], userPromptBias: '' });
  const turn = section(chat, 'const handleSend = async', 'handleSendRef.current');
  assert.equal((turn.match(/store\.getTavernModelConfig\(/g) || []).length, 1);
  assert.match(turn, /const turnRegex = getTavernProfileRegexScripts\(turnProfile\?\.boundRegexPresetId\)/);
  assert.match(turn, /const turnReasoningConfig = \{ \.\.\.loadTavernReasoningTemplateConfig\(\), .*turnProfile\?\.boundReasoningTemplateId/);
  assert.match(chat, /resolveActiveTavernJailbreakPreset\(jb, effectiveModel\)/);
}));

test('#7 failed or empty embedding fallback retains exact session scope', async () => {
  const db = await load('tavernDataBank');
  const docs = ['a_first', 'a_second'].map((key) => db.createTavernDataBankDoc(key, 'apple orchid apple orchid', {
    scope: 'chat', boundCardIds: ['a'], boundSessionKey: key,
  }));
  assert.equal(db.isDataBankDocActiveForContext(docs[0], 'a'), false);
  for (const embedder of [async () => { throw Error('offline'); }, async () => []]) {
    const result = await db.queryTavernDataBankHybridAsync('apple orchid', 'a', { docsOverride: docs, sessionKey: 'a_first', embedder });
    assert.deepEqual(result.map((hit) => hit.docTitle), ['a_first']);
  }
});

test('#8 a delayed Data Bank callback receives its originating card and session', async () => {
  const slash = await load('tavernSlashCommands');
  let active = 'card_branch_A';
  const pending = slash.executeTavernSlashScript('/delay 20 | /db-add scope=chat name=note content', {
    dataBankCardId: 'card', sessionKey: active, notice() {}, getVariables: () => ({}),
    dataBankOp(_action, _payload, origin) {
      assert.deepEqual(origin, { cardId: 'card', sessionKey: 'card_branch_A' });
      return { ok: origin.sessionKey === active, output: origin.sessionKey === active ? 'saved' : '作用域已变更' };
    },
  });
  active = 'card_branch_B';
  assert.equal((await pending).pipe, '作用域已变更');
  assert.match(chat, /origin\.sessionKey !== sessionKey/);
});

test('#9 accepted video MIME, size, aspect and blur survive normalization', async () => {
  const data = await load('tavernData');
  for (const mime of ['mp4', 'webm', 'ogg']) {
    const url = 'data:video/' + mime + ';base64,AAAA';
    const card = data.normalizeTavernCard({ id: 'round1_video', name: 'Video', sceneWallpaper: url, sceneWallpaperFit: 'contain', sceneWallpaperBlur: 20 });
    assert.equal(card.sceneWallpaper, url);
    assert.equal(card.sceneWallpaperFit, 'contain');
    assert.equal(card.sceneWallpaperBlur, 16);
  }
  assert.equal(data.normalizeSceneWallpaper('data:video/mov;base64,AAAA'), undefined);
  assert.equal(data.normalizeSceneWallpaper('data:video/mp4;base64,A!AA'), undefined);
  assert.equal(data.normalizeSceneWallpaper('data:video/mp4;base64,' + 'AAAA'.repeat(1_333_334)), undefined);
  assert.equal(data.normalizeSceneWallpaper('http://localhost.example.test/x.mp4'), undefined);
  assert.match(modals, /if \(await onSave\(draftUrl/);
});

test('#10 negative phrases do not generate; automatic work cannot abort manual work', async () => {
  const modes = await load('tavernImageModes');
  for (const text of ['别给我发自拍，继续聊。', '不要给我画一张猫', '无需再发自拍', '不需要你发自拍', '何必发自拍？', "Don't send me a selfie", '「发自拍」这句什么意思？']) {
    assert.equal(modes.detectNaturalImagineIntent(text), null, text);
  }
  assert.equal(modes.detectNaturalImagineIntent('发张自拍').mode, 'face');
  assert.equal(modes.detectNaturalImagineIntent('帮我画一张黑猫').freeSubject, '黑猫');
  const imagine = section(chat, 'const handleRunImagine', 'const generateSceneCard');
  assert.match(imagine, /if \(aiImageControllerRef\.current\)/);
  assert.doesNotMatch(imagine, /\.abort\(\)/);
  assert.match(chat, /automatic: true/);
});

test('#11 touch animation and swipe commit use the same actual generation lock', () => {
  assert.match(chat, /const canSwipeMessage = useCallback\(\(\) =>\s*!isLoadingRef\.current && !requestControllerRef\.current/);
  assert.match(chat, /if \(!touch \|\| !canSwipeMessage\(\) \|\| blocksTavernMessageGesture/);
  assert.match(message, /canSwipeMessage\?\.\(\) \?\? !isLoading/);
  assert.match(chat, /canSwipeMessage=\{canSwipeMessage\}/);
});

test('#12 download preserves the original while card visuals await compression and persistence', () => {
  const gallery = section(chat, 'onDownload={(url) => void downloadSceneCard(url)}', 'onDeleteItems={(ids)');
  assert.match(chat, /downloadUrl \|\| m\.flashImage\.url/);
  assert.match(gallery, /compressImageForSession\(url, 580_000\)/);
  assert.match(gallery, /compressImageForSession\(url, 280_000\)/);
  assert.equal((gallery.match(/await store\.patchCardInPlaceAsync/g) || []).length, 2);
  assert.doesNotMatch(gallery, /addCardAsync/);
});

test('#13 invalid command browser input never falls back to sending a chat', async () => {
  const { validateTavernSlashBrowserScript: validate } = await load('tavernSlashCommands');
  for (const script of ['ordinary chat', '/not-a-command', '/roll 1d20 | /not-a-command', '/echo!', '/if true']) {
    assert.ok(validate(script), script);
  }
  assert.equal(validate('/roll 1d20 | /echo {{pipe}}'), undefined);
  const run = section(chat, 'onRunCommand={async', 'onClose={');
  assert.match(run, /executeSlashInput/);
  assert.doesNotMatch(run, /handleSend/);
  assert.match(modals, /if \(error\) setScriptError\(error\)/);
});

test('#14 quick edit preserves ordinary text and unwraps only an actual OOC message', async () => {
  const { unwrapTavernOocMessage: unwrap } = await load('tavernInputFormat');
  assert.equal(unwrap('往后门走 (别开灯)'), '往后门走 (别开灯)');
  assert.equal(unwrap('(OOC: 保留 (括号))', true), '保留 (括号)');
  assert.equal(unwrap('(OOC: 未闭合', true), '(OOC: 未闭合');
  assert.equal(unwrap('(OOC: 普通文本)', false), '(OOC: 普通文本)');
  assert.match(chat, /unwrapTavernOocMessage\(m\.content, m\.isOOC\)/);
});

test('#15 appearance lock reports quota failure and refinement drafts stay independent', () => storage(async (_memory, rejectWrites) => {
  const modes = await load('tavernImageModes');
  const first = modes.saveCardImagePromptChecked('a', { positive: 'x'.repeat(601), negative: ' keep ' });
  assert.equal(first.saved, true);
  assert.equal(first.prompt.positive.length, 600);
  assert.equal(modes.getCardImagePrompt('a').negative, 'keep');
  rejectWrites();
  assert.equal(modes.saveCardImagePromptChecked('a', { positive: 'new' }).saved, false);
  assert.equal(modes.getCardImagePrompt('a').positive, first.prompt.positive);
  assert.match(modals, /promptOverride \?\? composed\.prompt/);
  assert.match(modals, /negativeOverride \?\? composed\.negativePrompt/);
}));

test('#16 system back closes the nested lightbox before the gallery', async () => {
  const { createBackStack } = await load('overlayBack', 'src/core/platform/');
  const stack = createBackStack(), closed = [];
  const gallery = stack.push('overlay', () => { closed.push('gallery'); gallery(); });
  const lightbox = stack.push('overlay', () => { closed.push('lightbox'); lightbox(); });
  stack.handleBack();
  stack.handleBack();
  assert.deepEqual(closed, ['lightbox', 'gallery']);
  assert.match(modals, /useOverlayBack\(\(\) => \{\s*setSlideshowPlaying\(false\);\s*setLightboxIdx\(null\);\s*\}, open && lightboxIdx !== null\)/);
});

test('#17 pins reject overflow, prune deleted IDs and report the actual persisted state', () => storage(async (_memory, rejectWrites) => {
  const pins = await load('tavernRecentChats');
  const ids = Array.from({ length: 20 }, (_, i) => 'card_' + i);
  assert.equal(pins.savePinnedTavernChatCardIds(ids), true);
  assert.ok(pins.togglePinnedTavernChatCard('extra').error);
  assert.deepEqual(pins.loadPinnedTavernChatCardIds(), ids);
  assert.deepEqual(pins.prunePinnedTavernChats(ids.slice(1)), ids.slice(1));
  rejectWrites();
  assert.equal(pins.togglePinnedTavernChatCard('extra').pinned, false);
  assert.ok(pins.togglePinnedTavernChatCard(ids[1]).error);
  assert.equal(pins.loadPinnedTavernChatCardIds().length, 19);
}));

test('#18 document theme selectors apply scoped background, foreground and radius', async () => {
  const { buildCardThemeScopedCss } = await load('tavernCardThemes');
  const css = buildCardThemeScopedCss({ aiBubbleBg: '#101010', aiBubbleText: '#eeeeee', userBubbleBg: '#202020', userBubbleText: '#ffffff', bubbleRadius: 8 });
  assert.match(css, /tavern-document-ai[^{}]*\{[^{}]*background: #101010 !important;[^{}]*color: #eeeeee/i);
  assert.match(css, /tavern-document-user[^{}]*\{[^{}]*background: #202020 !important;[^{}]*color: #ffffff/i);
  assert.match(css, /border-radius: 8px/);
  assert.match(message, /tavern-document-user/);
  assert.match(message, /tavern-document-ai/);
});

test('#19 every streamed Gemma/Harmony tag prefix is hidden while literal code is intact', async () => {
  const { stripThinkingArtifacts } = await load('tavernTextSanitizer');
  for (const token of ['<|channel>thought', '<channel|>', '<|start|>assistant<|channel|>analysis<|message|>', '<|start|>assistant<|channel|>final<|message|>']) {
    for (let length = 2; length < token.length; length++) {
      assert.equal(stripThinkingArtifacts('正常正文' + token.slice(0, length), true), '正常正文', token.slice(0, length));
    }
  }
  const ticks = String.fromCharCode(96);
  assert.equal(stripThinkingArtifacts('正文 ' + ticks + '<|channel>thou' + ticks, true), '正文 ' + ticks + '<|channel>thou' + ticks);
  assert.equal(stripThinkingArtifacts('正文 <|channel>thunder', true), '正文 <|channel>thunder');
});

test('#20 fold ordinary and immersive old prose without hiding interaction or HTML sandbox', () => {
  assert.match(message, /messageDepth >= 2 && !searchQuery\.trim\(\) && length > 1200/);
  assert.match(message, /wrapProse=\{wrapOldProse\}/);
  assert.match(message, /&& wrapOldProse\(/);
  assert.match(ui('ImmersiveStoryCard'), /wrapProse\(prose, view\.body\.length\)[\s\S]*className="story-sections"/);
  assert.doesNotMatch(section(message, ') : showSandboxHtml', ') : msg.content'), /wrapOldProse/);
  assert.match(((ui('TavernApiTab') + '\n' + ui('TavernApiAdvancedModelSection')) + '\n' + ui('TavernApiGenerationSection')), /HTML 沙盒卡除外/);
});
