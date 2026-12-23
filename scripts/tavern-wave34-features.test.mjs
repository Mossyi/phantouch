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

function withMockLocalStorage(fn) {
  const store = new Map();
  const prev = globalThis.localStorage;
  globalThis.localStorage = {
    get length() { return store.size; },
    key: (i) => Array.from(store.keys())[i] ?? null,
    getItem: (k) => (store.has(k) ? store.get(k) : null),
    setItem: (k, v) => { store.set(String(k), String(v)); },
    removeItem: (k) => { store.delete(String(k)); },
    clear: () => { store.clear(); },
  };
  try {
    return fn(store);
  } finally {
    if (prev === undefined) delete globalThis.localStorage;
    else globalThis.localStorage = prev;
  }
}

test('Wave 34 #2: Rich document parser extracts DOCX, EPUB, HTML & PDF text cleanly', async () => {
  const parser = await loadBundledModule('src/core/tavern/tavernRichDocParser.ts');
  const zipUtils = await loadBundledModule('src/core/tavern/zipAndPngUtils.ts');
  const attMod = await loadBundledModule('src/core/tavern/tavernTextAttachments.ts');

  assert.equal(attMod.isSupportedTavernTextAttachment({ name: 'lore.docx' }), true);
  assert.equal(attMod.isSupportedTavernTextAttachment({ name: 'novel.epub' }), true);
  assert.equal(attMod.isSupportedTavernTextAttachment({ name: 'guide.pdf' }), true);
  assert.equal(attMod.isSupportedTavernTextAttachment({ name: 'wiki.html' }), true);

  // HTML extraction
  const htmlOut = parser.extractTextFromHtmlString(
    '<html><head><style>.x{color:red}</style><script>alert(1)</script></head><body><h1>夜城设定</h1><p>第一段 &amp; 秘密</p></body></html>',
  );
  assert.match(htmlOut, /夜城设定/);
  assert.match(htmlOut, /第一段 & 秘密/);
  assert.doesNotMatch(htmlOut, /alert\(1\)/);

  // DOCX extraction via pure JS zip
  const enc = (s) => new TextEncoder().encode(s);
  const docxXml = '<?xml version="1.0"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body><w:p><w:r><w:t>星港法则</w:t></w:r></w:p><w:p><w:r><w:t>禁止夜间航行</w:t></w:r></w:p></w:body></w:document>';
  const docxBytes = zipUtils.buildZipBytes([{ path: 'word/document.xml', data: enc(docxXml) }]);
  const docxRes = await parser.extractTextFromDocxBuffer(docxBytes.buffer.slice(docxBytes.byteOffset, docxBytes.byteOffset + docxBytes.byteLength));
  assert.equal(docxRes.kind, 'docx');
  assert.match(docxRes.text, /星港法则/);
  assert.match(docxRes.text, /禁止夜间航行/);

  // EPUB extraction following OPF spine order
  const containerXml = '<?xml version="1.0"?><container><rootfiles><rootfile full-path="OEBPS/content.opf"/></rootfiles></container>';
  const opfXml = '<package><manifest><item id="c2" href="ch2.xhtml" media-type="application/xhtml+xml"/><item id="c1" href="ch1.xhtml" media-type="application/xhtml+xml"/></manifest><spine><itemref idref="c1"/><itemref idref="c2"/></spine></package>';
  const epubBytes = zipUtils.buildZipBytes([
    { path: 'META-INF/container.xml', data: enc(containerXml) },
    { path: 'OEBPS/content.opf', data: enc(opfXml) },
    { path: 'OEBPS/ch1.xhtml', data: enc('<html><body><p>第一章：启程</p></body></html>') },
    { path: 'OEBPS/ch2.xhtml', data: enc('<html><body><p>第二章：重逢</p></body></html>') },
  ]);
  const epubRes = await parser.extractTextFromEpubBuffer(epubBytes.buffer.slice(epubBytes.byteOffset, epubBytes.byteOffset + epubBytes.byteLength));
  assert.equal(epubRes.kind, 'epub');
  assert.ok(epubRes.text.indexOf('第一章') < epubRes.text.indexOf('第二章'), 'EPUB chapters must follow OPF spine order');

  // Uncompressed PDF text extraction & encrypted PDF rejection
  const minimalPdf = enc('%PDF-1.4\n1 0 obj << /Length 44 >> stream\nBT /F1 12 Tf (Hello Tavern Lore) Tj ET\nendstream endobj\n%%EOF');
  const pdfRes = await parser.extractTextFromPdfBuffer(minimalPdf.buffer);
  assert.equal(pdfRes.kind, 'pdf');
  assert.match(pdfRes.text, /Hello Tavern Lore/);

  const encryptedPdf = enc('%PDF-1.4\n/Encrypt 2 0 R\n%%EOF');
  await assert.rejects(() => parser.extractTextFromPdfBuffer(encryptedPdf.buffer), /加密/);
});

test('Wave 34 #6: Data Bank slash commands /db-update, /db-enable, /db-disable execute cleanly', async () => {
  const slash = await loadBundledModule('src/core/tavern/tavernSlashCommands.ts');
  const cmdNames = new Set(slash.TAVERN_SLASH_COMMAND_CATALOG.map((c) => c.name));
  assert.ok(cmdNames.has('db-update'));
  assert.ok(cmdNames.has('db-enable'));
  assert.ok(cmdNames.has('db-disable'));

  const calls = [];
  const host = {
    sessionKey: 'card_1_main',
    dataBankCardId: 'card_1',
    getVariables: () => ({}),
    updateVariables: () => {},
    notice: () => {},
    sendMessage: () => {},
    insertSystemNote: () => {},
    dataBankOp: async (action, payload, origin) => {
      calls.push({ action, payload, origin });
      return { ok: true, output: `OK:${action}:${payload.name || payload.query}` };
    },
  };

  await slash.executeTavernSlashScript('/db-update append=true name="主线笔记" 新剧情推进', host);
  await slash.executeTavernSlashScript('/db-disable 主线笔记', host);
  await slash.executeTavernSlashScript('/db-enable 主线笔记', host);

  assert.equal(calls.length, 3);
  assert.deepEqual(calls[0].action, 'update');
  assert.equal(calls[0].payload.append, true);
  assert.equal(calls[0].payload.name, '主线笔记');
  assert.equal(calls[0].payload.content, '新剧情推进');
  assert.equal(calls[1].action, 'disable');
  assert.equal(calls[1].payload.query, '主线笔记');
  assert.equal(calls[2].action, 'enable');
  assert.equal(calls[2].payload.query, '主线笔记');
});

test('Wave 34 #1 & #3 & #4 & #7 & #8: Tag folders, caption refineMode, group queue, shock toast & WI batch props', async () => {
  const tagMod = await loadBundledModule('src/core/tavern/tavernTagManager.ts');
  const capMod = await loadBundledModule('src/core/tavern/tavernImageCaption.ts');
  const queueMod = await loadBundledModule('src/components/tavern/TavernGroupQueueBar.tsx');
  const auditMod = await loadBundledModule('src/core/tavern/tavernHardwareAuditLog.ts');
  const wbMod = await loadBundledModule('src/core/tavern/tavernWorldbooks.ts');

  // #1 Character Tag Folders
  withMockLocalStorage(() => {
    let styles = tagMod.saveTavernTagStyle('赛博朋克', { color: 'sky', folderType: 'open' });
    styles = tagMod.setTavernTagFolderType('已归档', 'closed');
    assert.equal(styles['赛博朋克'].folderType, 'open');
    assert.equal(styles['已归档'].folderType, 'closed');

    const grouped = tagMod.groupCardsIntoTagFolders([
      { id: 'c1', tag: '赛博朋克', tags: ['赛博朋克'] },
      { id: 'c2', tag: '已归档', tags: ['已归档'] },
      { id: 'c3', tag: '日常', tags: ['日常'] },
    ], styles);
    assert.equal(grouped.folders.length, 2);
    assert.equal(grouped.ungroupedCards.length, 1);
    assert.equal(grouped.ungroupedCards[0].id, 'c3');
  });

  // #3 Image caption refineMode persistence
  withMockLocalStorage(() => {
    const saved = capMod.saveTavernImageCaptionConfig({ refineMode: true });
    assert.equal(saved.refineMode, true);
    assert.equal(capMod.loadTavernImageCaptionConfig().refineMode, true);
  });

  // #4 Group speaker queue preview (pin jump-in, skip, mute, round-robin)
  const members = [
    { id: 'a', name: 'Alice' },
    { id: 'b', name: 'Bob' },
    { id: 'c', name: 'Carol' },
    { id: 'd', name: 'Dave' },
  ];
  const queue = queueMod.computeGroupSpeakerQueuePreview({
    participants: members,
    mutedIds: ['d'],
    pinnedOrderIds: ['c'],
    skippedIds: ['a'],
    lastSpeakerCardId: 'a',
  });
  assert.deepEqual(queue.map((q) => q.card.id), ['c', 'b', 'a']);
  assert.equal(queue[0].slotIndex, 1);
  assert.equal(queue[0].isPinned, true);
  assert.equal(queue[1].slotIndex, 2);
  assert.equal(queue[2].isSkipped, true);
  assert.equal(queue[2].slotIndex, 0);

  // #7 ShockActionToast live subscription (no historical replay)
  withMockLocalStorage(() => {
    auditMod.recordTavernHardwareAuditLog({ source: 'tool_call', tool: 'wave', label: '旧记录', summary: 'old', ok: true });
    const liveEvents = [];
    const unsub = auditMod.subscribeTavernHardwareActionToast((e) => liveEvents.push(e));
    assert.equal(liveEvents.length, 0);
    auditMod.recordTavernHardwareAuditLog({ source: 'shock_tag', tool: 'ems', label: '脉冲', summary: 'A通道 15%', ok: true });
    unsub();
    assert.equal(liveEvents.length, 1);
    assert.equal(liveEvents[0].summary, 'A通道 15%');
  });

  // #8 Worldbook multi-select batch property patch
  const wbEntries = [
    wbMod.createTavernWorldbookEntry({ name: '条目1', keywords: ['a'], content: 'c1', priority: 10 }),
    { ...wbMod.createTavernWorldbookEntry({ name: '条目2', keywords: ['b'], content: 'c2', priority: 20 }), sticky: 3 },
  ];
  const patched = wbMod.applyWorldbookBatchPropertyPatch(
    wbEntries,
    new Set([wbEntries[0].id]),
    { position: 'in_chat', depth: 4, probability: 80, sticky: 2, cooldown: 5, delay: 1 },
  );
  assert.equal(patched.updatedCount, 1);
  assert.equal(patched.entries[0].position, 'in_chat');
  assert.equal(patched.entries[0].depth, 4);
  assert.equal(patched.entries[0].probability, 80);
  assert.equal(patched.entries[0].sticky, 2);
  assert.equal(patched.entries[0].cooldown, 5);
  assert.equal(patched.entries[0].delay, 1);
  assert.equal(patched.entries[1].sticky, 3);
  assert.equal(patched.entries[1].position, wbEntries[1].position);
});

test('Wave 34 #5: Vector memory summarizeBeforeEmbed config & batch fallback behavior', async () => {
  const vecMod = await loadBundledModule('src/core/tavern/tavernVectorMemory.ts');
  const norm = vecMod.normalizeTavernVectorConfig({
    summarizeBeforeEmbed: true,
    summarizeThreshold: 100,
    summarizePrompt: '只提炼事件事实',
  });
  assert.equal(norm.summarizeBeforeEmbed, true);
  assert.equal(norm.summarizeThreshold, 100);
  assert.equal(norm.summarizePrompt, '只提炼事件事实');

  const embeddedInputs = [];
  let sumCalls = 0;
  const msgs = [
    { id: 'm1', role: 'user', content: '短消息测试内容超过六个字符' },
    { id: 'm2', role: 'assistant', content: '很长的剧情描写。'.repeat(20) },
    { id: 'm3', role: 'assistant', content: '另一段超长剧情描写触发失败回退。'.repeat(15) },
  ];
  const res = await vecMod.vectorizeChatMessagesBatch(
    'card_wave34',
    msgs,
    norm,
    undefined,
    undefined,
    {
      summarizeFn: async (text) => {
        sumCalls += 1;
        if (text.includes('失败回退')) throw new Error('summary failed');
        return '提炼后的核心事件摘要文本';
      },
      embedFn: async (texts) => {
        embeddedInputs.push(...texts);
        return texts.map(() => [0.1, 0.2, 0.3]);
      },
    },
  );
  assert.equal(sumCalls, 2);
  assert.equal(res.summarizedCount, 1);
  assert.equal(res.newlyEmbedded, 3);
  assert.ok(embeddedInputs.includes('提炼后的核心事件摘要文本'));
});

test('Wave 34 #9 & invariants: Slim layout markers, forbidden word check, ShockActionToast portal & lazy chunks', () => {
  const chatSrc = (fs.readFileSync(path.resolve(ROOT, 'src/components/tavern/TavernChatTab.tsx'), 'utf8') + '\n' + fs.readFileSync(path.resolve(ROOT, 'src/components/tavern/TavernChatModalsHost.tsx'), 'utf8'));
  const appSrc = fs.readFileSync(path.resolve(ROOT, 'src/App.tsx'), 'utf8');
  const toastSrc = fs.readFileSync(path.resolve(ROOT, 'src/components/tavern/ShockActionToast.tsx'), 'utf8');

  assert.equal(chatSrc.includes('好感'), false, 'Forbidden word must not exist in TavernChatTab.tsx');
  assert.ok(chatSrc.includes('data-tavern-header-actions="slim"'));
  assert.ok(chatSrc.includes('data-composer-row="slim"'));
  assert.match(chatSrc, /isLoading \? \(\s*<TavernStreamingBubble/);
  assert.ok(chatSrc.includes("import('./TavernCaptionRefineModal')"));
  assert.ok(chatSrc.includes("import('./MessageFinderPanel')"));
  assert.ok(chatSrc.includes("import('./StExtensionRuntimeHost')"));
  assert.ok(appSrc.includes('<ShockActionToast />'));
  assert.ok(toastSrc.includes('createPortal('));
  assert.ok(toastSrc.includes('z-[85]'));
});
