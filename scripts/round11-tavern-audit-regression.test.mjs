import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { Buffer } from 'node:buffer';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';

const ROOT = process.cwd();

const loadBundledModule = async (relativePath) => {
  const entryPoint = fileURLToPath(new URL(relativePath, import.meta.url));
  const result = await build({
    entryPoints: [entryPoint],
    bundle: true,
    format: 'esm',
    platform: 'node',
    write: false,
    logLevel: 'silent',
  });
  const source = result.outputFiles[0].text;
  return import(`data:text/javascript;base64,${Buffer.from(source).toString('base64')}`);
};

const makeLocalStorage = (opts = {}) => {
  const map = new Map();
  return {
    _map: map,
    get length() { return map.size; },
    key: (i) => [...map.keys()][i] ?? null,
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => {
      if (opts.failWhen && opts.failWhen(k, v)) {
        const err = new Error('QuotaExceededError');
        err.name = 'QuotaExceededError';
        throw err;
      }
      map.set(String(k), String(v));
    },
    removeItem: (k) => { map.delete(String(k)); },
    clear: () => { map.clear(); },
  };
};

test('Round11 #1: tavernDataMaid protects global chat/group keys and strips __idb_ts when cleaning orphan keys', async () => {
  const prevStorage = globalThis.localStorage;
  const storage = makeLocalStorage();
  storage.setItem('ycy_tavern_chat_persona_lock_v1', '{"card_1":"persona_1"}');
  storage.setItem('ycy_tavern_group_chat_settings_v1', '{"card_1":{"enabled":true}}');
  storage.setItem('ycy_tavern_chat_repository', '{"v":1}');
  storage.setItem('ycy_tavern_chat_card_deleted', '[{"id":"m1"}]');
  storage.setItem('ycy_tavern_chat_card_deleted__idb_ts', '1700000000000');
  storage.setItem('ycy_tavern_chat_card_active', '[{"id":"m2"}]');
  globalThis.localStorage = storage;

  try {
    const mod = await loadBundledModule('../src/core/tavern/tavernDataMaid.ts');
    const report = mod.scanTavernStorageDataMaid(['card_active']);
    const orphanKeys = report.items.map((i) => i.storageKey);

    assert.equal(orphanKeys.includes('ycy_tavern_chat_persona_lock_v1'), false);
    assert.equal(orphanKeys.includes('ycy_tavern_group_chat_settings_v1'), false);
    assert.equal(orphanKeys.includes('ycy_tavern_chat_repository'), false);
    assert.equal(orphanKeys.includes('ycy_tavern_chat_card_active'), false);
    assert.equal(orphanKeys.includes('ycy_tavern_chat_card_deleted'), true);
    assert.equal(orphanKeys.includes('ycy_tavern_chat_card_deleted__idb_ts'), true);

    // Even if someone passes global keys directly to cleanTavernStorageKeys, they must be preserved.
    const removed = await mod.cleanTavernStorageKeys([
      'ycy_tavern_chat_persona_lock_v1',
      'ycy_tavern_group_chat_settings_v1',
      'ycy_tavern_chat_card_deleted',
      'ycy_tavern_chat_card_deleted__idb_ts',
    ], ['card_active']);
    assert.equal(removed.removedCount, 2);
    assert.equal(storage.getItem('ycy_tavern_chat_persona_lock_v1'), '{"card_1":"persona_1"}');
    assert.equal(storage.getItem('ycy_tavern_group_chat_settings_v1'), '{"card_1":{"enabled":true}}');
    assert.equal(storage.getItem('ycy_tavern_chat_card_deleted'), null);
    assert.equal(storage.getItem('ycy_tavern_chat_card_deleted__idb_ts'), null);

    // Separating metadata from owner records keeps a timestamp cleanup from deleting a stored chat.
    const src = fs.readFileSync(path.join(ROOT, 'src/core/tavern/tavernDataMaid.ts'), 'utf8');
    assert.match(src, /get\(baseKey, true\)/);
    assert.match(src, /if \(owner && !owner\.metadata\)[\s\S]{0,170}deleteTavernSessionRecord\(owner\.cardId\)/);
  } finally {
    globalThis.localStorage = prevStorage;
  }
});

test('Round11 #2: TavernChatTab strips [emotion:xxx] cleanedReply & passes fallbackEmotion across all 5 emotion sites', () => {
  const src = fs.readFileSync(path.join(ROOT, 'src/components/tavern/TavernChatTab.tsx'), 'utf8');
  const calls = [...src.matchAll(/deduceTavernEmotion\(\{/g)];
  // 5 core reply paths + 1 cleanContinuation TTS strip
  assert.ok(calls.length >= 5, `expected at least 5 deduceTavernEmotion calls, got ${calls.length}`);

  const tagStripMatches = [...src.matchAll(/\.source === 'tag' && [a-zA-Z0-9_]+\.cleanedReply/g)];
  assert.ok(tagStripMatches.length >= 5, `expected at least 5 cleanedReply strips, got ${tagStripMatches.length}`);

  // In handleSend, emotion deduction & stripping must happen BEFORE auto-translation (1.6)
  const emotionIdx = src.indexOf('// 1.55 推导表情并剥离显式 [emotion:xxx] 标记');
  const translateIdx = src.indexOf('// 1.6 若启用自动译文输出');
  assert.ok(emotionIdx > 0 && translateIdx > emotionIdx, 'deduceTavernEmotion must run before auto-translation in handleSend');
});

test('Round11 #3 & #12: mergeContinuationContent keeps short/earlier continuations & deduplicateRepetitiveText handles leading punctuation', async () => {
  const mod = await loadBundledModule('../src/core/tavern/tavernTextSanitizer.ts');

  // Bug #3: Short continuation appearing earlier in reply must NOT be silently dropped
  const prev = '好。她微微抬头看着你，眼神里带着一丝迟疑，片刻后轻声问你是不是真的决定了。';
  assert.equal(mod.mergeContinuationContent(prev, '好。'), `${prev}\n\n好。`);

  // Genuine tail echo is still suppressed
  const longTail = '这是一段足够长的结尾重复内容用来验证防尾部复读机制是否仍然有效。';
  const prevWithLongTail = `前半段剧情铺垫。${longTail}`;
  assert.equal(mod.mergeContinuationContent(prevWithLongTail, longTail), prevWithLongTail);

  // Bug #12: Leading punctuation must not misalign (sentenceText, punctuation) pairs in alternating loop dedup
  const leadingPunct = '！？第一句很长的测试内容。第二句很长的测试内容。第一句很长的测试内容。第二句很长的测试内容。';
  const deduped = mod.deduplicateRepetitiveText(leadingPunct);
  assert.equal(deduped, '！？第一句很长的测试内容。第二句很长的测试内容。');
});

test('Round11 #4: stExtensionHost dispatches change event unless silent, and RuntimeHost listens + suppresses card-switch false events', async () => {
  const prevStorage = globalThis.localStorage;
  const prevWindow = globalThis.window;
  const storage = makeLocalStorage();
  const dispatched = [];
  globalThis.localStorage = storage;
  globalThis.window = {
    dispatchEvent: (ev) => { dispatched.push(ev?.type || ev); return true; },
  };
  const prevCustomEvent = globalThis.CustomEvent;
  if (typeof globalThis.CustomEvent === 'undefined') {
    globalThis.CustomEvent = class { constructor(type) { this.type = type; } };
  }

  try {
    const mod = await loadBundledModule('../src/core/tavern/stExtensionHost.ts');
    const sample = [{
      id: 'st_ext_1',
      displayName: 'Test Ext',
      version: '1.0.0',
      author: 'test',
      description: '',
      enabled: true,
      jsCode: 'console.log("hi")',
      cssCode: '',
      settings: {},
      installedAt: Date.now(),
    }];

    assert.equal(mod.saveInstalledStExtensions(sample), true);
    assert.deepEqual(dispatched, [mod.TAVERN_ST_EXTENSIONS_CHANGED_EVENT]);

    // Silent save (used by StExtensionRuntimeHost saveSettings) must NOT dispatch event
    assert.equal(mod.saveInstalledStExtensions(sample, { silent: true }), true);
    assert.equal(dispatched.length, 1);
  } finally {
    globalThis.localStorage = prevStorage;
    globalThis.window = prevWindow;
    globalThis.CustomEvent = prevCustomEvent;
  }

  const hostSrc = fs.readFileSync(path.join(ROOT, 'src/components/tavern/StExtensionRuntimeHost.tsx'), 'utf8');
  assert.match(hostSrc, /events = \[.*TAVERN_ST_EXTENSIONS_CHANGED_EVENT/);
  assert.match(hostSrc, /settings: cleanSettings.*\{ silent: true \}/);
  assert.match(hostSrc, /lastMessageId\.current = current\.current\.messages\.at\(-1\)\?\.id/);
  assert.match(hostSrc, /eventName: 'chat_id_changed', payload: sessionKey/);
});

test('Round11 #5: TavernWorldbookManager uses booksRef synchronously in commit, flushBookMetaDraft, and updateSelected', () => {
  const src = fs.readFileSync(path.join(ROOT, 'src/components/tavern/TavernWorldbookManager.tsx'), 'utf8');
  assert.match(src, /const booksRef = useRef\(books\);/);
  assert.match(src, /booksRef\.current = next;\s*\r?\n\s*setBooks\(next\);/);
  assert.match(src, /const latestBooks = booksRef\.current;/);
  assert.match(src, /commit\(booksRef\.current\.map\(/);
});

test('Round11 #6: TavernWallpaperModal uses createStoredWallpaper and overlay min={0.2}', () => {
  const src = fs.readFileSync(path.join(ROOT, 'src/components/tavern/TavernChatToolsModals.tsx'), 'utf8')
    + '\n' + fs.readFileSync(path.join(ROOT, 'src/components/tavern/TavernVisualToolsModals.tsx'), 'utf8')
    + '\n' + fs.readFileSync(path.join(ROOT, 'src/components/tavern/TavernWallpaperModal.tsx'), 'utf8');
  assert.match(src, /import \{ createStoredWallpaper \} from '\.\.\/\.\.\/core\/tavern\/tavernImageStorage';/);
  assert.equal(src.includes('compressWallpaperImage'), false);
  assert.match(src, /await createStoredWallpaper\(file\)/);
  assert.match(src, /min=\{0\.2\}/);
});

test('Round11 #7: TavernExtensionsPanel clears vector apiKey & rememberApiKey when baseUrl origin changes', () => {
  const src = fs.readFileSync(path.join(ROOT, 'src/components/tavern/TavernExtensionsPanel.tsx'), 'utf8');
  assert.match(src, /const getVectorCredentialScope = /);
  assert.match(src, /getVectorCredentialScope\(prev\.baseUrl\) === getVectorCredentialScope\(next\.baseUrl\)[\s\S]*?apiKey:\s*''[\s\S]*?rememberApiKey:\s*false/);
});

test('Round11 #8: tavernChatBackups drops orphaned swipeInfo when candidateReplies is evicted under budget', async () => {
  const prevStorage = globalThis.localStorage;
  const storage = makeLocalStorage();
  globalThis.localStorage = storage;

  try {
    const mod = await loadBundledModule('../src/core/tavern/tavernChatBackups.ts');
    // Message whose candidateReplies exceed MAX_SINGLE_BACKUP_CHARS forces candidateReplies eviction
    const messages = [
      {
        id: 'm_0',
        role: 'assistant',
        content: '正常回复正文',
        timestamp: 1700000000000,
        candidateReplies: ['正常回复正文', 'A'.repeat(2_000_000)],
        activeCandidateIndex: 0,
        swipeInfo: [{ emotion: 'happy', timestamp: 1 }, { emotion: 'shy', timestamp: 2 }],
      },
      {
        id: 'm_1',
        role: 'user',
        content: '你好',
        timestamp: 1700000001000,
      },
    ];

    mod.saveTavernAutoBackup('card_backup_test', 'budget-test', messages);
    const backups = mod.loadTavernAutoBackups('card_backup_test');
    assert.ok(backups.length >= 1, 'backup should be created');
    const restored = backups[0].messages;
    const target = restored.find((m) => m.id === 'm_0');
    assert.ok(target, 'expected m_0 to be preserved');
    assert.equal(target.candidateReplies, undefined, 'oversized candidateReplies should be evicted');
    assert.equal(target.swipeInfo, undefined, 'swipeInfo must be cleared when candidateReplies is evicted');
  } finally {
    globalThis.localStorage = prevStorage;
  }
});

test('Round11 #9: tavernConnectionProfiles does not mutate transientProfileKeys when localStorage.setItem fails', async () => {
  const prevStorage = globalThis.localStorage;
  let shouldFail = false;
  const storage = makeLocalStorage({ failWhen: () => shouldFail });
  globalThis.localStorage = storage;

  try {
    const mod = await loadBundledModule('../src/core/tavern/tavernConnectionProfiles.ts');
    const p1 = {
      id: 'prof_1',
      name: 'Profile 1',
      provider: 'custom',
      protocol: 'openai',
      baseUrl: 'https://api.example.com/v1',
      apiKey: 'secret-key-initial',
      rememberApiKey: false,
      model: 'gpt-4o',
      userName: '旅人',
      updatedAt: Date.now(),
    };
    assert.equal(mod.saveTavernConnectionProfiles([p1]), true);
    assert.equal(mod.loadTavernConnectionProfiles()[0].apiKey, 'secret-key-initial');

    // Now simulate QuotaExceededError when trying to save an updated key
    shouldFail = true;
    const saved = mod.saveTavernConnectionProfiles([{ ...p1, apiKey: 'secret-key-new' }]);
    assert.equal(saved, false);

    // Original transient key must remain intact!
    assert.equal(mod.loadTavernConnectionProfiles()[0].apiKey, 'secret-key-initial');

    // Failed delete must ALSO keep transient key intact
    const afterFailedDelete = mod.deleteTavernConnectionProfile('prof_1');
    assert.equal(afterFailedDelete.length, 1);
    assert.equal(mod.loadTavernConnectionProfiles()[0].apiKey, 'secret-key-initial');
  } finally {
    globalThis.localStorage = prevStorage;
  }
});

test('Round11 #10: sanitizeTavernCustomCss blocks CSS escape url, image-set, @font-face, and protocol exfiltration', async () => {
  const mod = await loadBundledModule('../src/core/tavern/tavernGeneration.ts');
  const malicious = `
    @import "https://evil.test/a.css";
    @font-face { font-family: leak; src: local("x"); }
    .a { background: u\\72 l(https://evil.test/track.png); }
    .b { background-image: -webkit-image-set("https://evil.test/b.png" 1x); }
    .c { background-image: image-set("data:image/png;base64,abc" 1x); }
    .d { color: #ff6699; }
    </style><script>alert(1)</script>
  `;
  const clean = mod.sanitizeTavernCustomCss(malicious);
  assert.equal(/evil\.test/i.test(clean), false); // URL-shaped values are discarded, not rewritten.
  assert.equal(/url\s*\(/i.test(clean), false, `url() leaked: ${clean}`);
  assert.equal(/image-set\s*\(/i.test(clean), false, `image-set() leaked: ${clean}`);
  assert.equal(/@font-face/i.test(clean), false, `@font-face leaked: ${clean}`);
  assert.equal(/@import/i.test(clean), false, `@import leaked: ${clean}`);
  assert.equal(/:\/\//.test(clean), false, `protocol :// leaked: ${clean}`);
  assert.equal(/data\s*:/i.test(clean), false, `data: leaked: ${clean}`);
  assert.equal(/<\/?style/i.test(clean), false, `</style> leaked: ${clean}`);
  assert.equal(/\\/.test(clean), false, `backslash escape leaked: ${clean}`);
  assert.ok(clean.includes('color: #ff6699'), 'safe CSS properties should be preserved');
});

test('Round11 #11: applyTavernTextRules literal mode preserves $&, $1, $$ literally', async () => {
  const mod = await loadBundledModule('../src/core/tavern/tavernTextRules.ts');
  const rules = [{
    id: 'r1',
    name: 'Price replacement',
    enabled: true,
    targets: ['assistant_output'],
    mode: 'literal',
    pattern: 'PRICE',
    replacement: '$100 ($& / $$)',
    ignoreCase: true,
    priority: 10,
  }];
  const out = mod.applyTavernTextRules('Total: PRICE only', rules, 'assistant_output');
  assert.equal(out.text, 'Total: $100 ($& / $$) only');
});

test('Round11 #13: TavernBranchTreeModal closes on backdrop click and TavernNasSyncPanel validates HTTP(S) href', () => {
  const branchSrc = fs.readFileSync(path.join(ROOT, 'src/components/tavern/TavernBranchTreeModal.tsx'), 'utf8');
  assert.match(branchSrc, /onClick=\{onClose\}/);
  assert.match(branchSrc, /onClick=\{\(e\) => e\.stopPropagation\(\)\}/);

  const nasSrc = fs.readFileSync(path.join(ROOT, 'src/components/tavern/TavernNasSyncPanel.tsx'), 'utf8');
  assert.match(nasSrc, /\/\^https\?:\\\/\\\/\/i\.test\(config\.endpointUrl\.trim\(\)\)/);
});
