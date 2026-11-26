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

test('Round14 #1: TTSManager retries unlock after rejected gesture and reuses unlocked Audio element for async playback', async () => {
  const prevWindow = globalThis.window;
  const prevAudio = globalThis.Audio;
  const prevUrl = globalThis.URL;

  const listeners = new Map();
  globalThis.window = {
    addEventListener: (ev, fn) => {
      const set = listeners.get(ev) || new Set();
      set.add(fn);
      listeners.set(ev, set);
    },
    removeEventListener: (ev, fn) => {
      listeners.get(ev)?.delete(fn);
    },
  };

  let createdAudioCount = 0;
  let allowPlay = false;
  let playedBlobUrls = [];
  class MockAudio {
    constructor() {
      createdAudioCount += 1;
      this.src = '';
      this.muted = false;
      this.preload = '';
      this.onended = null;
      this.onerror = null;
      this.onloadedmetadata = null;
    }
    setAttribute() {}
    removeAttribute(attr) { if (attr === 'src') this.src = ''; }
    load() {}
    pause() {}
    play() {
      if (!allowPlay) {
        return Promise.reject(Object.assign(new Error('play() failed'), { name: 'NotAllowedError' }));
      }
      if (this.src.startsWith('blob:')) {
        playedBlobUrls.push(this.src);
        queueMicrotask(() => this.onended?.());
      }
      return Promise.resolve();
    }
  }
  globalThis.Audio = MockAudio;
  const prevCreate = globalThis.URL?.createObjectURL;
  const prevRevoke = globalThis.URL?.revokeObjectURL;
  globalThis.URL.createObjectURL = () => 'blob:mock-tts-audio';
  globalThis.URL.revokeObjectURL = () => {};

  try {
    const { TTSManager } = await loadBundledModule('../src/core/voice/ttsManager.ts');
    const manager = TTSManager.getInstance();

    // Must bind real activation events (touchend/click/keydown), NOT touchstart
    assert.equal(listeners.has('touchstart'), false, 'must not bind unlock to non-activating touchstart');
    assert.ok((listeners.get('touchend')?.size || 0) > 0, 'should listen on touchend');
    assert.ok((listeners.get('click')?.size || 0) > 0, 'should listen on click');

    // First unlock attempt while play() rejects must NOT permanently lock out future retries
    manager.unlockAudioContext();
    await new Promise((r) => setTimeout(r, 10));
    assert.ok((listeners.get('click')?.size || 0) > 0, 'click listener must remain attached until play() succeeds');

    // Second attempt inside a real user gesture succeeds and detaches listeners
    allowPlay = true;
    manager.unlockAudioContext();
    await new Promise((r) => setTimeout(r, 10));
    assert.equal(listeners.get('click')?.size || 0, 0, 'listeners detach after primer.play() resolves');
    assert.equal(createdAudioCount, 1);

    // Async playback via playAudioBlobUrl reuses the SAME unlocked Audio element
    await manager.playAudioBlobUrl('blob:mock-tts-audio');
    assert.equal(createdAudioCount, 1, 'playAudioBlobUrl must reuse the unlocked sharedAudioElement');
    assert.deepEqual(playedBlobUrls, ['blob:mock-tts-audio']);

    // Even when voiceFeedback (defaults.enabled) is false, { force: true } still allows speak()
    manager.configureDefaults({ enabled: false, engineType: 'browser_native' });
    let webSpeechCalled = false;
    manager.speakViaWebSpeech = async () => { webSpeechCalled = true; };
    await manager.speak('你好', undefined, undefined, undefined, undefined, undefined, { force: false });
    assert.equal(webSpeechCalled, false, 'non-forced speak respects voiceFeedback=false');
    await manager.speak('你好', undefined, undefined, undefined, undefined, undefined, { force: true });
    assert.equal(webSpeechCalled, true, 'forced speak (Tavern autoPlayVoice / manual) must play even when voiceFeedback=false');
  } finally {
    globalThis.window = prevWindow;
    globalThis.Audio = prevAudio;
    if (prevUrl) {
      globalThis.URL.createObjectURL = prevCreate;
      globalThis.URL.revokeObjectURL = prevRevoke;
    }
  }
});

test('Round14 #2: TavernChatTab + useTavernTts passes { force: true }, reads live safetyConfig, resolves Volcengine Ark Plan key, unlocks audio on send, and exposes header auto-TTS toggle', () => {
  const src = fs.readFileSync(path.join(ROOT, 'src/components/tavern/TavernChatTab.tsx'), 'utf8');
  const ttsHookSrc = fs.readFileSync(path.join(ROOT, 'src/components/tavern/hooks/useTavernTts.ts'), 'utf8');
  assert.match(src, /useTavernTts\(/, 'TavernChatTab must wire useTavernTts hook');

  const segIdx = ttsHookSrc.indexOf('const speakSingleTavernSegment');
  assert.ok(segIdx > 0);
  const segBlock = ttsHookSrc.slice(segIdx, segIdx + 1600);
  assert.match(segBlock, /useAppStore\.getState\(\)\.safetyConfig/, 'speakSingleTavernSegment must read live safetyConfig');
  assert.match(segBlock, /resolveTavernBuiltInTtsKey\(store,\s*liveSafety\)/, 'must pass resolved TTS key (including Tavern Volcengine Ark Plan key)');
  assert.match(segBlock, /\{\s*force:\s*true\s*\}/, 'must pass { force: true } so voiceFeedback=false does not silence Tavern TTS');

  const autoIdx = ttsHookSrc.indexOf('const autoSpeakTavernReplies');
  assert.ok(autoIdx > 0);
  const autoBlock = ttsHookSrc.slice(autoIdx, autoIdx + 800);
  assert.match(autoBlock, /useAppStore\.getState\(\)\.safetyConfig\.autoPlayVoice/, 'autoSpeakTavernReplies must read live autoPlayVoice');

  assert.match(src, /unlockCustomTtsAudio\(\)/, 'TavernChatTab must unlock custom TTS audio inside user gestures');
  assert.match(src, /setSafetyConfig\(\{\s*autoPlayVoice:\s*nextAutoPlay\s*\}\)/, 'Tavern header must include quick auto-TTS toggle');
  assert.match(src, /currentGenerationConfig\.ttsNarrateTranslatedOnly === true && translatedReply/, 'auto-play should honor ttsNarrateTranslatedOnly');

  const mainAct = fs.readFileSync(path.join(ROOT, 'android/app/src/main/java/com/yiciyuan/aicontroller/MainActivity.java'), 'utf8');
  assert.match(mainAct, /setMediaPlaybackRequiresUserGesture\(false\)/, 'MainActivity should allow WebView audio playback without per-element gesture');
});

test('Round14 #3: prepareTavernSpeechText strips explicit [emotion:...] English & Chinese tags', async () => {
  const { prepareTavernSpeechText } = await loadBundledModule('../src/core/tavern/tavernVoice.ts');
  assert.equal(prepareTavernSpeechText('[emotion:害羞] 才没有想你呢。'), '才没有想你呢。');
  assert.equal(prepareTavernSpeechText('[emotion:blush] 你怎么突然凑这么近？'), '你怎么突然凑这么近？');
});

test('Round14 #4: tavernCustomTts exports unlockCustomTtsAudio and cleanly removes src on stop', async () => {
  const src = fs.readFileSync(path.join(ROOT, 'src/core/tavern/tavernCustomTts.ts'), 'utf8');
  assert.match(src, /export const unlockCustomTtsAudio/);
  assert.match(src, /const audio = sharedCustomAudio \|\| new Audio\(\)/);
  assert.match(src, /activeCustomAudio\.removeAttribute\('src'\)/);
});

test('Round14 #5: tavernImagePrompt strips hiddenFromAi messages and immersive JSON envelopes', async () => {
  const { buildTavernImagePromptRequest, createFallbackTavernImagePrompt } = await loadBundledModule('../src/core/tavern/tavernImagePrompt.ts');
  const card = {
    id: 'c1',
    name: '莲',
    description: '银发少女',
    personality: '温柔',
    scenario: '月下庭院',
    firstMessage: '晚上好',
  };
  const messages = [
    { id: 'm1', role: 'user', content: '秘密注释，不要发给AI', hiddenFromAi: true },
    {
      id: 'm2',
      role: 'assistant',
      content: '月光洒在走廊上。\n<<<YCY_IMMERSIVE>>>{"mood":"calm","affection":88,"place":"庭院"}<<<END_YCY_IMMERSIVE>>>',
    },
  ];
  const req = buildTavernImagePromptRequest(card, messages, 'm2');
  assert.equal(req.includes('秘密注释'), false, 'hiddenFromAi must be excluded from image prompt');
  assert.equal(req.includes('YCY_IMMERSIVE'), false, 'immersive envelope marker must be stripped');
  assert.equal(req.includes('"affection"'), false, 'immersive JSON payload must be stripped');
  assert.ok(req.includes('月光洒在走廊上'), 'visible story prose must be preserved');

  const fb = createFallbackTavernImagePrompt(card, messages, 'm2');
  assert.equal(fb.includes('YCY_IMMERSIVE'), false);
  assert.ok(fb.includes('月光洒在走廊上'));
});

test('Round14 #6: sceneAudio accepts application/octet-stream for recognized audio extensions', async () => {
  const { validateSceneMusicFile } = await loadBundledModule('../src/core/tavern/sceneAudio.ts');
  assert.equal(validateSceneMusicFile({ size: 1024, type: 'application/octet-stream', name: 'rain.mp3' }), null);
  assert.equal(validateSceneMusicFile({ size: 1024, type: 'application/octet-stream', name: 'bgm.m4a' }), null);
  assert.notEqual(validateSceneMusicFile({ size: 1024, type: 'application/octet-stream', name: 'notes.txt' }), null);
});

test('Round14 #7: tavernRegexScripts preserves literal $<...> when regex has no named capturing groups', async () => {
  const { applyStRegexScripts } = await loadBundledModule('../src/core/tavern/tavernRegexScripts.ts');
  const out = applyStRegexScripts('price: 50', [{
    id: 'r1',
    scriptName: 'literal-angle',
    findRegex: '/50/g',
    replaceString: '$<100>',
    trimStrings: [],
    placement: [2],
    disabled: false,
    markdownOnly: false,
    promptOnly: false,
  }], { placement: 'ai_output', mode: 'display' });
  assert.equal(out, 'price: $<100>');

  const namedOut = applyStRegexScripts('hello world', [{
    id: 'r2',
    scriptName: 'named-group',
    findRegex: '/(?<word>world)/g',
    replaceString: '[$<word>]',
    trimStrings: [],
    placement: [2],
    disabled: false,
    markdownOnly: false,
    promptOnly: false,
  }], { placement: 'ai_output', mode: 'display' });
  assert.equal(namedOut, 'hello [world]');
});

test('Round14 #8: getTavernMemoryPendingMessages excludes hiddenFromAi messages from manual and auto memory summaries', async () => {
  const { getTavernMemoryPendingMessages, buildTavernMemorySummaryRequest } = await loadBundledModule('../src/core/tavern/tavernMemory.ts');
  const msgs = [
    { id: 'm1', role: 'user', content: '可见对话一' },
    { id: 'm2', role: 'assistant', content: '被隐藏的剧透', hiddenFromAi: true },
    { id: 'm3', role: 'assistant', content: '可见回复二' },
  ];
  const pending = getTavernMemoryPendingMessages(msgs, { enabled: true });
  assert.deepEqual(pending.map((m) => m.id), ['m1', 'm3']);
  const summaryReq = buildTavernMemorySummaryRequest('莲', msgs, { enabled: true });
  assert.equal(summaryReq.prompt.includes('被隐藏的剧透'), false);
  assert.ok(summaryReq.prompt.includes('可见回复二'));
});
