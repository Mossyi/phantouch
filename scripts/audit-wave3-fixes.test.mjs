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

const createMockStorage = () => {
  const map = new Map();
  return {
    get length() { return map.size; },
    getItem(k) { return map.has(k) ? map.get(k) : null; },
    setItem(k, v) { map.set(String(k), String(v)); },
    removeItem(k) { map.delete(String(k)); },
    clear() { map.clear(); },
    key(i) { return [...map.keys()][i] ?? null; },
  };
};

test('Audit Wave 3: tavernLargeStorage deferred eviction does not roll back >40KB writes on immediate read', async () => {
  const prevLS = globalThis.localStorage;
  const prevWin = globalThis.window;
  const mockLS = createMockStorage();
  globalThis.localStorage = mockLS;
  globalThis.window = { localStorage: mockLS };
  try {
    const mod = await loadBundledModule('src/core/tavern/tavernLargeStorage.ts');
    const key = 'ycy_tavern_wave3_deferred_test';
    const smallOld = 'A'.repeat(100);
    const bigNew = 'B'.repeat(45_000);
    mod.writeLargeTavernValue(key, smallOld);
    assert.equal(mod.readLargeTavernValue(key), smallOld);

    // Simulate >40KB write where IndexedDB isn't available yet (deferred eviction leaves stale smallOld in localStorage)
    const writeRes = mod.writeLargeTavernValue(key, bigNew);
    assert.equal(writeRes.persisted, true);
    assert.equal(mod.readLargeTavernValue(key), bigNew);
  } finally {
    globalThis.localStorage = prevLS;
    globalThis.window = prevWin;
  }
});

test('Audit Wave 3: apiBaseUrl rejects control chars, query/hash/backslash and returns canonical URL', async () => {
  const mod = await loadBundledModule('src/core/apiBaseUrl.ts');
  assert.equal(mod.parseApiBaseUrl('https://api.example.com/v1/'), 'https://api.example.com/v1');
  assert.equal(mod.parseApiBaseUrl('https://api.example.com/'), 'https://api.example.com');
  assert.equal(mod.parseApiBaseUrl('https://api.example.com/v1?foo=bar'), null);
  assert.equal(mod.parseApiBaseUrl('https://api.example.com/v1#frag'), null);
  assert.equal(mod.parseApiBaseUrl('https://api.example.com/v1\nX-Evil: 1'), null);
  assert.equal(mod.parseApiBaseUrl('https://api.example.com\\v1'), null);
  assert.equal(mod.parseCustomModelApiBaseUrl('http://192.168.1.5:11434/v1?x=1'), null);
  assert.equal(mod.parseLocalNetworkApiBaseUrl('http://192.168.1.5:8080/api/'), 'http://192.168.1.5:8080/api');
});

test('Audit Wave 3: tavernConnectionProfiles blocks cookie/keep-alive/upgrade and origin-binds transient keys', async () => {
  const prevLS = globalThis.localStorage;
  globalThis.localStorage = createMockStorage();
  try {
    const mod = await loadBundledModule('src/core/tavern/tavernConnectionProfiles.ts');
    const normalized = mod.normalizeCustomHeaders({
      Cookie: 'sid=abc',
      'Keep-Alive': 'timeout=5',
      Upgrade: 'websocket',
      'X-Custom': 'ok\0value',
    });
    assert.equal(normalized?.Cookie, undefined);
    assert.equal(normalized?.['Keep-Alive'], undefined);
    assert.equal(normalized?.Upgrade, undefined);
    assert.equal(normalized?.['X-Custom'], 'okvalue');

    const created = mod.createConnectionProfileFromConfig(
      {
        provider: 'custom',
        baseUrl: 'https://alpha.example.com/v1',
        model: 'gpt-4o',
        apiKey: 'secret-alpha-key',
        userName: '旅人',
        rememberApiKey: false,
      },
      'OriginBound',
    );
    assert.ok(created);
    const { profiles } = mod.upsertTavernConnectionProfile(created);
    assert.equal(profiles[0].apiKey, 'secret-alpha-key');

    // Mutate stored baseUrl origin in localStorage: transient key must NOT leak across origins!
    const storedKey = mod.TAVERN_CONNECTION_PROFILES_KEY || 'ycy_tavern_connection_profiles_v1';
    const rawList = JSON.parse(globalThis.localStorage.getItem(storedKey));
    rawList[0].baseUrl = 'https://evil.example.org/v1';
    globalThis.localStorage.setItem(storedKey, JSON.stringify(rawList));
    const reloaded = mod.loadTavernConnectionProfiles();
    assert.equal(reloaded[0].apiKey, '');
  } finally {
    globalThis.localStorage = prevLS;
  }
});

test('Audit Wave 3: tavernKeyPool retries timeout messages and respects nonRetryable errors', async () => {
  const mod = await loadBundledModule('src/core/tavern/tavernKeyPool.ts');
  assert.equal(mod.isRetryableKeyOrChannelError(new Error('API 请求超过 45 秒')), true);
  assert.equal(mod.isRetryableKeyOrChannelError(new Error('网络请求未建立')), true);
  const nonRetryable = Object.assign(new Error('HTTP 502 after tool execution'), { status: 502, nonRetryable: true });
  assert.equal(mod.isRetryableKeyOrChannelError(nonRetryable), false);
});

test('Audit Wave 3: tavernContext preserves in-chat system messages with short latest input and avoids splitting UTF-16 surrogates', async () => {
  const mod = await loadBundledModule('src/core/tavern/tavernContext.ts');
  const history = [
    { id: '1', role: 'user', content: '旧消息一'.repeat(20), timestamp: 1 },
    { id: '2', role: 'system', content: '关键剧情注入规则', timestamp: 2 },
    { id: '3', role: 'user', content: '嗯', timestamp: 3 },
  ];
  const fitted = mod.buildTavernContextWindow({
    messages: history,
    systemPrompt: '你是助手',
    generation: { contextWindowTokens: 512, maxTokens: 128, historyMessages: 10 },
  });
  assert.ok(fitted.messages.some((m) => m.role === 'system' && m.content.includes('关键剧情注入规则')));

  const emojiPayload = '😀'.repeat(600);
  const fittedEmoji = mod.buildTavernContextWindow({
    messages: [{ id: 'e1', role: 'user', content: emojiPayload, timestamp: 1 }],
    systemPrompt: 'sys',
    generation: { contextWindowTokens: 512, maxTokens: 128, historyMessages: 10 },
  });
  const text = fittedEmoji.messages[0]?.content || '';
  assert.ok(text.length > 0);
  // No lone high/low UTF-16 surrogates anywhere in truncated output
  for (let i = 0; i < text.length; i += 1) {
    const code = text.charCodeAt(i);
    if (code >= 0xd800 && code <= 0xdbff) {
      const next = text.charCodeAt(i + 1);
      assert.ok(next >= 0xdc00 && next <= 0xdfff, `Found lone high surrogate at ${i}`);
      i += 1;
    } else if (code >= 0xdc00 && code <= 0xdfff) {
      assert.fail(`Found lone low surrogate at ${i}`);
    }
  }
});

test('Audit Wave 3: tavernMemory 100k transcript watermark matches exact included messages', async () => {
  const mod = await loadBundledModule('src/core/tavern/tavernMemory.ts');
  const filler = '甲'.repeat(3_900);
  const messages = Array.from({ length: 40 }, (_, idx) => ({
    id: `m${idx}`,
    role: idx % 2 === 0 ? 'user' : 'assistant',
    content: `MARKER_${idx}_${filler}`,
    timestamp: idx + 1,
  }));
  const req = mod.buildTavernMemorySummaryRequest(
    '莲',
    messages,
    { summary: '', pinnedNotes: '', autoSummarize: true, keepRecentMessages: 4, summarizeEveryMessages: 2, summaryPreset: 'standard', updatedAt: 0 },
  );
  assert.ok(req);
  // 36 pending messages * ~3915 chars > 100k -> must stop cleanly around ~25 messages without skipping
  assert.ok(req.pendingCount > 0 && req.pendingCount < 36, `expected partial batch, got ${req.pendingCount}`);
  assert.equal(req.throughMessageId, `m${req.pendingCount - 1}`);
  assert.ok(req.prompt.includes(`MARKER_${req.pendingCount - 1}_`));
  assert.ok(!req.prompt.includes(`MARKER_${req.pendingCount}_`));
});

test('Audit Wave 3: nativeProviderAdapters sanitizes keys, Kobold URLs, and extracts OpenAI citations', async () => {
  const mod = await loadBundledModule('src/core/ai/nativeProviderAdapters.ts');
  assert.equal(mod.sanitizeApiKeyForHeader('sk-line1\nsk-line2\r\nX-Inject: bad\0'), 'sk-line1');
  assert.equal(mod.buildKoboldGenerateUrl('http://127.0.0.1:5001/v1', false), 'http://127.0.0.1:5001/api/v1/generate');
  assert.equal(mod.buildKoboldGenerateUrl('http://127.0.0.1:5001/api/extra/generate', true), 'http://127.0.0.1:5001/api/extra/generate/stream');
  const cits = mod.extractOpenAiCitations({
    annotations: [
      { type: 'url_citation', url_citation: { url: 'https://example.com/doc', title: 'Example Doc' } },
      { type: 'url_citation', url: 'javascript:alert(1)', title: 'Bad' },
    ],
  });
  assert.deepEqual(cits, [{ url: 'https://example.com/doc', title: 'Example Doc' }]);
});

test('Audit Wave 3: TavernSandboxFrame resists comment-spoofed <head> CSP bypass and tavernExternalMedia blocks <script src>', async () => {
  const sandboxSrc = fs.readFileSync(path.resolve(ROOT, 'src/components/tavern/TavernSandboxFrame.tsx'), 'utf8');
  assert.ok(sandboxSrc.includes('leadingPreludeRe'));
  assert.ok(sandboxSrc.includes('htmlCommentPad'));

  const mediaMod = await loadBundledModule('src/core/tavern/tavernExternalMedia.ts');
  const res = mediaMod.blockExternalMediaInMarkup('<script src="https://evil.example/a.js"></script><p>ok</p>', true);
  assert.equal(res.blockedCount, 1);
  assert.ok(!res.content.includes('evil.example'));
});

test('Audit Wave 3: tavernRegexScripts blocks overlapping alternation & backreference ReDoS while keeping safe alternations', async () => {
  const mod = await loadBundledModule('src/core/tavern/tavernRegexScripts.ts');
  assert.equal(mod.hasNestedQuantifierRisk('(a|a)+$'), true);
  assert.equal(mod.hasNestedQuantifierRisk('(.|\\n)+'), true);
  assert.equal(mod.hasNestedQuantifierRisk('(a+)\\1+$'), true);
  assert.equal(mod.hasNestedQuantifierRisk('.*.*.*$'), true);
  // Disjoint safe alternations remain allowed
  assert.equal(mod.hasNestedQuantifierRisk('(?:\\r|\\n)+'), false);
  assert.equal(mod.hasNestedQuantifierRisk('(?:foo|bar)+'), false);
});

test('Audit Wave 3: zipAndPngUtils rejects polyglot ZIP with out-of-bounds cdOffset without DataView RangeError', async () => {
  const mod = await loadBundledModule('src/core/tavern/zipAndPngUtils.ts');
  // Prefix + PK\x03\x04 + EOCD pointing rawCdOffset way past buffer end (with cdSize=0)
  const buf = new Uint8Array(64);
  buf[8] = 0x50; buf[9] = 0x4b; buf[10] = 0x03; buf[11] = 0x04;
  const eocd = 42;
  buf[eocd] = 0x50; buf[eocd + 1] = 0x4b; buf[eocd + 2] = 0x05; buf[eocd + 3] = 0x06;
  const dv = new DataView(buf.buffer);
  dv.setUint16(eocd + 10, 1, true); // totalEntries = 1
  dv.setUint32(eocd + 12, 0, true); // cdSize = 0
  dv.setUint32(eocd + 16, 56, true); // rawCdOffset = 56 (zipStart 8 + 56 = 64, +4 would OOB!)
  await assert.rejects(
    async () => mod.parseZipEntries(buf),
    (err) => !(err instanceof RangeError),
  );
});

test('Audit Wave 3: tavernTextSanitizer preserves ellipsis/continuations and extracts duplicate-open think blocks', async () => {
  const mod = await loadBundledModule('src/core/tavern/tavernTextSanitizer.ts');
  const ellipsis = '她轻轻叹了口气。……';
  assert.equal(mod.deduplicateRepetitiveText(ellipsis), ellipsis);

  const continuation = '她抬起头看了我一眼。她抬起头看了我一眼，然后把钥匙放进了我的掌心。';
  assert.equal(mod.deduplicateRepetitiveText(continuation), continuation);

  const extracted = mod.extractThinkingArtifacts('<think><think>内部推理步骤</think>这是最终正文');
  assert.ok(extracted.includes('内部推理步骤'));
});

test('Audit Wave 3: tavernVariables preserves stat_data mirrors, strips multiline _.set from line parser, and reads nested addvar', async () => {
  const mod = await loadBundledModule('src/core/tavern/tavernVariables.ts');
  const initVars = {
    stat_data: JSON.stringify({ hp: [100, '生命值'], mood: '平静' }),
    display_data: JSON.stringify({ hp: 100, mood: '平静' }),
    hp: '100',
    mood: '平静',
  };
  const reply = `<UpdateVariable>
_.set('hp', [80, "受伤后"])
_.set('note', 'line1
fake = 999
line2')
</UpdateVariable>{{addvar::stat_data.hp::5}}正文`;
  const res = mod.applyMvuVariableUpdates(reply, initVars);
  assert.equal(res.nextVariables.hp, '85');
  assert.equal(res.nextVariables.fake, undefined);
  assert.equal(res.cleanedReply.trim(), '正文');
});

test('Audit Wave 3: tavernSlashCommands respects allowedKeys in /inject and unescapes quotes', async () => {
  const mod = await loadBundledModule('src/core/tavern/tavernSlashCommands.ts');
  const prevLS = globalThis.localStorage;
  globalThis.localStorage = createMockStorage();
  try {
    let lastNotice = '';
    const host = {
      sessionKey: 'wave3-slash-test',
      charName: '莲',
      userName: '旅人',
      getVariables: () => ({}),
      updateVariables: () => {},
      notice: (m) => { lastNotice = m; },
      sendMessage: async () => {},
      insertSystemNote: () => {},
      triggerReply: async () => {},
    };
    const res = await mod.executeTavernSlashScript('/inject id=status HP=100 MP=50', host);
    assert.equal(res.handled, true);
    assert.equal(res.pipe, 'HP=100 MP=50');
    assert.ok(lastNotice.includes('status'));

    const resQuote = await mod.executeTavernSlashScript('/echo "say \\"hi\\"\\\\ok"', host);
    assert.equal(resQuote.pipe, 'say "hi"\\ok');

    // Non-boundary double quote (5") must not swallow following pipeline separator
    const segments = mod.splitStScriptPipeline('/echo 5" tall | /upper');
    assert.equal(segments.length, 2);
  } finally {
    globalThis.localStorage = prevLS;
  }
});

test('Audit Wave 3: tavernChatBackups sanitizes swipeInfo data URLs & tavernQuickReplies enforces limit cleanly', async () => {
  const prevLS = globalThis.localStorage;
  const prevWin = globalThis.window;
  const mockLS = createMockStorage();
  globalThis.localStorage = mockLS;
  globalThis.window = { localStorage: mockLS };
  try {
    const backupMod = await loadBundledModule('src/core/tavern/tavernChatBackups.ts');
    const savedSnap = backupMod.saveTavernAutoBackup('card_wave3_backup', 'test', [
      {
        id: 'b1',
        role: 'assistant',
        content: 'reply',
        timestamp: 1,
        candidateReplies: ['reply', 'alt'],
        activeCandidateIndex: 0,
        swipeInfo: [
          { images: ['data:image/png;base64,AAAA', 'https://cdn.example/ok.png'], thinking: 'T'.repeat(20_000) },
          { images: ['data:image/jpeg;base64,BBBB'], thinking: 'ok' },
        ],
      },
    ]);
    assert.ok(savedSnap);
    assert.deepEqual(savedSnap.messages[0].swipeInfo[0].images, ['https://cdn.example/ok.png']);
    assert.ok(savedSnap.messages[0].swipeInfo[0].thinking.length <= 12_000);
    assert.deepEqual(savedSnap.messages[0].swipeInfo[1].images, []);
  } finally {
    globalThis.localStorage = prevLS;
    globalThis.window = prevWin;
  }

  const qrMod = await loadBundledModule('src/core/tavern/tavernQuickReplies.ts');
  const fullSets = Array.from({ length: qrMod.MAX_QUICK_REPLY_SETS }, (_, i) => ({
    id: `s${i}`,
    name: `CustomSet${i}`,
    enabled: true,
    items: [],
    updatedAt: i,
  }));
  const packId = qrMod.BUILT_IN_QR_STARTER_PACKS[0].id;
  const installRes = qrMod.installBuiltInQuickReplyPack(fullSets, packId);
  assert.equal(installRes.installed, false);
  assert.equal(installRes.reason, 'limit');
  assert.equal(installRes.sets.length, qrMod.MAX_QUICK_REPLY_SETS);
});

test('Audit Wave 3: static guards for hardware safety, voice/audio lifecycle, store, PiP and Tavern UI fixes', () => {
  const read = (rel) => fs.readFileSync(path.resolve(ROOT, rel), 'utf8');

  // Hardware & Discipline
  const dm = read('src/core/deviceManager.ts');
  assert.ok(dm.includes('private modeGeneration = 0;'));
  assert.ok(dm.includes('activeEmsStopTimers'));
  assert.ok(dm.includes('syncCoyoteV3HardwareLimits'));
  assert.ok(dm.includes('subscribeDglabQrUrl'));
  const contract = read('src/core/discipline/contractEngine.ts');
  assert.ok(!/sendEmsWave\([^,]+,\s*[^,)]+\)/.test(contract), 'All contractEngine sendEmsWave calls must pass durationSec');
  const femboy = read('src/core/discipline/femboyTrainingEngine.ts');
  assert.ok(femboy.includes('clearInterval(this.timer)'));
  const ble = read('src/core/bluetooth/bleManager.ts');
  assert.ok(ble.includes('attemptDeviceId'));

  // Sync & Virtualized List
  const syncSrc = read('src/core/tavern/tavernRemoteSync.ts');
  assert.match(syncSrc, /keyMutationVersions\.get\(doneKey\)[^\n]+=== seenVer/);
  assert.match(syncSrc, /keyMutationVersions\.get\(key\)[^\n]+=== version/);
  const vlist = read('src/components/tavern/TavernVirtualizedMessageList.tsx');
  assert.ok(vlist.includes('indices.push(layout.isolatedPinnedIndex)') && vlist.includes('layout.offsets[items.length] - layout.offsets[cursor]'));

  // Voice, Audio, Store & PiP
  const tts = read('src/core/voice/ttsManager.ts');
  assert.ok(tts.includes('this.attachUnlockListeners()'));
  assert.ok(tts.includes('invokeSpeakFallback'));
  const stt = read('src/core/voice/sttManager.ts');
  assert.ok(stt.includes('if (!this.isListeningNow)'));
  const store = read('src/store/useAppStore.ts');
  assert.ok(store.includes('handsFreeHostActive'));
  assert.ok(store.includes('!store?.safetyConfig?.emergencyLock'));
  assert.ok(store.includes('initialHardwareEnabled'));
  const pip = read('src/components/FloatingPipWindow.tsx');
  assert.ok(pip.includes('touchcancel') && pip.includes("addEventListener('blur', handleEnd)"));
  const inspector = read('src/components/tavern/TavernPromptInspectorModal.tsx');
  assert.ok(inspector.includes('loadGlobalTavernVariables'));
  const vnStage = read('src/components/tavern/TavernVnStage.tsx');
  assert.ok(vnStage.includes('resolveCardActiveExpressions'));
  const costumes = read('src/core/tavern/tavernCostumes.ts');
  assert.ok(!costumes.includes("emitTavernSyncMutation('card', TAVERN_COSTUMES_STORAGE_KEY"));
});
