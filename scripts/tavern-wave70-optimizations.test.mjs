import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const rootDir = path.resolve(__dirname, '..');
const requireHere = createRequire(import.meta.url);
const { buildSync } = requireHere('esbuild');

function readRepo(relPath) {
  return fs.readFileSync(path.join(rootDir, relPath), 'utf8');
}

const bundleModules = (entries) => {
  const contents = Object.entries(entries)
    .map(([k, rel]) => `export * as ${k} from ${JSON.stringify(path.join(rootDir, rel))};`)
    .join('\n');
  const out = buildSync({
    stdin: { contents, resolveDir: rootDir, loader: 'ts' },
    bundle: true,
    platform: 'node',
    format: 'cjs',
    write: false,
    logLevel: 'error',
    external: ['@capacitor/core', '@capacitor/filesystem', '@capacitor/share', '@capacitor/app'],
  }).outputFiles[0].text;
  const mod = { exports: {} };
  const fakeCapacitor = {
    Capacitor: { isNativePlatform: () => false },
    WebPlugin: class WebPlugin {},
    registerPlugin: () => ({}),
    CapacitorHttp: {
      get: async () => ({ status: 200, headers: {}, data: '' }),
      post: async () => ({ status: 200, headers: {}, data: '' }),
      request: async () => ({ status: 200, headers: {}, data: '' }),
    },
  };
  const customReq = (spec) => {
    if (spec === '@capacitor/core') return fakeCapacitor;
    if (spec.startsWith('@capacitor/')) return {};
    return requireHere(spec);
  };
  new Function('require', 'module', 'exports', out)(customReq, mod, mod.exports);
  return mod.exports;
};

const mods = bundleModules({
  native: 'src/core/ai/nativeProviderAdapters.ts',
  llm: 'src/core/ai/llmClient.ts',
  gen: 'src/core/tavern/tavernGeneration.ts',
  hotkeys: 'src/core/tavern/tavernHotkeys.ts',
});

// ============================================================================
// Wave 70 #1 & #2: OpenAI openAiTokenLimitParameter & Gemini requestImageAspectRatio
// ============================================================================
test('Wave 70 #1-#2: OpenAI token_limit_parameter normalization/wiring & Gemini imageConfig.aspectRatio', () => {
  const norm = mods.llm.normalizeLlmGenerationOptions({
    openAiTokenLimitParameter: 'max_completion_tokens',
    requestInlineImages: true,
    requestImageAspectRatio: '9:16',
  });
  assert.equal(norm.openAiTokenLimitParameter, 'max_completion_tokens');
  assert.equal(norm.requestImageAspectRatio, '9:16');

  const invalid = mods.llm.normalizeLlmGenerationOptions({
    openAiTokenLimitParameter: 'bad_param',
    requestImageAspectRatio: '21:9',
  });
  assert.equal(invalid.openAiTokenLimitParameter, undefined);
  assert.equal(invalid.requestImageAspectRatio, undefined);

  // Gemini payload adds imageConfig.aspectRatio when requestInlineImages === true
  const gemImg = mods.native.buildGeminiGeneratePayload({
    model: 'gemini-3-flash-image',
    messages: [{ role: 'user', content: 'draw a portrait' }],
    temperature: 0.7,
    maxTokens: 1024,
    requestInlineImages: true,
    requestImageAspectRatio: '9:16',
  });
  assert.deepEqual(gemImg.generationConfig?.responseModalities, ['TEXT', 'IMAGE']);
  assert.deepEqual(gemImg.generationConfig?.imageConfig, { aspectRatio: '9:16' });

  // When requestInlineImages is false, imageConfig is omitted
  const gemTextOnly = mods.native.buildGeminiGeneratePayload({
    model: 'gemini-3-flash',
    messages: [{ role: 'user', content: 'hello' }],
    temperature: 0.7,
    maxTokens: 1024,
    requestInlineImages: false,
    requestImageAspectRatio: '16:9',
  });
  assert.equal('imageConfig' in (gemTextOnly.generationConfig || {}), false);

  const advApiSrc = readRepo('src/components/tavern/TavernApiAdvancedModelSection.tsx');
  assert.ok(advApiSrc.includes('openAiTokenLimitParameter'));
  assert.ok(advApiSrc.includes('requestImageAspectRatio'));
});

// ============================================================================
// Wave 70 #3: Global newChatPrompt & groupNudgePrompt in TavernGenerationConfig
// ============================================================================
test('Wave 70 #3: newChatPrompt & groupNudgePrompt normalize cleanly and wire into chat & settings UI', () => {
  const norm = mods.gen.normalizeTavernGenerationConfig({
    newChatPrompt: '  [开始全新一幕]  ',
    groupNudgePrompt: '  [仅以 {{char}} 身份回复]  ',
  });
  assert.equal(norm.newChatPrompt, '[开始全新一幕]');
  assert.equal(norm.groupNudgePrompt, '[仅以 {{char}} 身份回复]');

  const chatSrc = readRepo('src/components/tavern/TavernChatTab.tsx');
  assert.ok(chatSrc.includes('activeScenePresetFormats.groupNudgePrompt || currentGen.groupNudgePrompt'));
  assert.ok(chatSrc.includes('presetFormats.newChatPrompt || currentGenerationConfig.newChatPrompt'));

  const genUiSrc = readRepo('src/components/tavern/TavernApiGenerationSection.tsx') + '\n' + readRepo('src/components/tavern/TavernApiGenPolicyAndPresetsPanel.tsx');
  assert.ok(genUiSrc.includes('new_chat_prompt'));
  assert.ok(genUiSrc.includes('group_nudge_prompt'));
});

// ============================================================================
// Wave 70 #4, #5, #6, #7: Model Badge, Copy Thinking, Alt+1..9 QR Hotkeys & Edit Quick-Save
// ============================================================================
test('Wave 70 #4-#7: Model badge, copy thinking button, Alt+1..9 Quick Reply hotkeys & Ctrl+Enter edit quick-save', () => {
  // #4 & #5: TavernMessageItem model badge & copy thinking button
  const msgSrc = readRepo('src/components/tavern/TavernMessageItem.tsx');
  assert.ok(msgSrc.includes('data-msg-model-badge="true"'));
  assert.ok(msgSrc.includes('data-copy-thinking-btn="true"'));

  // #6: Alt+1..9 hotkeys
  for (let n = 1; n <= 9; n += 1) {
    const act = mods.hotkeys.matchTavernHotkeyAction(
      { key: String(n), altKey: true },
      { isTypingInput: false, inputEmpty: true, isLoading: false, hasOverlayOpen: false },
    );
    assert.equal(act, `quick_reply_${n}`);
  }
  // Blocked when loading or overlay open
  assert.equal(
    mods.hotkeys.matchTavernHotkeyAction(
      { key: '1', altKey: true },
      { isTypingInput: false, inputEmpty: true, isLoading: true, hasOverlayOpen: false },
    ),
    null,
  );
  assert.equal(
    mods.hotkeys.matchTavernHotkeyAction(
      { key: '1', altKey: true },
      { isTypingInput: false, inputEmpty: true, isLoading: false, hasOverlayOpen: true },
    ),
    null,
  );
  assert.ok(mods.hotkeys.TAVERN_HOTKEY_BINDINGS.some((b) => b.keys.includes('Alt + 1')));

  const chatSrc = readRepo('src/components/tavern/TavernChatTab.tsx');
  assert.ok(chatSrc.includes("action.startsWith('quick_reply_')"));

  // #7: Edit modal Ctrl+Enter quick-save + live token count
  const inlineModalSrc = readRepo('src/components/tavern/TavernChatInlineModals.tsx');
  assert.ok(inlineModalSrc.includes('Ctrl+Enter 快速保存'));
  assert.ok(inlineModalSrc.includes('estimateTavernTokenCount(content)'));
});

// ============================================================================
// Wave 70 #8 & #9: NAS RemoteSync templates/pins & Lazy TavernApiGenWorldInfoAndGuardPanel
// ============================================================================
test('Wave 70 #8-#9: NAS sync includes groupTemplates, authorNoteTemplates & quickMenuPins + lazy WI/Guard split', () => {
  const syncSrc = readRepo('src/core/tavern/tavernRemoteSync.ts');
  assert.ok(syncSrc.includes('groupTemplates?: unknown[]'));
  assert.ok(syncSrc.includes('authorNoteTemplates?: unknown[]'));
  assert.ok(syncSrc.includes('quickMenuPins?: string[]'));
  assert.ok(syncSrc.includes("'ycy_tavern_group_template_v1'"));
  assert.ok(syncSrc.includes("'ycy_tavern_an_templates_v1'"));
  assert.ok(syncSrc.includes("'ycy_tavern_quick_menu_pins_v1'"));

  assert.ok(fs.existsSync(path.join(rootDir, 'src/components/tavern/TavernApiGenWorldInfoAndGuardPanel.tsx')));
  assert.ok(readRepo('src/components/tavern/TavernApiGenerationSection.tsx').includes("import('./TavernApiGenWorldInfoAndGuardPanel')"));
});
