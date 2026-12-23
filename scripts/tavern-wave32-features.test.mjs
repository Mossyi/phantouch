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

test('Wave 32 #1: Gemma 4 & OpenAI Harmony reasoning templates + sanitizer extraction', async () => {
  const tpl = await loadBundledModule('src/core/tavern/tavernReasoningTemplates.ts');
  const san = await loadBundledModule('src/core/tavern/tavernTextSanitizer.ts');

  assert.equal(tpl.BUILTIN_REASONING_TEMPLATES.gemma4.prefix, '<|channel>thought\n');
  assert.equal(tpl.BUILTIN_REASONING_TEMPLATES.gemma4.suffix, '<channel|>');
  assert.equal(
    tpl.BUILTIN_REASONING_TEMPLATES.openai_harmony.prefix,
    '<|start|>assistant<|channel|>analysis<|message|>',
  );
  assert.equal(
    tpl.BUILTIN_REASONING_TEMPLATES.openai_harmony.suffix,
    '<|start|>assistant<|channel|>final<|message|>',
  );

  // Auto model detection
  const autoCfg = tpl.normalizeTavernReasoningTemplateConfig({ presetId: 'auto' });
  assert.equal(tpl.resolveReasoningDelimiters(autoCfg, 'google/gemma-4-27b-it').suffix, '<channel|>');
  assert.equal(
    tpl.resolveReasoningDelimiters(autoCfg, 'openai/gpt-oss-120b').suffix,
    '<|start|>assistant<|channel|>final<|message|>',
  );

  // Extract Gemma 4 reasoning
  const gemmaRaw = '<|channel>thought\nShe notices the rain outside.<channel|>「外面下雨了，快进来吧。」';
  const gemmaRes = tpl.extractCustomReasoningFromReply(gemmaRaw, autoCfg, 'gemma-4-12b');
  assert.equal(gemmaRes.thinking, 'She notices the rain outside.');
  assert.equal(gemmaRes.cleanedReply, '「外面下雨了，快进来吧。」');

  // Extract OpenAI Harmony reasoning
  const harmonyRaw = '<|start|>assistant<|channel|>analysis<|message|>Plan gentle reply.<|start|>assistant<|channel|>final<|message|>晚安，好好休息。';
  const harmonyRes = tpl.extractCustomReasoningFromReply(harmonyRaw, autoCfg, 'gpt-oss-20b');
  assert.equal(harmonyRes.thinking, 'Plan gentle reply.');
  assert.equal(harmonyRes.cleanedReply, '晚安，好好休息。');

  // Sanitizer strips & extracts both even without preset hint (including streaming unclosed)
  assert.equal(san.stripThinkingArtifacts(gemmaRaw, false), '「外面下雨了，快进来吧。」');
  assert.equal(san.stripThinkingArtifacts(harmonyRaw, false), '晚安，好好休息。');
  assert.equal(san.stripThinkingArtifacts('<|channel>thought\nThinking in progress...', true), '');
  assert.equal(san.stripThinkingArtifacts('<|start|>assistant<|channel|>analysis<|message|>Drafting...', true), '');
  assert.ok(san.extractThinkingArtifacts(gemmaRaw).includes('She notices the rain outside.'));
  assert.ok(san.extractThinkingArtifacts(harmonyRaw).includes('Plan gentle reply.'));
});

test('Wave 32 #2: Per-card appearance image prompt persistence, composeImaginePrompt & natural intent detection', async () => {
  const img = await loadBundledModule('src/core/tavern/tavernImageModes.ts');
  const maid = await loadBundledModule('src/core/tavern/tavernDataMaid.ts');

  withMockLocalStorage(() => {
    const saved = img.saveCardImagePrompt('card_ren', {
      positive: 'silver long hair, crimson eyes, gothic black dress',
      negative: 'short hair, modern sportswear',
    });
    assert.equal(saved.positive, 'silver long hair, crimson eyes, gothic black dress');
    assert.deepEqual(img.getCardImagePrompt('card_ren'), saved);

    // Non-background mode injects character appearance positive & negative prompts
    const portrait = img.composeImaginePrompt({
      mode: 'face',
      cardId: 'card_ren',
      charName: 'Ren',
      lastMessage: '微笑着看向你',
    });
    assert.ok(portrait.prompt.includes('silver long hair, crimson eyes, gothic black dress'));
    assert.ok(portrait.negativePrompt.includes('short hair, modern sportswear'));

    // Background mode skips character appearance tags so scenery stays clean
    const bg = img.composeImaginePrompt({
      mode: 'background',
      cardId: 'card_ren',
      charName: 'Ren',
      scenario: '雨夜书房',
    });
    assert.ok(!bg.prompt.includes('silver long hair'));
    assert.ok(bg.negativePrompt.includes('person'));

    // Natural chat trigger detection
    assert.deepEqual(img.detectNaturalImagineIntent('给我发张自拍看看'), { mode: 'face', freeSubject: '' });
    assert.deepEqual(img.detectNaturalImagineIntent('看看你的全身照'), { mode: 'you', freeSubject: '' });
    assert.deepEqual(img.detectNaturalImagineIntent('画一张这里的背景图'), { mode: 'background', freeSubject: '' });
    assert.deepEqual(img.detectNaturalImagineIntent('帮我画一张雨夜天台霓虹'), { mode: 'free_extend', freeSubject: '雨夜天台霓虹' });
    assert.equal(img.detectNaturalImagineIntent('/imagine face'), null);
    assert.equal(img.detectNaturalImagineIntent('今天天气真不错，我们去散步吧'), null);

    // Data Maid must NOT flag ycy_tavern_card_image_prompts_v1 as orphan card data
    const report = maid.scanTavernStorageDataMaid([]);
    assert.ok(!report.items.some((i) => i.storageKey === img.TAVERN_CARD_IMAGE_PROMPTS_KEY));
  });
});

test('Wave 32 #3 & #4 & #5 & #6: ST themes, RA_CountCharTokens, In-Chat Profile Switcher & ApiTab toggles', async () => {
  const themes = await loadBundledModule('src/core/tavern/tavernCardThemes.ts');
  const ids = new Set(themes.TAVERN_CARD_THEME_PRESETS.map((p) => p.id));
  for (const id of ['celestial_macaron', 'cappuccino', 'st_azure', 'dark_lite']) {
    assert.ok(ids.has(id), `Missing ST 1.19 community theme preset: ${id}`);
  }
  assert.ok(themes.TAVERN_CARD_THEME_PRESETS.length >= 10);

  const apiSrc = (fs.readFileSync(path.resolve(ROOT, 'src/components/tavern/TavernApiTab.tsx'), 'utf8') + '\n' + fs.readFileSync(path.resolve(ROOT, 'src/components/tavern/TavernApiGenerationSection.tsx'), 'utf8'));
  assert.ok(apiSrc.includes('value="gemma4"'));
  assert.ok(apiSrc.includes('value="openai_harmony"'));
  assert.ok(apiSrc.includes('generationConfig.touchSwipeGestures'));
  assert.ok(apiSrc.includes('generationConfig.doubleTapEditMessage'));
  assert.ok(apiSrc.includes('generationConfig.collapseLongOldMessages'));

  const cardsSrc = (fs.readFileSync(path.resolve(ROOT, 'src/components/tavern/TavernCardsTab.tsx'), 'utf8') + '\n' + fs.readFileSync(path.resolve(ROOT, 'src/components/tavern/TavernCardStudioModal.tsx'), 'utf8'));
  assert.ok(cardsSrc.includes('data-card-token-breakdown="true"'));
  assert.ok(cardsSrc.includes('实时 Token 细分'));

  const modalsSrc = fs.readFileSync(path.resolve(ROOT, 'src/components/tavern/TavernChatToolsModals.tsx'), 'utf8')
    + '\n' + fs.readFileSync(path.resolve(ROOT, 'src/components/tavern/TavernVisualToolsModals.tsx'), 'utf8');
  assert.ok(modalsSrc.includes('saveCardImagePrompt'));
  assert.ok(modalsSrc.includes('naturalChatTrigger'));

  const chatSrc = (fs.readFileSync(path.resolve(ROOT, 'src/components/tavern/TavernChatTab.tsx'), 'utf8') + '\n' + fs.readFileSync(path.resolve(ROOT, 'src/components/tavern/tavernSlashExecutor.ts'), 'utf8'));
  assert.ok(chatSrc.includes('data-inchat-profile-switcher="true"'));
  assert.ok(chatSrc.includes('detectNaturalImagineIntent'));
  assert.ok(!chatSrc.includes('好感'), 'TavernChatTab.tsx must NEVER contain 好感');
});
