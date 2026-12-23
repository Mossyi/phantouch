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

test('Wave 28 #1: Data Bank 3-tier scope (global / character / chat) creation, migration & sessionKey isolation', async () => {
  globalThis.localStorage = createMemoryStorage();
  const db = await loadBundledModule('src/core/tavern/tavernDataBank.ts');

  const globalDoc = db.createTavernDataBankDoc('全局世界观', '银月帝国位于北方冰原，首都叫星辉城，冬季持续六个月。', {
    scope: 'global',
  });
  const charDoc = db.createTavernDataBankDoc('角色私密档案', '莲的真实身份是银月骑士团第三小队副官，左手戴着银戒。', {
    scope: 'character',
    boundCardIds: ['card_lian'],
  });
  const chatDoc = db.createTavernDataBankDoc('分支B线索', '当前分支B中，主角在密室石碑上发现了古老暗号「苍穹之钥」。', {
    scope: 'chat',
    boundCardIds: ['card_lian'],
    boundSessionKey: 'card_lian_branch_b',
  });

  assert.equal(db.resolveDataBankDocScope(globalDoc), 'global');
  assert.equal(db.resolveDataBankDocScope(charDoc), 'character');
  assert.equal(db.resolveDataBankDocScope(chatDoc), 'chat');

  // Context activation isolation
  assert.equal(db.isDataBankDocActiveForContext(globalDoc, 'card_other', 'card_other_main'), true);
  assert.equal(db.isDataBankDocActiveForContext(charDoc, 'card_lian', 'card_lian_main'), true);
  assert.equal(db.isDataBankDocActiveForContext(charDoc, 'card_other', 'card_other_main'), false);
  assert.equal(db.isDataBankDocActiveForContext(chatDoc, 'card_lian', 'card_lian_branch_b'), true);
  assert.equal(db.isDataBankDocActiveForContext(chatDoc, 'card_lian', 'card_lian_main'), false);

  db.saveTavernDataBankDocs([globalDoc, charDoc, chatDoc]);

  // Query under branch B hits chatDoc
  const hitsBranchB = db.queryTavernDataBank('密室石碑 苍穹之钥', 'card_lian', { topK: 3, sessionKey: 'card_lian_branch_b' });
  assert.ok(hitsBranchB.some((h) => h.docId === chatDoc.id), 'branch B query must hit chat-scoped doc');

  // Query under main branch does NOT leak branch B chatDoc
  const hitsMain = db.queryTavernDataBank('密室石碑 苍穹之钥', 'card_lian', { topK: 3, sessionKey: 'card_lian_main' });
  assert.equal(hitsMain.some((h) => h.docId === chatDoc.id), false, 'main branch must not see branch B chat doc');

  // buildTavernDataBankContext respects 4th positional sessionKey parameter
  const ctxB = db.buildTavernDataBankContext('密室石碑 苍穹之钥', 'card_lian', 3, 'card_lian_branch_b');
  const ctxMain = db.buildTavernDataBankContext('密室石碑 苍穹之钥', 'card_lian', 3, 'card_lian_main');
  assert.ok(ctxB.hits.some((h) => h.docId === chatDoc.id), 'buildTavernDataBankContext must hit branch B doc');
  assert.equal(ctxMain.hits.some((h) => h.docId === chatDoc.id), false, 'buildTavernDataBankContext must isolate main branch');

  // Scope migration: chat -> global -> character -> chat
  let migrated = db.moveDataBankDocScope([globalDoc, charDoc, chatDoc], chatDoc.id, 'global');
  let moved = migrated.find((d) => d.id === chatDoc.id);
  assert.equal(db.resolveDataBankDocScope(moved), 'global');
  assert.deepEqual(moved.boundCardIds, []);
  assert.equal(moved.boundSessionKey, undefined);

  migrated = db.moveDataBankDocScope(migrated, chatDoc.id, 'character', { cardId: 'card_lian' });
  moved = migrated.find((d) => d.id === chatDoc.id);
  assert.equal(db.resolveDataBankDocScope(moved), 'character');
  assert.deepEqual(moved.boundCardIds, ['card_lian']);

  migrated = db.moveDataBankDocScope(migrated, chatDoc.id, 'chat', { cardId: 'card_lian', sessionKey: 'card_lian_branch_c' });
  moved = migrated.find((d) => d.id === chatDoc.id);
  assert.equal(db.resolveDataBankDocScope(moved), 'chat');
  assert.equal(moved.boundSessionKey, 'card_lian_branch_c');

  // Helper lookup & full text
  const found = db.findDataBankDocByQuery(migrated, '分支B');
  assert.equal(found?.id, chatDoc.id);
  assert.ok(db.getDataBankDocFullText(found).includes('苍穹之钥'));
});

test('Wave 28 #2: /db-list, /db-get, /db-add, /db-del STscript commands & pipe chaining (zero circular imports)', async () => {
  const slashSrc = fs.readFileSync(path.resolve(ROOT, 'src/core/tavern/tavernSlashCommands.ts'), 'utf8');
  assert.equal(
    /from\s+['"]\.\/tavernDataBank['"]/.test(slashSrc),
    false,
    'tavernSlashCommands.ts must NOT import tavernDataBank to prevent circular chunks',
  );

  const slash = await loadBundledModule('src/core/tavern/tavernSlashCommands.ts');
  const db = await loadBundledModule('src/core/tavern/tavernDataBank.ts');

  for (const name of ['db-list', 'db-get', 'db-add', 'db-del']) {
    assert.ok(
      slash.TAVERN_SLASH_COMMAND_CATALOG.some((c) => c.name === name),
      `/${name} must be in TAVERN_SLASH_COMMAND_CATALOG`,
    );
    assert.equal(slash.isTavernSlashScript(`/${name}`), true, `isTavernSlashScript must recognize /${name}`);
  }

  let docs = [];
  const notices = [];
  const host = {
    sessionKey: 'card_1_main',
    charName: '莲',
    userName: '旅人',
    getVariables: () => ({}),
    updateVariables: () => {},
    flushVariables: () => {},
    notice: (m) => notices.push(m),
    sendMessage: async () => {},
    insertSystemNote: () => {},
    impersonate: async () => {},
    continueLast: async () => {},
    setHideRecent: () => {},
    dataBankOp: (action, payload) => {
      if (action === 'add') {
        const created = db.createTavernDataBankDoc(payload.name || '笔记', payload.content || '', {
          scope: payload.scope === 'global' ? 'global' : payload.scope === 'chat' ? 'chat' : 'character',
          boundCardIds: payload.scope === 'global' ? [] : ['card_1'],
          boundSessionKey: payload.scope === 'chat' ? 'card_1_main' : undefined,
        });
        docs = [created, ...docs];
        return { ok: true, output: `added:${created.title}` };
      }
      if (action === 'list') {
        const list = docs.filter((d) => !payload.scope || payload.scope === 'all' || db.resolveDataBankDocScope(d) === payload.scope);
        return { ok: true, output: list.map((d) => d.title).join(',') };
      }
      if (action === 'get') {
        const hit = db.findDataBankDocByQuery(docs, payload.query || payload.name || '');
        return hit ? { ok: true, output: db.getDataBankDocFullText(hit) } : { ok: false, output: '' };
      }
      if (action === 'del') {
        const hit = db.findDataBankDocByQuery(docs, payload.query || payload.name || '');
        if (!hit) return { ok: false, output: 'not_found' };
        docs = docs.filter((d) => d.id !== hit.id);
        return { ok: true, output: `deleted:${hit.title}` };
      }
      return { ok: false, output: '' };
    },
  };

  // Pipeline: add -> get -> echo
  const r1 = await slash.executeTavernSlashScript(
    '/db-add scope=chat name=秘密清单 黄金钥匙在北塔阁楼 | /db-get 秘密清单 | /echo {{pipe}}',
    host,
  );
  assert.equal(r1.handled, true);
  assert.equal(docs.length, 1);
  assert.equal(db.resolveDataBankDocScope(docs[0]), 'chat');
  assert.ok(notices.some((n) => n.includes('黄金钥匙在北塔阁楼')), 'pipe must carry /db-get text to /echo');

  // List by scope
  const r2 = await slash.executeTavernSlashScript('/db-list scope=chat | /echo {{pipe}}', host);
  assert.equal(r2.handled, true);
  assert.ok(notices.some((n) => n.includes('秘密清单')));

  // Delete
  const r3 = await slash.executeTavernSlashScript('/db-del 秘密清单', host);
  assert.equal(r3.handled, true);
  assert.equal(docs.length, 0);
});

test('Wave 28 #3: Gallery fullscreen lightbox, slideshow, wallpaper/avatar/delete & Hardware Diag Card safety', () => {
  const modalSrc = fs.readFileSync(path.resolve(ROOT, 'src/components/tavern/TavernChatToolsModals.tsx'), 'utf8')
    + '\n' + fs.readFileSync(path.resolve(ROOT, 'src/components/tavern/TavernVisualToolsModals.tsx'), 'utf8');
  assert.ok(modalSrc.includes('onSetWallpaper'), 'TavernGalleryModal must expose onSetWallpaper');
  assert.ok(modalSrc.includes('onSetAvatar'), 'TavernGalleryModal must expose onSetAvatar');
  assert.ok(modalSrc.includes('onDeleteItems'), 'TavernGalleryModal must expose onDeleteItems');
  assert.ok(modalSrc.includes('slideshowPlaying'), 'TavernGalleryModal must support slideshow auto-play');
  assert.ok(modalSrc.includes("e.key === 'ArrowRight'"), 'TavernGalleryModal lightbox must support keyboard navigation');

  const diagSrc = fs.readFileSync(path.resolve(ROOT, 'src/components/tavern/TavernHardwareDiagCard.tsx'), 'utf8');
  assert.ok(diagSrc.includes('subscribeState'), 'TavernHardwareDiagCard must subscribe to DeviceManager.subscribeState');
  assert.ok(diagSrc.includes('setEmsStrength(channel, clampedStrength, 2)'), 'Test pulse must be fixed 2s clamped pulse');
  assert.ok(diagSrc.includes('emergencyStopDetailed(false)') && diagSrc.includes('ok: report.ok'), 'Soft E-Stop button must use the structured stop result');
  assert.ok(diagSrc.includes('channelDisabled'), 'Zero safety ceiling must disable test pulse output');
  assert.ok(diagSrc.includes('safetyConfig.emergencyLock'), 'Emergency lock must block test pulse');

  const apiSrc = ((fs.readFileSync(path.resolve(ROOT, 'src/components/tavern/TavernApiTab.tsx'), 'utf8') + '\n' + fs.readFileSync(path.resolve(ROOT, 'src/components/tavern/TavernApiAdvancedModelSection.tsx'), 'utf8')) + '\n' + fs.readFileSync(path.resolve(ROOT, 'src/components/tavern/TavernApiGenerationSection.tsx'), 'utf8'));
  assert.ok(apiSrc.includes('<TavernHardwareDiagCard compact />'), 'TavernApiTab must render TavernHardwareDiagCard');

  const chatSrc = ((fs.readFileSync(path.resolve(ROOT, 'src/components/tavern/TavernChatTab.tsx'), 'utf8') + '\n' + fs.readFileSync(path.resolve(ROOT, 'src/components/tavern/TavernChatModalsHost.tsx'), 'utf8')) + '\n' + fs.readFileSync(path.resolve(ROOT, 'src/components/tavern/tavernSlashExecutor.ts'), 'utf8'));
  assert.equal(chatSrc.includes('好感'), false, 'TavernChatTab.tsx must never contain 好感');
  assert.ok(chatSrc.includes('showHardwareDiagModal'), 'TavernChatTab must wire Hardware Diag modal');
  assert.ok(chatSrc.includes('handleSlashDataBankOp'), 'TavernChatTab must wire /db-* slash handler');
  assert.match(chatSrc, /onSetWallpaper=\{async \(url\)[\s\S]{0,350}await store\.patchCardInPlaceAsync/);
  assert.match(chatSrc, /onSetAvatar=\{async \(url\)[\s\S]{0,350}await store\.patchCardInPlaceAsync/);
  assert.ok(chatSrc.includes('onDeleteItems={(ids)'), 'TavernChatTab must wire gallery onDeleteItems');
});
