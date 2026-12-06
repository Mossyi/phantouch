import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import esbuild from 'esbuild';

const rootDir = process.cwd();

async function loadBundledModule(relPath) {
  const abs = path.resolve(rootDir, relPath);
  const res = await esbuild.build({
    entryPoints: [abs],
    bundle: true,
    write: false,
    format: 'esm',
    platform: 'node',
    target: 'es2022',
    logLevel: 'silent',
    plugins: [
      {
        name: 'stub-capacitor',
        setup(build) {
          build.onResolve({ filter: /^@capacitor/ }, (args) => ({ path: args.path, namespace: 'cap-stub' }));
          build.onLoad({ filter: /.*/, namespace: 'cap-stub' }, () => ({
            contents: 'export const Capacitor = { isNativePlatform: () => false, getPlatform: () => "web" }; export const CapacitorHttp = {}; export const Filesystem = {}; export const Directory = {}; export const Encoding = {}; export const Share = {}; export const BleClient = {}; export const numbersToDataView = (a) => new DataView(new Uint8Array(a).buffer); export const dataViewToNumbers = (dv) => Array.from(new Uint8Array(dv.buffer, dv.byteOffset, dv.byteLength)); export const registerPlugin = () => ({}); export default {};',
            loader: 'js',
          }));
        },
      },
    ],
  });
  const code = res.outputFiles[0].text;
  const dataUrl = `data:text/javascript;base64,${Buffer.from(code, 'utf8').toString('base64')}`;
  return import(dataUrl);
}

test('Deep Audit #1: Swipe delete (2->1) and pruneUnpinnedSwipes down to 1 pass tavernMessagesFitStorage', async () => {
  const swipe = await loadBundledModule('src/core/tavern/tavernSwipeGallery.ts');
  const data = await loadBundledModule('src/core/tavern/tavernData.ts');

  const msg = {
    id: 'a1',
    role: 'assistant',
    content: '候选A',
    timestamp: 1000,
    candidateReplies: ['候选A', '候选B'],
    activeCandidateIndex: 0,
    swipeInfo: [
      { pinned: true, thinking: '思路A' },
      { pinned: false, thinking: '思路B' },
    ],
  };

  // Delete swipe 0 -> 1 remaining candidate
  const del = swipe.deleteSingleSwipeAt([msg], 'a1', 0);
  assert.equal(del.deleted, true);
  assert.equal(del.nextMessages[0].content, '候选B');
  assert.equal(data.tavernMessagesFitStorage(del.nextMessages), true, 'deleting swipe 2->1 must pass tavernMessagesFitStorage');

  // Prune unpinned when only active swipe remains
  const pruned = swipe.pruneUnpinnedSwipes([msg], 'a1');
  assert.equal(pruned.removedCount, 1);
  assert.equal(pruned.keptCount, 1);
  assert.equal(pruned.nextMessages[0].candidateReplies, undefined);
  assert.equal(data.tavernMessagesFitStorage(pruned.nextMessages), true, 'pruning down to 1 swipe must pass tavernMessagesFitStorage');
});

test('Deep Audit #2: Codec-parameterized audio data URLs (audio/webm;codecs=opus) parse cleanly', async () => {
  const audio = await loadBundledModule('src/core/tavern/tavernAudioAttachments.ts');
  assert.equal(audio.isSupportedTavernAudioFile({ name: 'voice.webm', type: 'audio/webm;codecs=opus' }), true);
  const parsed = audio.parseDataUrlAudio('data:audio/webm;codecs=opus;base64,AAAA');
  assert.ok(parsed, 'audio/webm;codecs=opus data URL must parse');
  assert.equal(parsed.format, 'webm');
  const parsedOgg = audio.parseDataUrlAudio('data:audio/ogg;codecs=opus;base64,AAAA');
  assert.ok(parsedOgg, 'audio/ogg;codecs=opus data URL must parse');
  assert.equal(parsedOgg.format, 'ogg');
});

test('Deep Audit #3: Split clears editHistory on tail bubbles & stale translation on head; Merge aligns imageCaptions', async () => {
  const sm = await loadBundledModule('src/core/tavern/tavernMessageSplitMerge.ts');

  const splitRes = sm.splitMessageByParagraphs([{
    id: 'm1',
    role: 'assistant',
    content: '第一段足够长的正文内容。\n\n第二段足够长的正文内容。',
    timestamp: 1000,
    translatedContent: 'Old full translation',
    translatedThinking: 'Old thinking translation',
    editHistory: [{ content: 'old unsplit version', editedAt: 900 }],
  }], 'm1');
  assert.ok(splitRes && splitRes.nextMessages.length === 2);
  assert.equal(splitRes.nextMessages[0].translatedContent, undefined);
  assert.equal(splitRes.nextMessages[0].translatedThinking, undefined);
  assert.equal(splitRes.nextMessages[1].editHistory, undefined);

  const merged = sm.mergeMessageWithPrevious([
    { id: 'u1', role: 'user', content: '上一条', timestamp: 1000, images: ['data:image/png;base64,AA'] },
    { id: 'u2', role: 'user', content: '下一条', timestamp: 1001, images: ['data:image/png;base64,BB'], imageCaptions: ['第二张图的描述'] },
  ], 'u2');
  assert.ok(merged);
  assert.deepEqual(merged.nextMessages[0].imageCaptions, ['', '第二张图的描述']);
});

test('Deep Audit #4: Cross-card transfer preserves immersive JSON on quoted target names & deduplicates collapsed swipes', async () => {
  const transfer = await loadBundledModule('src/core/tavern/tavernChatTransfer.ts');
  const data = await loadBundledModule('src/core/tavern/tavernData.ts');
  const env = await loadBundledModule('src/core/tavern/immersiveEnvelope.ts');

  const wrapped = env.composeImmersiveEnvelope('爱丽丝微笑着看向你。', {
    speaker: '爱丽丝',
    location: '大厅',
    mood: '开心',
  });
  const res = transfer.buildTransferredChatPayload({
    sourceCard: { id: 'c1', name: '爱丽丝', nickname: '小爱' },
    targetCard: { id: 'c2', name: '“黑曜”\\新角色' },
    messages: [
      {
        id: 'm1',
        role: 'assistant',
        content: wrapped,
        timestamp: 1000,
        candidateReplies: ['爱丽丝点头。', '小爱点头。'],
        activeCandidateIndex: 0,
      },
    ],
  });
  // Immersive JSON envelope must still parse cleanly
  const split = env.splitImmersiveReply(res.messages[0].content);
  assert.ok(split.record, 'immersive JSON envelope must remain valid when target name contains quotes/backslashes');
  assert.ok(split.body.includes('“黑曜”\\新角色'));
  // Deduplicated 1-candidate swipe collapses to undefined so storage check passes
  assert.equal(res.messages[0].candidateReplies, undefined);
  assert.equal(data.tavernMessagesFitStorage(res.messages), true);
});

test('Deep Audit #5: Edit history skips unsafe >24k truncation & undo clears stale translation on non-swipe messages', async () => {
  const hist = await loadBundledModule('src/core/tavern/tavernMessageEditHistory.ts');

  const huge = '字'.repeat(hist.MAX_EDIT_SNAPSHOT_CHARS + 500);
  const nextHist = hist.recordMessageEditSnapshot({ content: huge, editHistory: [{ content: 'safe', editedAt: 1 }] }, 'short');
  assert.deepEqual(nextHist, [{ content: 'safe', editedAt: 1 }]);

  const undone = hist.undoMessageEditSnapshot({
    content: '新正文',
    translatedContent: 'New text translation',
    translatedThinking: 'New thinking translation',
    editHistory: [{ content: '旧正文', editedAt: 100 }],
  });
  assert.equal(undone.restored, true);
  assert.equal(undone.nextMsg.content, '旧正文');
  assert.equal(undone.nextMsg.translatedContent, undefined);
  assert.equal(undone.nextMsg.translatedThinking, undefined);
});

test('Deep Audit #6: SSE parser flush() emits trailing event without final blank line', async () => {
  const sseMod = await loadBundledModule('src/core/ai/sseParser.ts');
  const events = [];
  const parser = sseMod.createSseParser((d) => events.push(d));
  parser.push('data: {"jsonrpc":"2.0","id":1,"result":{"tools":[]}}\n');
  assert.equal(events.length, 0);
  parser.flush();
  assert.deepEqual(events, ['{"jsonrpc":"2.0","id":1,"result":{"tools":[]}}']);
});

test('Deep Audit #7: Granular jailbreak presets keep worldbook fallback & buildTavernJailbreakPreview is pure (no global var mutation)', async () => {
  const storeMap = new Map();
  globalThis.localStorage = {
    getItem: (k) => (storeMap.has(k) ? storeMap.get(k) : null),
    setItem: (k, v) => { storeMap.set(k, String(v)); },
    removeItem: (k) => { storeMap.delete(k); },
    clear: () => { storeMap.clear(); },
  };
  const jb = await loadBundledModule('src/core/tavern/tavernJailbreak.ts');
  const vars = await loadBundledModule('src/core/tavern/tavernVariables.ts');

  const preset = {
    id: 'p1',
    name: 'Granular Preset',
    entries: [
      { id: 'e1', name: 'WB Before', role: 'system', content: '', enabled: true, marker: 'worldbook_before' },
      { id: 'e2', name: 'WB After', role: 'system', content: '', enabled: true, marker: 'worldbook_after' },
      { id: 'e3', name: 'Mutator', role: 'system', content: '{{setglobalvar::leaked::dirty}}规则', enabled: true },
      { id: 'e4', name: 'History', role: 'system', content: '', enabled: true, marker: 'chat_history' },
    ],
  };
  const cfg = { enabled: true, activePresetId: 'p1', presets: [preset] };

  // Group/regen/continue passes only markerSlots.worldbook -> must NOT be dropped
  const compiled = jb.compileTavernJailbreakPayload({
    systemPrompt: '',
    messages: [{ id: 'u1', role: 'user', content: 'hi' }],
    config: cfg,
    markerSlots: { worldbook: '核心世界观设定' },
    pure: true,
  });
  assert.ok(compiled.systemPrompt.includes('核心世界观设定'), 'granular preset must fall back to markerSlots.worldbook');

  // Preview must NOT mutate live global variables
  jb.buildTavernJailbreakPreview(cfg);
  assert.equal(vars.loadGlobalTavernVariables().leaked, undefined);
});

test('Deep Audit #8: DeviceManager lowering safety limit below active output does not recurse infinitely', async () => {
  const dmMod = await loadBundledModule('src/core/deviceManager.ts');
  const dm = new dmMod.DeviceManager();
  dm.simulator.destroy();
  await dm.switchMode('simulator');
  dm.updateSafetyConfig({ emergencyLock: false, maxEmsStrengthA: 80, maxEmsStrengthB: 80 });
  let stopCallbacks = 0;
  const unsub = dm.subscribeEmergencyStop(() => {
    stopCallbacks += 1;
    // Simulate useAppStore.stopActiveSubsystems() synchronously calling updateSafetyConfig
    dm.updateSafetyConfig({ handsFreeVoiceMode: false });
  });
  try {
    await dm.setEmsStrength('A', 60);
    assert.equal(dm.getState().ems.strengthA, 60);
    assert.doesNotThrow(() => {
      dm.updateSafetyConfig({ maxEmsStrengthA: 30 });
    });
    assert.equal(dm.getState().ems.strengthA, 0);
    assert.equal(stopCallbacks, 1);
  } finally {
    unsub();
    dm.clearEmsOperations();
    dm.clearToyOperations();
    dm.clearEnemaOperations();
    dm.simulator.destroy();
  }
});

test('Deep Audit #9: DeviceManager setToyMotor cancels running toy pattern/turbo & gemini_tts normalizes URL', async () => {
  const dmMod = await loadBundledModule('src/core/deviceManager.ts');
  const ttsMod = await loadBundledModule('src/core/tavern/tavernCustomTts.ts');

  const dm = new dmMod.DeviceManager();
  dm.simulator.destroy();
  try {
    await dm.switchMode('simulator');
    dm.updateSafetyConfig({ emergencyLock: false, maxToyMotorARate: 20, maxToyMotorBRate: 20, maxToyMotorCRate: 20 });
    await dm.triggerTurbo(10);
    assert.equal(dm.getState().toy.isTurbo, true);
    await dm.setToyMotor(5, 0, 0);
    assert.equal(dm.getState().toy.isTurbo, false);
    assert.equal(dm.getState().toy.motorA, 5);
    await dm.stopToy();
  } finally {
    dm.clearToyOperations();
    dm.clearEmsOperations();
    dm.clearEnemaOperations();
    dm.simulator.destroy();
  }

  const req = ttsMod.buildCustomTtsRequest({
    ...ttsMod.DEFAULT_TAVERN_CUSTOM_TTS_CONFIG,
    provider: 'gemini_tts',
    baseUrl: 'https://generativelanguage.googleapis.com',
    model: 'models/gemini-2.5-flash-preview-tts',
    apiKey: 'k',
  }, '你好');
  assert.equal(req.url, 'https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash-preview-tts:generateContent');
});

test('Deep Audit #10: Source wiring checks (device time privacy, vector keys, rerank, sync echo, QR draft hook, Alt+C, archive delete)', () => {
  const appStoreSrc = fs.readFileSync(path.join(rootDir, 'src/store/useAppStore.ts'), 'utf8');
  const matchSrc = fs.readFileSync(path.join(rootDir, 'src/core/match/matchRooms.ts'), 'utf8');
  const jbEditorSrc = fs.readFileSync(path.join(rootDir, 'src/components/tavern/TavernJailbreakEditor.tsx'), 'utf8');
  const chatSrc = fs.readFileSync(path.join(rootDir, 'src/components/tavern/TavernChatTab.tsx'), 'utf8');
  const vecSrc = fs.readFileSync(path.join(rootDir, 'src/core/tavern/tavernVectorMemory.ts'), 'utf8');
  const vecSecSrc = fs.readFileSync(path.join(rootDir, 'src/components/tavern/TavernExtensionsVectorSection.tsx'), 'utf8');
  const extSrc = fs.readFileSync(path.join(rootDir, 'src/components/tavern/TavernExtensionsPanel.tsx'), 'utf8');
  const syncSrc = fs.readFileSync(path.join(rootDir, 'src/core/tavern/tavernRemoteSync.ts'), 'utf8');
  const yoloSrc = fs.readFileSync(path.join(rootDir, 'src/components/femboy/YoloVisionTab.tsx'), 'utf8');
  const llmSrc = fs.readFileSync(path.join(rootDir, 'src/core/ai/llmClient.ts'), 'utf8');

  assert.ok(appStoreSrc.includes('allowDeviceTime: isAiDeviceTimeAllowed()'));
  assert.ok(matchSrc.includes('allowDeviceTime: isAiDeviceTimeAllowed()'));
  assert.ok(jbEditorSrc.includes('allowDeviceTime: currentGen.allowAiReadDeviceTime === true'));
  assert.ok(jbEditorSrc.includes('pure: true'));
  assert.ok(chatSrc.includes('setActiveArchiveId((current) => (current === archive.id ? null : current))'));
  assert.ok(chatSrc.includes('const lastAi = getLatestTavernContinuableAssistant(messagesRef.current)'));
  assert.ok(!chatSrc.includes('\u597d\u611f'), 'TavernChatTab must never contain forbidden 2-char string');
  assert.ok(vecSrc.includes('::${msg.id}#0'));
  assert.ok(vecSrc.includes('::${msg.id}#${i}'));
  assert.ok(vecSrc.includes('topN: maxEntries'));
  assert.ok(vecSecSrc.includes('promptPack.systemPrompt,\n                            sig'));
  assert.ok(extSrc.includes('editingQrDraft.item.executeOnGroupMemberDraft'));
  assert.ok(syncSrc.includes('runWithoutSyncEcho(() => saveTavernQuickReplySets('));
  assert.ok(syncSrc.includes('runWithoutSyncEcho(() => saveGlobalStRegexScripts('));
  assert.ok(yoloSrc.includes('if (hadActiveSession)'));
  assert.ok(llmSrc.includes('thinkingBudget >= 0'));
});
